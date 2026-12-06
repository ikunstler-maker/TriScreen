---
name: rada
description: Council of five advisors («рада») for one hard decision — five independent answers, an anonymous cross-review and a chair's verdict with one first step. Run ONLY when the owner writes «збери раду», «рада», «скликай раду», «council this» or names this skill. Never start it on your own, even for «X чи Y?» questions — then only suggest it in one line (CLAUDE.md).
---

# Рада

Five advisors answer the same question on their own, review each other's answers without names, and a chair writes the verdict. It is for decisions with 2+ real options where a mistake is costly or hard to undo. It is not for facts, code fixes, or «напиши …» tasks: say so in one line and answer normally.

The owner's word «збери раду» is the owner asking for subagents (CLAUDE.md «No subagents unless the owner asks»). It covers this one council only.

## 1. Frame the question (you, the main chat)

- Gather the facts the decision needs from the conversation and the repository: `docs/SPEC.md`, the area's `docs/backlog/<area>.md`, recent `docs/decisions/`. Read only what this question needs.
- If one fact is missing and changes the answer (budget, deadline, who uses it), ask ONE question with `AskUserQuestion`, then go on. Never more than one.
- Write the **brief**, in English, ≤400 words: the decision, the options, constraints (stack, portability, security rules, money, the owner is a non-developer), what is known, what is unknown. Write it neutrally: no hint of the option you or the owner prefer.
- **Nothing private in the brief**: no passwords, keys, tokens, env values, emails, names of team members or customers, internal host names beyond the public site address. The Newcomer's brief goes to Google (Gemini). Describe things («the backup key», «a customer») instead of quoting them.
- **Search or not.** `search: yes` when the answer depends on facts outside the repository (market, prices, law, competitors, technology, research); `search: no` for internal decisions (our own code, UI, process). One line of reason; both go into the record.

## 2. Five advisors, in parallel

Start the four Claude advisors as `Agent` calls (`subagent_type: "general-purpose"`, `run_in_background: false`) **in one message**, so they run at once and cannot see each other. Run the Newcomer at the same time through Gemini (Bash, below). Each gets the brief and its role; each answers in 150–300 words, **in Ukrainian** (the answers go into the owner's report as they are), ending with «Підсумок: …» in one sentence, and states its stance on the leading option: «за», «частково» or «проти». Advisors only think (and, with `search: yes`, search the web): tell them not to edit files, run builds or touch GitHub.

**Own sources (only with `search: yes`).** Every advisor, the Newcomer too, searches on their own and never sees another advisor's results: ≤3 queries built only from the brief (nothing it does not say: no names, keys, hosts, addresses) and ≤3 sources. After «Підсумок» the answer ends with two lists: `Запити:` (one query per line) and `Джерела:` (`<title> — <URL> — <what exactly was taken from it>`). The Claude advisors use WebSearch. For the Newcomer add `--search` to the Gemini call (Google Search): the script prints the answer, then a line `---QUERIES---` with the queries and a line `---SOURCES---` with `<title> | <URL>` lines; copy them into the two lists. Gemini's links are Google redirect addresses and its titles are only site names: the chair opens each link in the source check,; when the chair cannot open them. Such a source is accepted as ⚠️ «не перевірено (Gemini)»: it is listed on the page and in the Newcomer's answer, but it is never counted as ✅, and the verdict may mention it, never rest on it alone. If the chair finds the same claim on that site's own page, it can be checked and marked ✅ as any other source. With `search: no` advisors answer from the brief only and the record says so.

| Role | Lens |
|---|---|
| **Skeptic** | Where does it break? Hidden costs, risks to data, security, law, money; the question the owner is avoiding. |
| **First principles** | Are we solving the right problem? Rebuild it from the goal; maybe the real answer is a third option. |
| **Visionary** | Where is the bigger win than planned? What does this make possible in a year? |
| **Newcomer** (Gemini) | Knows nothing about us or the field. What is unclear, odd or assumed without saying? What would a new user or customer not get? |
| **Practitioner** | What exactly happens on Monday morning? Smallest version, effort, order, what can be undone. |

> **TriScreen (decision CI-4, 2026-12-06):** until the owner adds `GEMINI_API_KEY` to the Claude environment, do NOT call `gemini.mjs`: run the Newcomer as a fifth Claude `Agent` (same role text, same answer format, in the same message as the other four), and write «Claude (ключ Gemini ще не підключено)» as its engine in the record. Once the key is added, use Gemini as described below.

**Newcomer through Gemini** — a different model, so the council is not one model talking to itself:

```bash
node .claude/skills/rada/gemini.mjs <<'BRIEF'
<the role text + the brief + the answer format>
BRIEF
```

The script uses the model named in the environment variable `RADA_GEMINI_MODEL` (unset or unavailable → Google's newest model alias), strips anything that looks like a key, token or email, and prints the answer. The key comes from the environment variable `GEMINI_API_KEY` (or a proxy that adds it). No key → exit code 2. Exit code 2 = Gemini unavailable (stderr says why, e.g. credits used up): run the Newcomer as a fifth Claude `Agent` instead and remember the reason for the verdict.

## 3. Anonymous cross-review

- Shuffle the five answers and label them **A–E** without role names (keep the key to yourself).
- Give every advisor (same role and engine as before: four `Agent` calls in one message + one Gemini call) all five answers and ask, in ≤200 words, in Ukrainian: which answer is strongest and why; the biggest blind spot in each; what **all** of them missed; and a score from 1 to 10 for each of the four other answers, with one sentence (strong / weak). Tell every advisor which letter is their own: it is not scored. Pass each answer together with its `Запити` and `Джерела` lists, still without names. The review ends with one line `Оцінки: А 8, Б 6, В 7, Г 9` (the four letters, in the advisor's own words).
- If Gemini failed in step 2, it is not retried here.

## 3a. Source check (you, the chair; only with `search: yes`)

Collect every distinct source from the five answers (≤15) and open each yourself (the `web-fetch` agent or WebFetch). All three conditions are required:
1. **Exists** — the page opens and is the page that was named.
2. **Confirms** — it really says what the advisor took from it.
3. **Trusted origin** — official documentation or a company's page about itself, law or a regulator, a scientific journal or official statistics, a first-hand study (not a retelling of it). Anonymous blogs, forums, ads, content farms and AI-written pages fail.

Mark each source ✅ or ❌ with the condition that failed (Gemini's unopenable links: ⚠️, see section 2). Only ✅ sources may carry the verdict: a claim that rests on a ❌ source is written as «без підтвердженого джерела» and is not used as an argument; the advisor's answer stays in the record unchanged. A source several advisors found counts once, with their roles listed. Read all queries too: if one holds anything private, say so in the record and tell the owner.

## 4. The chair (you, the main chat)

You see the answers with names and all reviews. Weigh arguments, not votes: one advisor may beat four if the reasons are stronger. Never «it depends». An answer's score is the average of the four it received (one decimal, a comma); scores show which arguments held up, not what is true, and the record says so in one line. Everything the owner reads is Ukrainian, formal «ви», plain words, no English role names. The plan table of CLAUDE.md is **not** used for a council.

### 4a. The record — `docs/councils/<yyyy-mm-dd-hhmm>-<code-lower>-<slug>.md`

The single source of truth: the page and later chats read it. Time is Kyiv time; `slug` is 2–4 Latin words. Shape:

- Front matter, one line per key: `title` — «<Сервіс> <КОД> - <суть питання>» (the project area; the step code's letters, no digits; the gist in a few Ukrainian words, e.g. «Платформа UI - Навести лад у меню»); `when` — `2026.11.28-2120`; `question`; `gemini` — which advisor ran on Gemini and the model, or «Gemini недоступний (<чому>), усі радники — Claude»; `cost` — the Gemini part, roughly; `page` — the claude.ai page link (after 4b); `search` — `yes` or `no` and the reason in a short phrase; `decision: pending`; `decision_note:`; `decision_date:`.
- `# <title> (<when>)`, then these `##` sections in this order, each heading with its emoji: `⚖️ Вердикт` (one option, why; only ✅ sources carry it) · `🎯 Перший крок` (ONE action, who, how long) · `📌 Що вирішити вам` (below) · `🗳 Голоси` (one line per advisor: `- 🛡 Скептик · за · 7,5 · <позиція одним реченням>`; marks 🛡 Скептик, 🧱 Мислитель першооснов, 🔭 Візіонер, 🐣 Новачок, 🔧 Практик; stance `за` / `частково` / `проти`; the average score from the cross-review) · `📊 Оцінки` ( a table «хто → кого», rows = who scored, columns = answers; then the averages, and one line «бали показують, які аргументи витримали, а не що правда») · `☠️ Що може вбити` (`**Що може вбити:** …` and `**Як перевірити до вкладень:** …`, one concrete check, who, how long) · `🤝 Де рада згодна` · `⚔️ Де рада сперечається` (who argues what, by role) · `🕳 Сліпі зони` (what came out only in the reviews) · `🔁 Що змінить вердикт` · `📚 Джерела` ( `- ✅ <title> — <url> — <roles> — <what it supports>` / `- ❌ <title> — <url> — відхилено: <не існує | не підтверджує | ненадійне походження>` / `- ⚠️ <title> — <url> — не перевірено (Gemini): <what it was cited for>`; with `search: no`: one line «Рада відповідала лише з брифу: <reason>») · `🔎 Що шукали` (`- 🛡 Скептик: «query»` per query; omitted with `search: no`) · `📝 Відповіді радників` (`### <mark> <role>` + the full answer, with its `Запити`/`Джерела`) · `🔍 Рецензії` (`### <mark> <role>` + that advisor's review and scores) · `✅ Рішення власниці` («⏳ Ще не вирішено»).
- **`📌 Що вирішити вам`** — the owner must be able to answer with one word. 2–3 numbered options, each a concrete action she can say yes to (not a restatement of the verdict). Option 1 is the one you recommend, marked `**Рекомендую.**` with the reason in one sentence; exactly one option is recommended. Every option has: what happens, `Час: …`, `Ризик: …`, `Скасувати: легко / важко / неможливо`. The last option may be «Нічого не робити зараз» when that is a real choice. Format, one line each: `1. **Рекомендую.** <text>. Час: … · Ризик: … · Скасувати: …`. The section ends with the line `Відповідь: напишіть «1», «2» або «3».`
- No secrets, keys or personal data — the file goes to GitHub.

### 4b. The page (claude.ai)

```bash
node --no-warnings .claude/skills/rada/render.mjs docs/councils/<file>.md <scratchpad>/rada-<slug>.html
```

Publish that file with the Artifact tool: `icon: "scale"`, `description` = the question in one sentence, no `capabilities` (the page only shows; the owner decides in chat). Put the link into `page:` of the record.

### 4c. The card (the chat reply)

Short, readable on a phone; **every vote on its own line** (a blank line between lines, so long votes never run together):

```
**🏛 Рада · <title>** (<code n/N if from a step>)

**⚖️ Вердикт:** <one option in one sentence>

**🎯 Перший крок:** <👤/🤖/🤝 who> · <time> — <one action>

**📌 Що вирішити вам — відповідайте «1», «2» або «3»**

**1 · Рекомендую.** <one sentence> · Час: … · Ризик: … · Скасувати: …

**2 ·** <one sentence> · Час: … · Ризик: … · Скасувати: …

**3 ·** <one sentence> · Час: … · Ризик: … · Скасувати: …

**🗳 Голоси** (бал = середнє від чотирьох інших)

🛡 Скептик — ✅ за — 7,5 — <one sentence>

🧱 Мислитель першооснов — ⚠️ частково — 7,0 — <one sentence>

🔭 Візіонер — ❌ проти — 6,3 — <one sentence>

🐣 Новачок (<Gemini model or «Claude»>) — ✅ за — 6,0 — <one sentence>

🔧 Практик — ✅ за — 8,3 — <one sentence>

**☠️ Що може вбити:** <one line> · **Як перевірити:** <one line>

**🤝 Згодні:** <one line>

**⚔️ Сперечаються:** <one line>

**🕳 Сліпі зони:** <one line>

**🔁 Що змінить вердикт:** <one line>

**📚 Джерела:** <N підтверджено, M відхилено, K не перевірено (Gemini)> (or «лише бриф») · **💸** <cost> · **📄 Повний звіт:** <page link>
```

### 4d. The archive

- The record goes to GitHub as a document change: into this chat's own open PR when it has one; otherwise a PR `[RADA] <title>` with only `docs/councils/` files. The page HTML is never committed: it is built from the record.

### 4e. The owner's decision

The owner tells the chat (no buttons on the page). Write it into the record — `decision` (`accepted` / `thinking` / `reconvene`), `decision_note`, `decision_date`, and the `✅ Рішення власниці` section — in this chat's PR or a `[RADA]` PR, and republish the page from the record (same `url`).

When the owner answers with an option number («1», «2», «3»), write that option into `decision_note` and set `decision: accepted`; «подумаю» → `thinking`; «ще раз» → `reconvene`.

Then stop. The verdict is advice: a feature or a step still goes through the normal workflow (plan → the owner's OK → code). Do not start the first step on your own.
