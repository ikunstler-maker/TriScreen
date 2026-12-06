#!/usr/bin/env node
// one council advisor on Google's model, so the council is not one model talking to itself.
// Reads the advisor prompt from stdin, prints the answer. The key is added by the chat environment's
// proxy (generativelanguage.googleapis.com) or the GEMINI_API_KEY environment variable; nothing secret lives here. Exit 2 = Gemini unavailable.
// optional `--search` turns on Google Search grounding for this call. Then stdout is the answer,
// a `---QUERIES---` line + one search query per line, a `---SOURCES---` line + one `<title> | <url>` per
// distinct web source (max 8; Google redirect links are resolved best-effort). Without it, nothing changes.
import { spawnSync } from "node:child_process";

// Node's fetch ignores HTTPS_PROXY unless told at start-up: run once more with the proxy switched on.
if (process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) {
  const ca = "/root/.ccr/ca-bundle.crt";
  const env = { ...process.env, NODE_USE_ENV_PROXY: "1", ...(process.env.NODE_EXTRA_CA_CERTS ? {} : { NODE_EXTRA_CA_CERTS: ca }) };
  const r = spawnSync(process.execPath, ["--no-warnings", ...process.argv.slice(1)], { env, stdio: "inherit" });
  process.exit(r.status ?? 2);
}

const BASE = "https://generativelanguage.googleapis.com/v1beta";
const HEADERS = { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY || "proxy-injected" };

// Last line of defence: the skill already tells the chat not to put secrets or personal data in.
function scrub(text) {
  return text
    .replace(/eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/g, "[token]")
    .replace(/\b(sk|pk|rk|ghp|gho|ghs|github_pat|xox[abp]|AKIA)[\w-]{12,}/g, "[key]")
    .replace(/-----BEGIN [A-Z ]+-----[\s\S]*?-----END [A-Z ]+-----/g, "[key]")
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, "[email]")
    .replace(/\b[A-Za-z0-9+/_-]{40,}={0,2}/g, "[secret]");
}

async function pickModel() {
  const res = await fetch(`${BASE}/models?pageSize=200`, { headers: HEADERS });
  if (!res.ok) throw new Error(`models ${res.status}`);
  const names = ((await res.json()).models ?? []).map((m) => String(m.name).replace(/^models\//, ""));
  // The owner's choice lives in the chat environment (RADA_GEMINI_MODEL), not in Git, so it
  // changes without a PR. Unset or gone from the list → Google's aliases for its newest models.
  const chosen = (process.env.RADA_GEMINI_MODEL ?? "").trim();
  if (chosen && names.includes(chosen)) return chosen;
  if (chosen) process.stderr.write(`[gemini] ${chosen} not available, using the alias\n`);
  for (const want of [/^gemini-pro-latest$/, /^gemini-flash-latest$/]) {
    const hit = names.find((n) => want.test(n));
    if (hit) return hit;
  }
  throw new Error("no model");
}

const SEARCH = process.argv.includes("--search");

// Grounding links are usually Google redirects: read the real address from the Location header, 5 s max.
// Best effort only; any failure keeps the original link.
async function resolveUri(uri) {
  try {
    if (!/^https:\/\/vertexaisearch\.cloud\.google\.com\//.test(uri)) return uri;
    const r = await fetch(uri, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(5_000) });
    return r.headers.get("location") || uri;
  } catch {
    return uri;
  }
}

async function searchBlock(meta) {
  const queries = (meta?.webSearchQueries ?? []).map((q) => scrub(String(q)).replace(/\s+/g, " ").trim()).filter(Boolean);
  const seen = new Set();
  const chunks = [];
  for (const c of meta?.groundingChunks ?? []) {
    const uri = c?.web?.uri;
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    chunks.push({ title: String(c.web.title ?? "").replace(/\s+/g, " ").trim(), uri });
    if (chunks.length >= 8) break;
  }
  const urls = await Promise.all(chunks.map((c) => resolveUri(c.uri)));
  const sources = chunks.map((c, i) => `${c.title} | ${urls[i]}`);
  process.stderr.write(`[gemini] search: ${queries.length} queries, ${sources.length} sources\n`);
  return `---QUERIES---\n${queries.map((q) => `${q}\n`).join("")}---SOURCES---\n${sources.map((s) => `${s}\n`).join("")}`;
}

async function main() {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  if (!input.trim()) throw new Error("empty prompt");
  const model = await pickModel();
  const res = await fetch(`${BASE}/models/${model}:generateContent`, {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: scrub(input) }] }],
      ...(SEARCH ? { tools: [{ google_search: {} }] } : {}),
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (res.status === 402 || res.status === 429) throw new Error(`generate ${res.status} (credits or quota used up)`);
  if (!res.ok) throw new Error(`generate ${res.status}`);
  const json = await res.json();
  const text = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
  if (!text) throw new Error("empty answer");
  process.stdout.write(`${text}\n`);
  if (SEARCH) process.stdout.write(await searchBlock(json.candidates?.[0]?.groundingMetadata));
  process.stderr.write(`[gemini] model: ${model}\n`);
}

main().catch((e) => {
  process.stderr.write(`[gemini] unavailable: ${e.message}\n`);
  process.exit(2);
});
