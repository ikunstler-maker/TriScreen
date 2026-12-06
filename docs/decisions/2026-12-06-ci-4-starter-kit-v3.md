| Date | Decision | What and why |
|---|---|---|
| 2026-12-06 | CI-4 Starter Kit v3 merged, not replaced | General rules (communication, plans with emoji + plan page, council, quiet work, report statuses, «Де зміна», security, parallel chats, where-is) added; all TriScreen-specific content kept. Approved by owner («ОК, за порадами»). |
| 2026-12-06 | CI-4 Secrets stay in a password manager | Kit's plain-text «паролі.txt» rejected: unprotected file. `docs/secrets-and-instructions.md` stays. Owner chose the advice. |
| 2026-12-06 | CI-4 Orchestration kept + council added | Subagents only on «режим оркестрації» (per step) or «збери раду» (per council). |
| 2026-12-06 | CI-4 CLAUDE.md stays ≤60 lines | Plan/report formats and emoji moved to `docs/communication.md`; CLAUDE.md points to it. Saves tokens in every chat. |
| 2026-12-06 | CI-4 Brands rule with exception | Names of services the site really uses (Google Drive, Google Forms) allowed; no other brands' logos or copy. |
| 2026-12-06 | CI-4 Legal texts | Published policy/terms pages stay in Git; drafts of new legal texts do not. |
| 2026-12-06 | CI-4 Step codes | Added DOCS and RADA only; kit's CORE/UI not adopted (overlap with SITE). |
| 2026-12-06 | CI-4 Council Newcomer on Claude | Until the owner adds `GEMINI_API_KEY`, the 5th advisor runs as a Claude agent; `gemini.mjs` kept for later. Owner's request. |
| 2026-12-06 | CI-4 where-is for GitHub Pages | Defaults: site ikunstler-maker.github.io/TriScreen, workflow `checks.yml`; «live» = newest github-pages deployment (status success) contains the commit, because Pages API and github.io are blocked from cloud sessions. |
