# Troubleshooting
Format per entry: title — area; Symptom; Root cause; Fix; Verify; Seen (YYYY-MM-DD).



## Running checks locally — CI
- Symptom: need to reproduce CI `checks` job
- Fix: `npx html-validate@8 -f text $(ls *.html | grep -v '^google') entrolog/index.html` and `node scripts/check-links.mjs <same files>`
- Verify: both exit 0
- Seen: 2026-11-24

## Every GitHub Actions run ends `startup_failure` with no jobs — CI
- Symptom: every run ends `startup_failure` at once, no jobs, empty name; `node scripts/where-is.mjs <PR>` answers `actions_down`.
- Root cause: GitHub refuses to start workflows for the account (billing / spending limit, Actions turned off); workflow files are fine.
- Fix: only the owner: GitHub → Settings → Billing and plans, and the repository → Settings → Actions → General. Chats do not re-run or push to «kick» it.
- Verify: a new run gets jobs; where-is no longer says `actions_down`.
- Seen: 2026-12-06 (from Starter Kit v3)

## where-is says `pages build unreadable` / site check fails — CI
- Symptom: `/pages/builds/latest` and `/pages` return 403 «not permitted through this proxy» in cloud sessions.
- Root cause: the session's GitHub proxy blocks Pages API paths; github.io itself is also blocked.
- Fix: where-is reads `deployments?environment=github-pages` + its latest status instead (`scripts/where-is.mjs`, `pagesState`).
- Verify: `node scripts/where-is.mjs <merged PR> --json` → `live`.
- Seen: 2026-12-06
