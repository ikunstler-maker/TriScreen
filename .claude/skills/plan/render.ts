// CI-28: one plan = one Markdown file in docs/plans/ (the record). The chat shows the owner the
// short 4-column table in chat and sends this page as a file: the whole picture — summary, steps,
// diagrams, mock-ups of where things go and how they look, risks, «Готово, коли». The AI context
// route hands it to the owner's Google Drive sync (folder «Плани»). No imports, plain type
// annotations only: the chat runs it with Node's type stripping (.claude/skills/plan/render.mjs).

export type PlanStatus = "proposed" | "approved" | "done" | "dropped";
export type Plan = {
  title: string; // «<Service> <CODE> - <суть>», without the time
  code: string;
  when: string; // «2026.11.28-2215», Kyiv time
  status: PlanStatus;
  sections: { head: string; body: string }[]; // «## <emoji> <name>» in file order
};

const STATUSES: PlanStatus[] = ["proposed", "approved", "done", "dropped"];
export const STATUS_LABEL: Record<PlanStatus, string> = {
  proposed: "👀 Чекає вашого «ОК»",
  approved: "✍️ Погоджено, в роботі",
  done: "✅ РОБОТУ ЗАВЕРШЕНО",
  dropped: "🚫 Скасовано",
};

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

export function parsePlan(md: string): Plan {
  const { meta, body } = frontmatter(md.replace(/\r\n/g, "\n"));
  const sections: { head: string; body: string }[] = [];
  let fence = false;
  for (const line of body.split("\n")) {
    if (line.startsWith("```")) fence = !fence;
    if (!fence && line.startsWith("## ")) sections.push({ head: line.slice(3).trim(), body: "" });
    else if (sections.length) sections[sections.length - 1].body += line + "\n";
  }
  return {
    title: meta.title ?? "План",
    code: meta.code ?? "",
    when: meta.when ?? "",
    status: (STATUSES as string[]).includes(meta.status) ? (meta.status as PlanStatus) : "proposed",
    sections: sections.map((s) => ({ head: s.head, body: s.body.trim() })),
  };
}

/** The name on Google Drive: «Platform CI - Наочні плани (2026.11.28-2215)». */
export const planName = (p: Plan) => (p.when ? `${p.title} (${p.when})` : p.title);

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Inline marks; «<br>» in a table cell (the CLAUDE.md plan table) stays a line break.
const inline = (s: string) =>
  esc(s)
    .replace(/&lt;br\s*\/?&gt;/g, "<br>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

/** A chat-written drawing (SVG or HTML mock-up): no scripts, handlers or script links. */
export function safeHtml(html: string): string {
  return html
    .replace(/<\s*(script|iframe|object|embed|link|meta|base|form)\b[\s\S]*?(<\/\s*\1\s*>|\/?>)/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>/]+)/gi, "")
    .replace(/(href|src|xlink:href)\s*=\s*("|')\s*(javascript|data):[^"']*\2/gi, "");
}

// «A -> !B -> C» per line: a row of boxes joined by arrows; «!» marks the box this plan changes.
function flow(text: string): string {
  const rows = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const items = l.split("->").map((x) => x.trim()).filter(Boolean);
      return `<div class="flow">${items
        .map((x) => (x.startsWith("!") ? `<span class="node hl">${inline(x.slice(1).trim())}</span>` : `<span class="node">${inline(x)}</span>`))
        .join('<span class="arrow" aria-hidden="true">→</span>')}</div>`;
    });
  return `<div class="flows">${rows.join("")}</div>`;
}

function table(lines: string[]): string {
  const cells = (l: string) => l.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  const [head, , ...rows] = lines;
  const heads = cells(head);
  const th = heads.map((c) => `<th>${inline(c)}</th>`).join("");
  const tr = rows
    .map((r) => {
      const cs = cells(r);
      // A wave row: «**🌊 Хвиля n — …**» and empty cells after it.
      if (/🌊/.test(cs[0]) && cs.slice(1).every((c) => !c)) return `<tr class="wave"><td colspan="${cs.length}">${inline(cs[0])}</td></tr>`;
      // data-label: on a phone each row becomes a card with the column names (STYLE below).
      return `<tr>${cs.map((c, j) => `<td data-label="${esc(heads[j]?.replace(/\*\*/g, "") ?? "")}">${inline(c)}</td>`).join("")}</tr>`;
    })
    .join("");
  return `<div class="tw"><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
}

// Markdown for plans: paragraphs, «###», lists, tables, ```flow, ```html / ```svg (drawn as is,
// cleaned), other fences as code.
export function planMdToHtml(md: string): string {
  const out: string[] = [];
  const lines = md.split("\n");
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
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const fence = line.match(/^```\s*([a-z]*)/);
    if (fence) {
      flush();
      close();
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith("```"); i++) body.push(lines[i]);
      const text = body.join("\n");
      const kind = fence[1];
      if (kind === "flow") out.push(flow(text));
      else if (kind === "html" || kind === "svg") out.push(`<div class="draw">${safeHtml(text)}</div>`);
      else out.push(`<pre><code>${esc(text)}</code></pre>`);
      continue;
    }
    if (line.startsWith("|")) {
      flush();
      close();
      const rows: string[] = [];
      for (; i < lines.length && lines[i].trim().startsWith("|"); i++) rows.push(lines[i].trim());
      i--;
      if (rows.length >= 2) out.push(table(rows));
      continue;
    }
    const h3 = line.match(/^###\s+(.*)$/);
    const ul = line.match(/^[-*]\s+(.*)$/);
    const ol = line.match(/^\d+[.)]\s+(.*)$/);
    if (h3) {
      flush();
      close();
      out.push(`<h3>${inline(h3[1])}</h3>`);
    } else if (ul || ol) {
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
  close();
  return out.join("\n");
}

// Helper classes for drawings, so a chat writes little HTML (see .claude/skills/plan/SKILL.md):
// .screen (a window/page frame with .bar), .phone, .msg (+ .ok/.bg/.act/.fail), .mark (the place
// that changes), .ghost (what stays), .cols (side by side, e.g. «було → стане»), SVG .n/.n.hl/.a.
const STYLE = `
:root{--bg:#f7f7fb;--surface:#ffffff;--fg:#1c1b26;--muted:#5e5c70;--line:#e3e1ee;--accent:#5b4bd6;--accent-soft:#ece9fc;--ok:#1f8a4c;--warn:#b7791f;--bad:#c0392b;
--sans:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#14131b;--surface:#1d1c27;--fg:#ecebf3;--muted:#a3a1b5;--line:#2e2c3b;--accent:#a99cff;--accent-soft:#2a2645;--ok:#4cc27e;--warn:#e0a948;--bad:#ef7a6c;color-scheme:dark}}
:root[data-theme="dark"]{--bg:#14131b;--surface:#1d1c27;--fg:#ecebf3;--muted:#a3a1b5;--line:#2e2c3b;--accent:#a99cff;--accent-soft:#2a2645;--ok:#4cc27e;--warn:#e0a948;--bad:#ef7a6c;color-scheme:dark}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--fg);font:16px/1.6 var(--sans)}
.wrap{max-width:980px;margin:0 auto;padding-block:24px 48px;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));display:grid;gap:16px}
h1{font-size:24px;line-height:1.3;margin:0;text-wrap:balance}
h2{font-size:18px;margin:0 0 8px}h3{font-size:15px;margin:12px 0 6px}
.eyebrow{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.chip{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:2px 10px;background:var(--surface);font-size:13px;margin-top:8px}
.box{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px;min-width:0}
.box.lead{border-color:var(--accent);background:var(--accent-soft)}
.box p{margin:0 0 8px}.box p:last-child{margin-bottom:0}
.box ul,.box ol{margin:0 0 8px;padding-left:20px}
.tw{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:14px;min-width:640px}
th,td{border:1px solid var(--line);padding:8px;vertical-align:top;text-align:left}
th{background:var(--accent-soft)}tr.wave td{background:var(--accent-soft);font-weight:600}
code{font-size:.9em;background:var(--accent-soft);border-radius:4px;padding:0 4px}
pre{background:var(--accent-soft);border-radius:8px;padding:10px;overflow-x:auto;font-size:13px}pre code{background:none;padding:0}
a{color:var(--accent)}a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.flows{display:grid;gap:8px;margin:8px 0}
.flow{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.node{border:1px solid var(--line);border-radius:10px;padding:6px 10px;background:var(--bg);font-size:14px}
.node.hl{border-color:var(--accent);background:var(--accent-soft);font-weight:600}
.arrow{color:var(--muted)}
.draw{margin:8px 0;overflow-x:auto}.draw svg{max-width:100%;height:auto}
.draw svg text{fill:var(--fg);font:13px var(--sans)}
.draw svg .n{fill:var(--bg);stroke:var(--line)}.draw svg .n.hl{fill:var(--accent-soft);stroke:var(--accent)}
.draw svg .a{stroke:var(--muted);fill:none;stroke-width:1.5}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}
.screen{border:1px solid var(--line);border-radius:10px;background:var(--bg);overflow:hidden}
.screen .bar{background:var(--surface);border-bottom:1px solid var(--line);padding:6px 10px;font-size:12px;color:var(--muted)}
.screen .body{padding:10px;display:grid;gap:8px}
.phone{max-width:340px;border:1px solid var(--line);border-radius:18px;padding:12px;background:var(--bg)}
.msg{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:6px 0;font-size:14px}
.msg.ok{border-left:4px solid var(--ok)}.msg.bg{border-left:4px solid var(--warn)}.msg.act{border-left:4px solid var(--accent)}.msg.fail{border-left:4px solid var(--bad)}
.mark{outline:2px dashed var(--accent);outline-offset:2px;border-radius:6px;background:var(--accent-soft);padding:4px 8px}
.ghost{color:var(--muted);border:1px solid var(--line);border-radius:6px;padding:4px 8px}
.cap{font-size:13px;color:var(--muted);margin-top:4px}
@media (max-width:640px){table{min-width:0}thead{display:none}table,tbody,tr,td{display:block;width:100%}
tr{border:1px solid var(--line);border-radius:10px;margin-bottom:10px;overflow:hidden}tr.wave{border-color:var(--accent)}
td{border:0;border-top:1px solid var(--line)}td:first-child{border-top:0}
td[data-label]::before{content:attr(data-label);display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}}
`;

// «## 🧭 Суть» → the lead box; the key ignores the leading emoji.
const key = (heading: string) => heading.replace(/^[^\p{L}\p{N}]+/u, "").trim();

/** The plan page. `full`: a whole document (Drive, the file sent to the owner); otherwise a body. */
export function planPage(p: Plan, full: boolean): string {
  const sections = p.sections
    .map((s) => `<section class="box${key(s.head) === "Суть" ? " lead" : ""}"><h2>${inline(s.head)}</h2>${planMdToHtml(s.body)}</section>`)
    .join("\n");
  const body = `<title>${esc(planName(p))}</title>
<style>${STYLE}</style>
<main class="wrap">
<header>
<div class="eyebrow">📋 План${p.code ? ` · ${esc(p.code)}` : ""}${p.when ? ` · ${esc(p.when)}` : ""}</div>
<h1>${esc(p.title)}</h1>
<span class="chip">${esc(STATUS_LABEL[p.status])}</span>
</header>
${sections}
</main>`;
  return full
    ? `<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0">${body}</body></html>\n`
    : body + "\n";
}
