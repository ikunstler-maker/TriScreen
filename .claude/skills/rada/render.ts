// CI-27: one council («рада») report = one Markdown file in docs/councils/ (the record, read by
// later chats). This module reads that file and builds its page: the chat publishes it on
// claude.ai, the AI context route hands it to the owner's Google Drive sync. No imports, plain
// type annotations only: the chat runs it with Node's type stripping (.claude/skills/rada/render.mjs).

export type Stance = "for" | "partly" | "against";
export type Vote = { mark: string; role: string; stance: Stance; text: string; score?: string }; // score: optional average from the cross-review
export type Decision = "pending" | "accepted" | "thinking" | "reconvene";
export type Council = {
  title: string; // «<Service> <CODE> - <суть>», without the time
  when: string; // «2026.11.28-1830», Kyiv time
  question: string;
  gemini: string;
  cost: string;
  search: string; // «yes — reason» / «no — reason»; empty in old records
  page: string;
  decision: Decision;
  decisionNote: string;
  decisionDate: string;
  sections: Record<string, string>; // «## <emoji> <name>» → body, keyed by the name without the emoji
  answers: { head: string; body: string }[];
  reviews: { head: string; body: string }[];
  votes: Vote[];
};

const DECISIONS: Decision[] = ["pending", "accepted", "thinking", "reconvene"];
export const DECISION_LABEL: Record<Decision, string> = {
  pending: "⏳ Ще не вирішено",
  accepted: "✅ Приймаю",
  thinking: "🤔 Ще подумаю",
  reconvene: "🔁 Скликати знову",
};
const STANCE: Record<string, Stance> = { за: "for", частково: "partly", проти: "against" };
const STANCE_LABEL: Record<Stance, string> = { for: "за", partly: "частково", against: "проти" };

// «## ⚖️ Вердикт» → «Вердикт»: the key ignores the leading emoji so a missing one never breaks it.
const key = (heading: string) => heading.replace(/^[^\p{L}\p{N}]+/u, "").trim();

function frontmatter(md: string): { meta: Record<string, string>; body: string } {
  const m = md.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: md };
  const meta: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"(.*)"$/, "$1");
  }
  return { meta, body: md.slice(m[0].length) };
}

// Splits text at headings of one level: [{ head, body }], text before the first heading dropped.
function split(text: string, level: number): { head: string; body: string }[] {
  const mark = "#".repeat(level) + " ";
  const out: { head: string; body: string }[] = [];
  for (const line of text.split("\n")) {
    if (line.startsWith(mark)) out.push({ head: line.slice(mark.length).trim(), body: "" });
    else if (out.length) out[out.length - 1].body += line + "\n";
  }
  return out.map((s) => ({ head: s.head, body: s.body.trim() }));
}

export function parseCouncil(md: string): Council {
  const { meta, body } = frontmatter(md.replace(/\r\n/g, "\n"));
  const sections: Record<string, string> = {};
  for (const s of split(body, 2)) sections[key(s.head)] = s.body;
  const votes: Vote[] = [];
  for (const line of (sections["Голоси"] ?? "").split("\n")) {
    // «- 🛡 Скептик · за · 7,5 · одна фраза» (the score is optional: old records have none)
    const parts = line.replace(/^-\s*/, "").split("·").map((p) => p.trim());
    if (!line.startsWith("-") || parts.length < 3) continue;
    const [who, stanceWord, ...rest] = parts;
    const score = rest.length > 1 && /^\d+([.,]\d+)?$/.test(rest[0]) ? rest.shift() : undefined;
    const sp = who.indexOf(" ");
    votes.push({
      mark: sp > 0 ? who.slice(0, sp) : "",
      role: sp > 0 ? who.slice(sp + 1) : who,
      stance: STANCE[stanceWord.replace(/^[^\p{L}]+/u, "").toLowerCase()] ?? "partly",
      text: rest.join(" · "),
      score,
    });
  }
  const decision = (DECISIONS as string[]).includes(meta.decision) ? (meta.decision as Decision) : "pending";
  return {
    title: meta.title ?? "Рада",
    when: meta.when ?? "",
    question: meta.question ?? "",
    gemini: meta.gemini ?? "",
    cost: meta.cost ?? "",
    search: meta.search ?? "",
    page: meta.page ?? "",
    decision,
    decisionNote: meta.decision_note ?? "",
    decisionDate: meta.decision_date ?? "",
    sections,
    answers: split(sections["Відповіді радників"] ?? "", 3),
    reviews: split(sections["Рецензії"] ?? "", 3),
    votes,
  };
}

/** The name on Google Drive: «Rukh UI - Навести лад у дошці (2026.11.28-2120)». */
export const councilName = (c: Council) => (c.when ? `${c.title} (${c.when})` : c.title);

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const inline = (s: string) =>
  esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

// Small Markdown: paragraphs, «-»/«1.» lists, bold, code, https links. Enough for council text.
export function mdToHtml(md: string): string {
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
    para = [];
  };
  const close = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  let table: string[][] = [];
  const cells = (l: string) => l.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  const flushTable = () => {
    if (!table.length) return;
    const [head, ...rows] = table;
    out.push(
      `<div class="tbl"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table></div>`,
    );
    table = [];
  };
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("|") && line.length > 1) {
      flush();
      close();
      if (!/^\|[\s:|-]+\|?$/.test(line)) table.push(cells(line)); // the «|---|---|» separator row is dropped
      continue;
    }
    flushTable();
    const ul = line.match(/^[-*]\s+(.*)$/);
    const ol = line.match(/^\d+[.)]\s+(.*)$/);
    if (ul || ol) {
      flush();
      const want = ul ? "ul" : "ol";
      if (list !== want) {
        close();
        out.push(`<${want}>`);
        list = want;
      }
      out.push(`<li>${inline((ul ?? ol)![1])}</li>`);
    } else if (!line) {
      flush();
      close();
    } else {
      close();
      para.push(line);
    }
  }
  flush();
  flushTable();
  close();
  return out.join("\n");
}

const STYLE = `
:root{--bg:#f7f7fb;--surface:#ffffff;--fg:#1c1b26;--muted:#5e5c70;--line:#e3e1ee;--accent:#5b4bd6;--accent-soft:#ece9fc;--for:#1f8a4c;--partly:#b7791f;--against:#c0392b;
--sans:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#14131b;--surface:#1d1c27;--fg:#ecebf3;--muted:#a3a1b5;--line:#2e2c3b;--accent:#a99cff;--accent-soft:#2a2645;--for:#4cc27e;--partly:#e0a948;--against:#ef7a6c;color-scheme:dark}}
:root[data-theme="dark"]{--bg:#14131b;--surface:#1d1c27;--fg:#ecebf3;--muted:#a3a1b5;--line:#2e2c3b;--accent:#a99cff;--accent-soft:#2a2645;--for:#4cc27e;--partly:#e0a948;--against:#ef7a6c;color-scheme:dark}
body{background:var(--bg);color:var(--fg);font:16px/1.6 var(--sans)}
.wrap{max-width:760px;margin:0 auto;padding-block:24px 48px;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));display:grid;gap:20px}
h1{font-size:24px;line-height:1.3;margin:0;text-wrap:balance}
h2{font-size:18px;margin:0 0 8px}
.eyebrow{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.q{color:var(--muted);margin:6px 0 0}
.box{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px;min-width:0}
.verdict{border-color:var(--accent);background:var(--accent-soft)}
.verdict p,.box p{margin:0 0 8px}.box p:last-child{margin-bottom:0}
.box ul,.box ol{margin:0;padding-left:20px}
.meta{display:flex;flex-wrap:wrap;gap:8px;font-size:13px;color:var(--muted)}
.chip{border:1px solid var(--line);border-radius:999px;padding:2px 10px;background:var(--surface)}
.scale{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.col{border-radius:10px;padding:10px;min-width:0;border:1px solid var(--line);background:var(--surface)}
.col b{display:block;font-size:13px;margin-bottom:6px}
.col.for b{color:var(--for)}.col.partly b{color:var(--partly)}.col.against b{color:var(--against)}
.col span{display:block;font-size:14px}
.votes{display:grid;gap:10px}
.vote{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;align-items:start}
.vote .who{font-weight:600}
.pill{font-size:12px;font-weight:600;border-radius:999px;padding:1px 8px;margin-left:6px;border:1px solid currentColor}
.pill.for{color:var(--for)}.pill.partly{color:var(--partly)}.pill.against{color:var(--against)}
.vote p{grid-column:2;margin:0;color:var(--muted)}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}
details{border-top:1px solid var(--line);padding-top:8px;margin-top:8px}
summary{cursor:pointer;font-weight:600;font-size:14px}
summary:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
code{font-size:.9em;background:var(--accent-soft);border-radius:4px;padding:0 4px}
a{color:var(--accent)}
.status{font-size:13px;color:var(--muted);margin-top:6px}
.opts{display:grid;gap:10px;margin-top:8px}
.opt{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;border:1px solid var(--line);border-radius:10px;padding:12px;background:var(--surface)}
.opt.rec{border-color:var(--accent);background:var(--accent-soft)}
.opt .n{font-weight:700;color:var(--accent)}
.opt p{margin:0}
.opt .tag{font-size:12px;font-weight:600;color:var(--accent)}
.opt .parts{grid-column:2;display:flex;flex-wrap:wrap;gap:6px;font-size:13px}
.hint{font-size:13px;color:var(--muted);margin:10px 0 0}
.score{font-size:12px;font-weight:600;color:var(--muted);margin-left:6px}
.tbl{overflow-x:auto;margin:4px 0}
table{border-collapse:collapse;font-size:14px;min-width:100%}
th,td{border:1px solid var(--line);padding:4px 8px;text-align:left}
th{background:var(--accent-soft)}
.warn{border-color:var(--against);border-left-width:4px}
.warn h2{color:var(--against)}
.src{list-style:none;padding:0!important;display:grid;gap:8px}
.src li{display:grid;grid-template-columns:auto 1fr;gap:2px 8px;font-size:14px}
.src .ok{color:var(--for);font-weight:700}.src .bad{color:var(--against);font-weight:700}
.src .unk{color:var(--partly);font-weight:700}.src li.rejected{color:var(--muted)}.src li.rejected .t{text-decoration:line-through}
.src .sub{grid-column:2;font-size:13px;color:var(--muted);overflow-wrap:anywhere}
@media (max-width:520px){.scale{grid-template-columns:1fr}}
`;


/**
 * The report page. `full`: a whole document (Google Drive); otherwise the body for the
 * claude.ai page (the publish adds the document shell). The owner's decision comes from the
 * record only: she tells the chat, the chat writes it into the Markdown (owner, 2026-11-28).
 */
export function councilPage(c: Council, full: boolean): string {
  const s = (name: string) => c.sections[name] ?? "";
  const byStance = (st: Stance) => c.votes.filter((v) => v.stance === st);
  const col = (st: Stance) =>
    `<div class="col ${st}"><b>${esc(STANCE_LABEL[st])} · ${byStance(st).length}</b>${
      byStance(st).map((v) => `<span>${esc(v.mark)} ${esc(v.role)}</span>`).join("") || '<span class="q">—</span>'
    }</div>`;
  const reviewOf = (head: string) => c.reviews.find((r) => key(r.head) === key(head))?.body ?? "";
  const advisor = (a: { head: string; body: string }) => {
    const r = reviewOf(a.head);
    return `<div class="box"><h2>${esc(a.head)}</h2><details><summary>Повна відповідь</summary>${mdToHtml(a.body)}</details>${
      r ? `<details><summary>Рецензія на інших</summary>${mdToHtml(r)}</details>` : ""
    }</div>`;
  };
  const block = (title: string, body: string) => (body ? `<section class="box"><h2>${esc(title)}</h2>${mdToHtml(body)}</section>` : "");
  const decided = c.decision !== "pending";

  // 📌 numbered options: «1. **Рекомендую.** text. Час: … · Ризик: … · Скасувати: …»; the last line is a hint
  const decideBlock = () => {
    const raw = s("Що вирішити вам");
    if (!raw) return "";
    const opts: string[] = [];
    const hints: string[] = [];
    for (const l of raw.split("\n").map((x) => x.trim()).filter(Boolean)) {
      const m = l.match(/^(\d+)[.)]\s+(.*)$/);
      if (!m) {
        hints.push(l);
        continue;
      }
      let t = m[2];
      const rec = /^\*\*Рекомендую\.?\*\*\.?\s*/.test(t);
      t = t.replace(/^\*\*Рекомендую\.?\*\*\.?\s*/, "");
      const at = t.search(/(^|\s)Час:/);
      const head = at >= 0 ? t.slice(0, at).trim() : t;
      const chips = (at >= 0 ? t.slice(at) : "")
        .split("·")
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => `<span class="chip">${inline(p)}</span>`)
        .join("");
      opts.push(
        `<div class="opt${rec ? " rec" : ""}"><span class="n">${esc(m[1])}</span><div>${rec ? '<span class="tag">⭐ Рекомендую</span>' : ""}<p>${inline(head)}</p></div>${chips ? `<div class="parts">${chips}</div>` : ""}</div>`,
      );
    }
    if (!opts.length) return block("📌 Що вирішити вам", raw);
    return `<section class="box" id="choose"><h2>📌 Що вирішити вам</h2><div class="opts">${opts.join("")}</div>${hints.map((h) => `<p class="hint">${inline(h)}</p>`).join("")}</section>`;
  };

  // 📚 sources: «- ✅ title — url — roles — supports» / «- ❌ title — url — відхилено: reason» / «- ⚠️ title — url — не перевірено (Gemini): …»; only http(s) becomes a link
  const sourcesBlock = () => {
    const raw = s("Джерела");
    if (!raw) return "";
    const items: string[] = [];
    const notes: string[] = [];
    for (const l of raw.split("\n").map((x) => x.trim()).filter(Boolean)) {
      const m = l.match(/^[-*]\s+(✅|❌|⚠️?)\s*(.*)$/);
      if (!m) {
        notes.push(l.replace(/^[-*]\s+/, ""));
        continue;
      }
      const kind = m[1] === "✅" ? "accepted" : m[1] === "❌" ? "rejected" : "unchecked";
      const [title, url, ...rest] = m[2].split(" — ").map((p) => p.trim());
      const safe = url && /^https?:\/\/[^\s"<>]+$/i.test(url);
      const link = safe ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>` : esc(url ?? "");
      items.push(
        `<li class="${kind}"><span class="${kind === "accepted" ? "ok" : kind === "rejected" ? "bad" : "unk"}">${m[1]}</span><span class="t">${inline(title)}</span><span class="sub">${link}${rest.length ? ` · ${inline(rest.join(" — "))}` : ""}</span></li>`,
      );
    }
    return `<section class="box"><h2>📚 Джерела</h2>${items.length ? `<ul class="src">${items.join("")}</ul>` : ""}${notes.map((n) => `<p>${inline(n)}</p>`).join("")}</section>`;
  };

  const body = `<title>${esc(councilName(c))}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>${STYLE}</style>
<main class="wrap">
<header>
<div class="eyebrow">🏛 Рада${c.when ? ` · ${esc(c.when)}` : ""}</div>
<h1>${esc(c.title)}</h1>
${c.question ? `<p class="q">${inline(c.question)}</p>` : ""}
</header>
<section class="box verdict"><h2>⚖️ Вердикт</h2>${mdToHtml(s("Вердикт"))}
<h2 style="margin-top:12px">🎯 Перший крок</h2>${mdToHtml(s("Перший крок"))}</section>
${decideBlock()}
<div class="meta">${c.search ? `<span class="chip">🔎 Пошук у мережі: ${esc(c.search.replace(/^yes\b/i, "так").replace(/^no\b/i, "ні"))}</span>` : ""}${c.gemini ? `<span class="chip">🐣 ${esc(c.gemini)}</span>` : ""}${c.cost ? `<span class="chip">💸 ${esc(c.cost)}</span>` : ""}</div>
<section class="box"><h2>🗳 Голоси</h2><div class="scale">${col("for")}${col("partly")}${col("against")}</div>
<div class="votes" style="margin-top:12px">${c.votes
    .map((v) => `<div class="vote"><span>${esc(v.mark)}</span><div><span class="who">${esc(v.role)}</span><span class="pill ${v.stance}">${esc(STANCE_LABEL[v.stance])}</span>${v.score ? `<span class="score">${esc(v.score)}</span>` : ""}</div><p>${inline(v.text)}</p></div>`)
    .join("")}</div></section>
${block("📊 Оцінки", s("Оцінки"))}
${s("Що може вбити") ? `<section class="box warn"><h2>☠️ Що може вбити</h2>${mdToHtml(s("Що може вбити"))}</section>` : ""}
<div class="grid2">${block("🤝 Де рада згодна", s("Де рада згодна"))}${block("⚔️ Де рада сперечається", s("Де рада сперечається"))}</div>
<div class="grid2">${block("🕳 Сліпі зони", s("Сліпі зони"))}${block("🔁 Що змінить вердикт", s("Що змінить вердикт"))}</div>
${sourcesBlock()}
${block("🔎 Що шукали", s("Що шукали"))}
${c.answers.length ? `<h2>📝 Радники</h2><div class="grid2">${c.answers.map(advisor).join("")}</div>` : ""}
<section class="box" id="decision"><h2>✅ Ваше рішення</h2>
<p>${esc(DECISION_LABEL[c.decision])}${decided && c.decisionDate ? ` · ${esc(c.decisionDate)}` : ""}</p>
${c.decisionNote ? `<p>${inline(c.decisionNote)}</p>` : ""}
${decided ? "" : `<p class="status">Напишіть рішення в чат — чат допише його сюди, в архів і на Диск.</p>`}
</section>
</main>`;

  return full
    ? `<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0">${body}</body></html>\n`
    : body + "\n";
}
