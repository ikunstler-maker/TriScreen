// the verdict of scripts/where-is.mjs on ready-made states (no network).
// Run: node scripts/test-where-is.mjs
import assert from "node:assert/strict";
import { verdict, deployWord, logTail, compact, jsonLines } from "./where-is.mjs";

const job = (name, status, conclusion = null, runner = "own-ci-1") => ({ id: 1, name, status, conclusion, runner_name: runner });
const open = (more = {}) => ({ kind: "pr", pr: { number: 1, title: "t", state: "open", draft: false, merged: false, head: "a".repeat(40) }, ...more });
const merged = (more = {}) => ({ kind: "pr", pr: { number: 1, title: "t", state: "closed", draft: false, merged: true, head: "a".repeat(40), mergeSha: "b".repeat(40) }, ...more });
const site = (more = {}) => ({ commit: "b".repeat(40), image: "b".repeat(40), health: true, containsSha: true, ...more });
const w = (s) => verdict(s).word;
const HOUR = 60 * 60 * 1000;

assert.equal(w(null), "unknown");
assert.equal(w({ error: "x" }), "unknown");

// Open PRs.
assert.equal(w(open({ pr: { state: "open", draft: true } })), "draft");
assert.equal(w(open({ queue: { labelled: true, testing: false, position: 3, length: 4 } })), "queued_behind_others");
assert.match(verdict(open({ queue: { labelled: true, testing: false, position: 3, length: 4 } })).reason, /position 3 of 4/);
assert.equal(w(open({ queue: { labelled: true, testing: true, jobs: [job("test / api", "in_progress")] } })), "testing_in_queue");
assert.equal(w(open({ queue: { labelled: true, testing: true, jobs: [job("test / api", "completed", "failure")] } })), "red");
assert.equal(w(open({ prRun: { status: "in_progress", jobs: [job("api", "in_progress")] } })), "running");
assert.equal(w(open({ prRun: { status: "completed", jobs: [job("api", "completed", "failure")] } })), "red");
assert.equal(w(open({ prRun: { status: "completed", jobs: [job("tested", "completed", "success")] } })), "ready_not_queued");
assert.equal(w(open({ queue: { labelled: false, note: "Merge queue (CI-19): this PR conflicts with the newest `main`." } })), "red");
// Runners: a job queued 30+ min with no own-ci runner busy; a long queue behind busy runners is normal.
assert.equal(w(open({ queue: { labelled: true, testing: false, position: 2, length: 2 }, runners: { oldestQueuedMs: HOUR, busy: 0 } })), "runners_idle_30min");
assert.equal(w(open({ queue: { labelled: true, testing: false, position: 2, length: 2 }, runners: { oldestQueuedMs: HOUR, busy: 3 } })), "queued_behind_others");
assert.equal(w(open({ prRun: { status: "queued", jobs: [job("api", "queued", null, null)] }, runners: { oldestQueuedMs: HOUR, busy: 0 } })), "runners_idle_30min");
// Actions cannot start any run: wins over everything else.
assert.equal(w(open({ actionsDown: "x", queue: { labelled: true, testing: false, position: 1, length: 7 } })), "actions_down");
assert.equal(w(merged({ actionsDown: "x", mainNote: "only runs that failed to start" })), "actions_down");

// Merged.
assert.equal(w(merged({ site: site() })), "live");
assert.match(verdict(merged({ site: site({ image: "c".repeat(40) }) })).reason, /rollback/);
assert.equal(w(merged({ site: site({ health: false }) , mainRun: { status: "completed", conclusion: "success", jobs: [] } })), "merged_not_live");
assert.equal(w(merged({ site: site({ containsSha: false }) })), "merged_no_main_run");
assert.equal(w(merged({ site: site({ containsSha: false }), mainRun: { status: "in_progress", jobs: [job("images", "in_progress")] } })), "merged_not_live");
assert.equal(w(merged({ site: site({ containsSha: false }), mainRun: { status: "completed", jobs: [job("deploy", "completed", "failure", "GitHub Actions 1")] } })), "red");
assert.equal(w(merged({ site: site({ containsSha: false }), mainRun: { status: "completed", jobs: [] }, deploy: "superseded" })), "merged_not_live");
assert.match(verdict(merged({ site: site({ containsSha: false }), mainRun: { status: "completed", jobs: [] }, deploy: "superseded" })).reason, /superseded/);
// A green deploy job alone is not «live»: the site must contain the commit.
assert.notEqual(w(merged({ site: site({ containsSha: false }), mainRun: { status: "completed", conclusion: "success", jobs: [job("deploy", "completed", "success")] }, deploy: "deployed" })), "live");
assert.equal(w({ kind: "pr", pr: { state: "closed", merged: false } }), "unknown");

// The deploy job's own words, not the script lines that echo them.
const log = [
  '2026-12-05T18:14:13.3Z \x1b[36;1melse echo "superseded: main moved on to $head" | tee -a x; fi\x1b[0m',
  "2026-12-05T18:20:01.1Z deployed: abc is live (image of abc)",
].join("\n");
assert.equal(deployWord(log), "deployed");
assert.equal(deployWord(log.split("\n")[0]), null);
assert.equal(deployWord("2026-12-05T18:20:01.1Z superseded: main moved on to x"), "superseded");
assert.deepEqual(logTail("2026-01-01T00:00:00Z \x1b[31mError\x1b[0m\n##[group]x\n2026-01-01T00:00:01Z done", 5), ["Error", "done"]);
assert.equal(logTail(Array.from({ length: 100 }, (_, i) => `l${i}`).join("\n")).length, 30);

// Compact JSON: one key per line, skipped jobs left out, ≤ 30 lines.
const c = compact(merged({ site: site(), mainRun: { status: "completed", conclusion: "success", url: "u", jobs: [job("tested", "completed", "success"), job("e2e", "completed", "skipped", null)] }, deploy: "deployed" }));
assert.equal(c.verdict, "live");
assert.deepEqual(c.mainRun.jobs, ["tested: success @own-ci-1"]);
const lines = jsonLines(c).split("\n");
assert.ok(lines.length <= 30);
assert.deepEqual(JSON.parse(jsonLines(c)), JSON.parse(JSON.stringify(c)));

console.log("where-is: all checks passed");
