# Step codes
| Code | Scope |
|---|---|
| CI | Process, CI, tooling, docs |
| SITE | Main site pages, navigation, UI |
| TEST | Clinical questionnaires, scoring, PDF export, test history (Google Drive) |
| JOURNAL | Emotion journal |
| ENTRO | EntroLog |
| DOCS | Documentation only |
| RADA | Council records only (not a step) |

## Rules
- Numbering is separate per code, so parallel chats never collide; a sub-step adds a letter (`TEST-2a`).
- Reserve a code first: grep it in `docs/decisions/`, `docs/backlog/` and open PR titles, then open a draft PR `[CODE-n] …` at once — the draft title is the reservation.
- A PR that finishes several steps names them all: `[CI-2][CI-3] …`.
