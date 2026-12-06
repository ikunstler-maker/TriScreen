---
name: plan
description: The plan page — whenever a chat proposes a plan or a stage overview to the owner, it shows the 4-column table in chat AND sends an HTML page with the whole picture (summary, steps, diagrams, risks, «Готово, коли»; screen mock-ups only when the owner asks), built from a record in docs/plans/. Use for every plan except answers to questions and small fixes in 1–2 files.
---

# План-сторінка

The owner reads the short table in chat to get her bearings, and the page to see **how** it will be done: where a thing sits on the screen, how it looks, how the parts connect. The table stays exactly as CLAUDE.md describes it (4 columns, emoji, «n/N», waves).

## When

- **Page required:** a new feature or step plan; diagrams or architecture (data flow, services, sign-in, deploy); a plan with 3+ steps or touching >3 files.
- **Mock-ups only on the owner's request** . Build the page without «Як виглядатиме»; when she asks for one, add only that section to the existing record (a targeted edit, not a rewrite), render and send again. For a visual change, say in one line in chat «Можу додати ескіз екрана, якщо потрібно».
- **No page:** a question or fact, a small fix in 1–2 files, a report on finished work (the report has its own rules).
- A changed plan (the owner's edits) → update the same record, render again, send again.

## 1. Write the record

`docs/plans/<yyyy-mm-dd-hhmm>-<code-lower>-<slug>.md` (Kyiv time, Latin file name). Ukrainian text, formal «ви», plain words, no secrets, emails or personal data.

```markdown
---
title: <Розділ> <КОД-букви> - <суть одним рядком>
code: CI-1
when: 2026.11.28-2215
status: proposed
---

## 🧭 Суть
One paragraph: what changes for the owner and her team, and why.

## 📊 Кроки
The same 4-column table as in chat, but each Опис may be fuller.

## 🗺 Схема
(diagrams — see below)

## ✅ Готово, коли
- …

## ⚠️ Ризики
- risk in plain words → how the plan reduces it

## ⌨️ Що потрібно від вас
1. … (or «нічого»)
```

Sections render in file order; leave out «Схема» when there is truly nothing to show; «🖼 Як виглядатиме» (mock-ups) is added only when the owner asks. Other `## …` sections are fine (e.g. «🔀 Варіанти»). `status`: `proposed` → `approved` (after the owner's OK, in the first commit) → `done` (in the last commit before the PR goes to the queue: a merged record is never edited just for its status) or `dropped`.

## 2. Drawings (keep them small — tokens)

- **Flow**, the cheapest: a fenced block ```` ```flow ````, one row per line, boxes joined by `->`, `!` marks what this plan adds or changes:
  ```text
  Ваше завдання -> !Таблиця в чаті -> Ваше «ОК» -> Код -> !✅ РОБОТУ ЗАВЕРШЕНО
  ```
- **SVG / HTML** in ```` ```svg ```` or ```` ```html ```` (drawn as is; scripts, `on…=` handlers and `javascript:`/`data:` links are removed). Ready classes, so you write no CSS:
  - SVG: `class="n"` box, `class="n hl"` changed box, `class="a"` arrow line; text gets the theme colour.
  - Screens: `.screen` > `.bar` (window title / address) + `.body`; `.phone` for a phone; `.cols` puts mock-ups side by side («Було» / «Стане»); `.mark` = the place that changes (dashed accent frame), `.ghost` = what stays as is; `.cap` = a caption under a mock-up.
  - Messages: `.msg` + `.ok` / `.bg` / `.act` / `.fail` (green / amber / accent / red stripe).
- A mock-up shows **place and shape**, not the final pixel design: use the real labels of the interface and the layout of the real screen (read the component), mark only what changes. Say under it «Ескіз: остаточний вигляд — за дизайн-системою».
- No external images, fonts or scripts. Aim for ≤ 4 KB of drawing per page.

## 3. Render and send

```bash
node .claude/skills/plan/render.mjs docs/plans/<file>.md <scratchpad>/<code-lower>-plan.html
```

Then `SendUserFile` with that file (`display: "render"`, caption «План <CODE>: …»), and the chat message: the first line `📋 <CODE> · План: <суть>`, the table, «Готово, коли», one line «Повна картина — у файлі плану вище». After the owner's OK the record (with `status: approved`) goes into the step's first commit (the draft PR). Before the OK it lives only in the working tree.
