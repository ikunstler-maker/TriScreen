# CI / process
## Next by plan
- CI-4 Starter Kit v3 merged into project rules — in review
## Known gaps / follow-ups
- Repo history is "Add files via upload" commits; future work via PRs only
- Accessibility rules (labels, heading levels) not checked yet (`.htmlvalidate.json`)
- Branch protection "require checks to pass" on `main` not enabled (owner, GitHub settings)
- where-is cannot open the site itself from cloud sessions (github.io blocked by the environment network); it trusts the github-pages deployment status (`scripts/where-is.mjs`)
- Council Newcomer runs on Claude until the owner adds `GEMINI_API_KEY` (`.claude/skills/rada/SKILL.md`)
