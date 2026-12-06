#!/usr/bin/env node
// where is a change? One read-only command instead of 5–8 hand-made `gh api` calls while a
// chat waits for checks, the merge queue and the deploy (CLAUDE.md "Quiet work", "Production").
//
//   node scripts/where-is.mjs <PR number | commit> [--json] [--no-logs]
//
// Reads GitHub through `gh api` (GET only) and the site through `curl` (/api/ops/status — the cloud
// token from WHERE_IS_OPS_TOKEN if set, or added by a proxy — and /api/health).
// Prints a short summary (or ≤ 30 lines of JSON) ending in one verdict word, see verdict() below.
// Never writes anything anywhere: no labels, comments, runs, deploys. Needs `gh` (signed in) and `curl`.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

// ADAPT to the project (or set the environment variables):
//   WHERE_IS_REPO      owner/name on GitHub (default: read from `git remote get-url origin`)
//   WHERE_IS_SITE      the live site, e.g. https://example.com (unset: the site part is skipped)
//   WHERE_IS_WORKFLOW  the main CI workflow file that also deploys (job named "deploy")
// The site should answer GET /api/ops/status with {commit, image?, migrations?: {behind, applied: {last}}}
// and GET /api/health with {"ok": true}; the deploy job should print "deployed: …" or "superseded: …".
// The merge queue part expects a `queue` label and scratch branches merge-queue/pr-<n> (optional).
const repoFromGit = () => {
  try {
    const url = execFileSync("git", ["remote", "get-url", "origin"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return (url.match(/github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/) || [])[1] || "";
  } catch {
    return "";
  }
};
const REPO = process.env.WHERE_IS_REPO || repoFromGit();
// TriScreen defaults: static site on GitHub Pages, checks in checks.yml (no deploy job; Pages deploys itself).
const SITE = process.env.WHERE_IS_SITE ?? "https://ikunstler-maker.github.io/TriScreen";
const DB_WORKFLOW = process.env.WHERE_IS_WORKFLOW || ".github/workflows/checks.yml";
// WHERE_IS_PAGES=0 switches back to the /api/ops/status + /api/health site check.
const PAGES = (process.env.WHERE_IS_PAGES ?? "1") !== "0";
const RUNNERS = new RegExp(process.env.WHERE_IS_RUNNERS || ".");
//   WHERE_IS_RUNNERS   regexp of own runner names (e.g. ^my-ci), WHERE_IS_OPS_TOKEN bearer token for /api/ops/status
const IDLE_MS = 30 * 60 * 1000;
const LOG_LINES = 30;

// ---------- pure part (tested by scripts/test-where-is.mjs) ----------

// A job as the summary shows it: name, state, runner.
export const jobLine = (j) => ({
  name: j.name,
  state: j.status === "completed" ? j.conclusion : j.status,
  runner: j.runner_name || null,
});

const BAD = new Set(["failure", "cancelled", "timed_out", "startup_failure", "action_required"]);
export const failedJobs = (jobs) => (jobs || []).filter((j) => j.status === "completed" && BAD.has(j.conclusion));
const running = (jobs) => (jobs || []).some((j) => j.status !== "completed");

// The deploy job's own words: "deployed: …" or "superseded: …" (echo lines of the script are skipped).
export const deployWord = (log) => {
  const m = String(log || "").match(/^\S+Z (deployed|superseded): .*$/m);
  return m ? m[1] : null;
};

// Last lines of a job log without timestamps and colour codes.
export const logTail = (log, n = LOG_LINES) =>
  String(log || "")
    .split("\n")
    .map((l) => l.replace(/^\S+Z /, "").replace(/\x1b\[[0-9;]*m/g, "").trimEnd())
    .filter((l) => l && !l.startsWith("##[group]") && !l.startsWith("##[endgroup]"))
    .slice(-n);

// Verdict words:
//   draft                 PR is a draft (no checks run)
//   red                   a check, the queue run or main's run failed (see failed / queueNote)
//   runners_idle_30min    jobs wait 30+ min and no own runner (WHERE_IS_RUNNERS) works on anything: tell the owner
//   testing_in_queue      the queue is testing this PR merged into the newest main
//   queued_behind_others  labelled `queue`, other PRs ahead (see queue.position)
//   running               the PR's own run is still going
//   actions_down          GitHub Actions runs fail to start (startup_failure, no jobs): only the owner can fix it
//                         (GitHub → Settings → Billing / Actions); nothing moves until then
//   ready_not_queued      ready, own run done, no `queue` label (label it, or it was removed: queueNote)
//   merged_no_main_run    merged, but main has no Database run on the merge commit (or it never started)
//   merged_not_live       merged, main's run / deploy still going, or superseded and the newer one not live yet
//   live                  the site runs this commit or a newer main commit that contains it, health ok
//   unknown               data missing (see reason) — never read it as live
export function verdict(s) {
  if (!s || s.error) return { word: "unknown", reason: s?.error || "no data" };
  if (s.actionsDown) return { word: "actions_down", reason: s.actionsDown };
  const stalled = s.runners && s.runners.oldestQueuedMs >= IDLE_MS && s.runners.busy === 0;
  if (s.kind === "pr" && s.pr.state === "open") {
    if (s.pr.draft) return { word: "draft", reason: "mark it ready for review to start the checks" };
    if (s.queue?.testing) {
      if (failedJobs(s.queue.jobs).length) return { word: "red", reason: "the queue run failed" };
      if (stalled) return { word: "runners_idle_30min", reason: "queue jobs wait 30+ min, no runner busy" };
      return { word: "testing_in_queue", reason: "the queue is testing it with the newest main" };
    }
    if (s.queue?.labelled) {
      if (stalled) return { word: "runners_idle_30min", reason: "jobs wait 30+ min, no runner busy" };
      return { word: "queued_behind_others", reason: `position ${s.queue.position} of ${s.queue.length}` };
    }
    if (failedJobs(s.prRun?.jobs).length) return { word: "red", reason: "the PR's own run failed" };
    if (s.queue?.note && /did not pass|conflicts|refused|draft/.test(s.queue.note))
      return { word: "red", reason: "the queue removed the label (see queueNote)" };
    if (s.prRun && (s.prRun.status !== "completed" || running(s.prRun.jobs))) {
      if (stalled) return { word: "runners_idle_30min", reason: "jobs wait 30+ min, no runner busy" };
      return { word: "running", reason: "the PR's own run is still going" };
    }
    return { word: "ready_not_queued", reason: "no `queue` label" };
  }
  if (s.kind === "pr" && !s.pr.merged) return { word: "unknown", reason: "closed without merging" };
  // Merged PR or a commit on main.
  if (s.site?.containsSha && s.site.health) {
    const img = s.site.image && s.site.image !== s.site.commit ? " (image of an older commit: a rollback?)" : "";
    return { word: "live", reason: `site runs ${short(s.site.commit)}${img}` };
  }
  const run = s.mainRun;
  if (!run) return { word: "merged_no_main_run", reason: s.mainNote || "no Database run on this commit" };
  const bad = failedJobs(run.jobs);
  if (bad.length) return { word: "red", reason: `main's run failed: ${bad.map((j) => j.name).join(", ")}` };
  if (stalled) return { word: "runners_idle_30min", reason: "main's jobs wait 30+ min, no runner busy" };
  if (s.deploy === "superseded") return { word: "merged_not_live", reason: "superseded: follow main's newer run" };
  if (s.site && !s.site.health) return { word: "merged_not_live", reason: "the site's health check fails" };
  return { word: "merged_not_live", reason: run.status === "completed" ? "run done, site not on it yet" : "main's run is going" };
}

const short = (sha) => (sha ? String(sha).slice(0, 7) : null);

// ---------- reading GitHub and the site (GET only) ----------

let calls = 0;
const gh = (path, { json = true } = {}) => {
  calls++;
  const out = execFileSync("gh", ["api", "-X", "GET", path], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 60_000,
  });
  return json ? JSON.parse(out) : out;
};
const tryGh = (path, opts) => {
  try {
    return gh(path, opts);
  } catch {
    return null;
  }
};
const curl = (url, auth) => {
  const args = ["-s", "--max-time", "20", url];
  if (auth && process.env.WHERE_IS_OPS_TOKEN) args.unshift("-H", `Authorization: Bearer ${process.env.WHERE_IS_OPS_TOKEN}`);
  try {
    return JSON.parse(execFileSync("curl", args, { encoding: "utf8", timeout: 30_000 }));
  } catch {
    return null;
  }
};

const jobsOf = (runId) => tryGh(`repos/${REPO}/actions/runs/${runId}/jobs?per_page=100`)?.jobs || [];
const runsOf = (sha) => tryGh(`repos/${REPO}/actions/runs?head_sha=${sha}&per_page=30`)?.workflow_runs || [];
const newest = (runs, path) => runs.filter((r) => r.path === path).sort((a, b) => b.id - a.id)[0] || null;

// Runs that GitHub could not even start carry no workflow path ("BuildFailed") and no jobs.
const startFailed = (r) => r?.conclusion === "startup_failure";

// The repository's newest runs all failed to start → Actions is down for us (billing, a lock, an outage).
function actionsDown(own) {
  if (own && !startFailed(own)) return null;
  const recent = (tryGh(`repos/${REPO}/actions/runs?per_page=5`)?.workflow_runs || []);
  if (!recent.length || !recent.every(startFailed)) return null;
  return `the newest ${recent.length} runs of the repository failed to start (the oldest of them at ${recent[recent.length - 1].created_at}); owner: GitHub → Settings → Billing and plans / Actions`;
}

// Is any own runner (name matching WHERE_IS_RUNNERS, default: any) busy, and how long has the oldest queued job of ours waited?
function runnerState(jobs) {
  const queued = (jobs || []).filter((j) => j.status === "queued");
  if (!queued.length) return null;
  const oldest = Math.min(...queued.map((j) => Date.parse(j.created_at || j.started_at) || Date.now()));
  let busy = 0;
  for (const r of (tryGh(`repos/${REPO}/actions/runs?status=in_progress&per_page=10`)?.workflow_runs || []).slice(0, 4))
    busy += jobsOf(r.id).filter((j) => j.status === "in_progress" && RUNNERS.test(j.runner_name || "")).length;
  return { oldestQueuedMs: Date.now() - oldest, busy };
}

function failedLog(jobs, wantLogs) {
  const bad = failedJobs(jobs)[0];
  if (!wantLogs || !bad || bad.conclusion === "startup_failure") return undefined;
  const log = tryGh(`repos/${REPO}/actions/jobs/${bad.id}/logs`, { json: false });
  return log ? { job: bad.name, tail: logTail(log) } : undefined;
}

// GitHub Pages: the newest `github-pages` deployment says which commit the site serves
// (its latest status "success" = published). The site itself is not fetched (cloud sessions may not reach it).
function pagesState(sha) {
  const d = (tryGh(`repos/${REPO}/deployments?environment=github-pages&per_page=1`) || [])[0];
  if (!d?.sha) return { health: false, error: "no github-pages deployment found" };
  const st = (tryGh(`repos/${REPO}/deployments/${d.id}/statuses?per_page=1`) || [])[0];
  const b = { commit: d.sha, status: st?.state === "success" ? "built" : st?.state || "unknown" };
  let containsSha = b.commit === sha;
  if (!containsSha && sha) {
    const cmp = tryGh(`repos/${REPO}/compare/${sha}...${b.commit}`);
    containsSha = cmp?.status === "ahead" || cmp?.status === "identical";
  }
  return { commit: b.commit, image: null, health: b.status === "built", containsSha, migrationsBehind: null, lastMigration: null };
}

function siteState(sha) {
  if (PAGES) return pagesState(sha);
  if (!SITE) return { health: false, error: "no site set (WHERE_IS_SITE)" };
  const ops = curl(`${SITE}/api/ops/status`, true);
  const health = curl(`${SITE}/api/health`)?.ok === true;
  if (!ops?.commit) return { health, error: "ops status unreadable" };
  let containsSha = ops.commit === sha;
  if (!containsSha && sha) {
    const cmp = tryGh(`repos/${REPO}/compare/${sha}...${ops.commit}`);
    containsSha = cmp?.status === "ahead" || cmp?.status === "identical";
  }
  return {
    commit: ops.commit,
    image: ops.image || null,
    health,
    containsSha,
    migrationsBehind: ops.migrations?.behind ?? null,
    lastMigration: ops.migrations?.applied?.last ?? null,
  };
}

function readMerged(state, sha, wantLogs) {
  const runs = runsOf(sha);
  const run = newest(runs, DB_WORKFLOW);
  if (!run && runs.some(startFailed)) state.actionsDown = actionsDown(null);
  if (!run) {
    const failed = runs.filter((r) => r.conclusion === "startup_failure");
    state.mainNote = failed.length
      ? `only runs that failed to start (${failed.map((r) => r.id).join(", ")})`
      : "no Database run on this commit";
  } else {
    const jobs = run.conclusion === "startup_failure" ? [] : jobsOf(run.id);
    state.mainRun = { id: run.id, status: run.status, conclusion: run.conclusion, url: run.html_url, jobs };
    const dep = jobs.find((j) => j.name === "deploy");
    if (dep?.status === "completed" && dep.conclusion === "success")
      state.deploy = deployWord(tryGh(`repos/${REPO}/actions/jobs/${dep.id}/logs`, { json: false }));
    state.failedLog = failedLog(jobs, wantLogs);
    state.runners = runnerState(jobs);
  }
  state.site = siteState(sha);
}

export function collect(target, { logs = true } = {}) {
  const state = {};
  if (/^\d+$/.test(target)) {
    const pr = gh(`repos/${REPO}/pulls/${target}`);
    const labels = pr.labels.map((l) => l.name);
    state.kind = "pr";
    state.pr = {
      number: pr.number,
      title: pr.title,
      state: pr.state,
      draft: pr.draft,
      merged: pr.merged,
      head: pr.head.sha,
      mergeSha: pr.merged ? pr.merge_commit_sha : null,
      url: pr.html_url,
    };
    if (pr.state === "open") {
      // The queue's last word on this PR (it comments when it removes the label or merges).
      const comments = tryGh(`repos/${REPO}/issues/${pr.number}/comments?per_page=100`) || [];
      const note = comments.filter((c) => /^Merge queue/.test(c.body || "")).pop();
      const queued = (tryGh(`search/issues?q=${encodeURIComponent(`repo:${REPO} is:pr is:open label:queue`)}`)?.items || []).map((i) => i.number);
      const testingRef = tryGh(`repos/${REPO}/git/matching-refs/heads/merge-queue/pr-${pr.number}`) || [];
      const testing = testingRef.some((r) => r.ref === `refs/heads/merge-queue/pr-${pr.number}`);
      state.queue = { labelled: labels.includes("queue"), testing, length: queued.length, note: note ? note.body.slice(0, 300) : null };
      if (state.queue.labelled && !testing) {
        const last = (tryGh(`repos/${REPO}/actions/workflows/merge-queue.yml/runs?per_page=1`)?.workflow_runs || [])[0];
        if (startFailed(last)) state.actionsDown = actionsDown(null);
        // Oldest label first, as the queue picks them (≤ 6 PRs read).
        const at = (n) =>
          (tryGh(`repos/${REPO}/issues/${n}/events?per_page=100`) || [])
            .filter((e) => e.event === "labeled" && e.label?.name === "queue")
            .map((e) => e.created_at)
            .pop() || "9999";
        const order = queued.slice(0, 6).map((n) => [n, at(n)]).sort((a, b) => a[1].localeCompare(b[1]));
        state.queue.position = order.findIndex(([n]) => n === pr.number) + 1 || null;
      }
      if (testing) {
        const qrun = (tryGh(`repos/${REPO}/actions/workflows/merge-queue.yml/runs?status=in_progress&per_page=5`)?.workflow_runs || [])[0];
        state.queue.jobs = qrun ? jobsOf(qrun.id) : [];
        state.queue.url = qrun?.html_url || null;
        state.failedLog = failedLog(state.queue.jobs, logs);
        state.runners = runnerState(state.queue.jobs);
      } else {
        const headRuns = runsOf(pr.head.sha);
        const run = newest(headRuns, DB_WORKFLOW);
        if (!run && !pr.draft && headRuns.some(startFailed)) state.actionsDown = actionsDown(null);
        if (run) {
          const jobs = jobsOf(run.id);
          state.prRun = { id: run.id, status: run.status, conclusion: run.conclusion, url: run.html_url, jobs };
          state.failedLog = failedLog(jobs, logs);
          state.runners = runnerState(jobs);
        }
      }
    } else if (pr.merged) {
      readMerged(state, pr.merge_commit_sha, logs);
    }
  } else if (/^[0-9a-f]{7,40}$/i.test(target)) {
    const c = gh(`repos/${REPO}/commits/${target}`);
    state.kind = "commit";
    state.commit = { sha: c.sha, title: (c.commit?.message || "").split("\n")[0] };
    readMerged(state, c.sha, logs);
  } else {
    throw new Error("give a PR number or a commit (7–40 hex characters)");
  }
  return state;
}

// The compact view: no raw API objects, ≤ 30 lines as JSON.
export function compact(s) {
  const v = verdict(s);
  const jobs = (list) => (list || []).filter((j) => j.conclusion !== "skipped").map(jobLine).map((j) => `${j.name}: ${j.state}${j.runner ? ` @${j.runner}` : ""}`);
  return {
    verdict: v.word,
    reason: v.reason,
    pr: s.pr ? { number: s.pr.number, state: s.pr.merged ? "merged" : s.pr.draft ? "draft" : s.pr.state, head: short(s.pr.head), merge: short(s.pr.mergeSha), title: s.pr.title } : undefined,
    commit: s.commit ? { sha: short(s.commit.sha), title: s.commit.title } : undefined,
    queue: s.queue ? { labelled: s.queue.labelled, testing: s.queue.testing, position: s.queue.position ?? null, length: s.queue.length, run: s.queue.url || null, jobs: s.queue.testing ? jobs(s.queue.jobs) : undefined, queueNote: s.queue.note || undefined } : undefined,
    prRun: s.prRun ? { url: s.prRun.url, status: s.prRun.conclusion || s.prRun.status, jobs: jobs(s.prRun.jobs) } : undefined,
    mainRun: s.mainRun ? { url: s.mainRun.url, status: s.mainRun.conclusion || s.mainRun.status, jobs: jobs(s.mainRun.jobs), deploy: s.deploy || null } : s.mainNote ? { note: s.mainNote } : undefined,
    site: s.site ? { commit: short(s.site.commit), image: short(s.site.image), health: s.site.health, containsThis: s.site.containsSha, migrationsBehind: s.site.migrationsBehind, error: s.site.error } : undefined,
    runners: s.runners ? { oldestQueuedMin: Math.round(s.runners.oldestQueuedMs / 60000), busy: s.runners.busy } : undefined,
    failedLog: s.failedLog,
  };
}

// One top-level key per line, so the JSON stays ≤ 30 lines however many jobs a run has.
export const jsonLines = (c) =>
  "{\n" +
  Object.entries(c)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(",\n") +
  "\n}";

function text(c) {
  const out = [`${c.verdict} — ${c.reason}`];
  if (c.pr) out.push(`PR #${c.pr.number} ${c.pr.state}: ${c.pr.title}`);
  if (c.commit) out.push(`commit ${c.commit.sha}: ${c.commit.title}`);
  if (c.queue) out.push(`queue: ${c.queue.testing ? "testing now" : c.queue.labelled ? `position ${c.queue.position} of ${c.queue.length}` : "not labelled"}${c.queue.queueNote ? ` | last queue note: ${c.queue.queueNote.split("\n")[0]}` : ""}`);
  for (const [k, r] of [["queue run", c.queue?.jobs && c.queue], ["PR run", c.prRun], ["main run", c.mainRun]]) {
    if (!r) continue;
    if (r.note) out.push(`${k}: ${r.note}`);
    else out.push(`${k}: ${r.status ?? ""} ${r.run || r.url || ""}${r.deploy ? ` (deploy: ${r.deploy})` : ""}`, ...(r.jobs || []).map((j) => `  ${j}`));
  }
  if (c.site) out.push(`site: ${c.site.error || `commit ${c.site.commit}, image ${c.site.image}, health ${c.site.health ? "ok" : "FAIL"}, contains this: ${c.site.containsThis}, migrations behind: ${c.site.migrationsBehind}`}`);
  if (c.runners) out.push(`runners: oldest queued job ${c.runners.oldestQueuedMin} min, own-runner jobs running ${c.runners.busy}`);
  if (c.failedLog) out.push(`--- ${c.failedLog.job} (last ${c.failedLog.tail.length} lines) ---`, ...c.failedLog.tail);
  return out.join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = process.argv.slice(2);
  const target = args.find((a) => !a.startsWith("--"));
  if (!target) {
    console.error("usage: node scripts/where-is.mjs <PR number | commit> [--json] [--no-logs]");
    process.exit(2);
  }
  let c;
  try {
    c = compact(collect(target, { logs: !args.includes("--no-logs") }));
  } catch (e) {
    c = { verdict: "unknown", reason: String(e?.message || e).split("\n")[0].slice(0, 200) };
  }
  c.apiCalls = calls;
  console.log(args.includes("--json") ? jsonLines(c) : text(c));
  process.exit(c.verdict === "unknown" ? 1 : 0);
}
