#!/usr/bin/env node
// builds a plan's page from its Markdown record.
//   node .claude/skills/plan/render.mjs docs/plans/<file>.md <out.html>
// Writes a whole document (the file sent to the owner). The page itself lives in ./render.ts.
// Needs Node.js 22.18+ (runs .ts files directly).
import { readFileSync, writeFileSync } from "node:fs";
import { parsePlan, planName, planPage } from "./render.ts";

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  process.stderr.write("usage: render.mjs <plan.md> <out.html>\n");
  process.exit(1);
}
const plan = parsePlan(readFileSync(input, "utf8"));
writeFileSync(output, planPage(plan, true));
process.stdout.write(`${planName(plan)}\n`);
