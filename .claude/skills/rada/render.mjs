#!/usr/bin/env node
// builds a council's page from its Markdown record.
//   node .claude/skills/rada/render.mjs docs/councils/<file>.md <out.html> [--full]
// Without --full: the body for the claude.ai page (the Artifact publish adds the document shell).
// --full: a whole document. The page itself lives in ./render.ts. Needs Node.js 22.18+.
import { readFileSync, writeFileSync } from "node:fs";
import { councilName, councilPage, parseCouncil } from "./render.ts";

const [input, output, flag] = process.argv.slice(2);
if (!input || !output) {
  process.stderr.write("usage: render.mjs <council.md> <out.html> [--full]\n");
  process.exit(1);
}
const council = parseCouncil(readFileSync(input, "utf8"));
writeFileSync(output, councilPage(council, flag === "--full"));
process.stdout.write(`${councilName(council)}\n`);
