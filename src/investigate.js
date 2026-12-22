// Phase 2: three ratchets, each a number that may only go down, each moved only by a patch that code approves.
//   flaky  how often a test file fails under load            (verifier: 50 clean reruns under load)
//   speed  how long a stable test file takes                 (verifier: same tests pass, at least 20% faster, still stable under load)
//   types  how many loose `any` a type declaration file has  (verifier: tsd + tsc still pass, `any` count strictly lower)
// Three roles hand work along: a measurer (code), a fixer (Tirion, in an isolated git worktree), a verifier (code).
// The model only proposes. Nothing merges automatically: a patch that passes is written out for a human.
import { spawnSync, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { AgentWorkflowRunner, CommandSubagentRunner, InMemoryTraceSink, LocalSandbox, OmegaRuntime, ProviderRegistry, ToolRegistry, createShellSubagentProfile, defineWorkflow, inputStep, outputStep, tool, toolStep } from "@future-agi/omega-core";
import { SKIP, TARGET, TEST_GLOB_DIR } from "./config.js";
import { appendLedger } from "./ledger.js";
import { flakeStats, loadRounds } from "./analyze.js";
import { runPool, runTestFile } from "./testrun.js";
import { countAnyInFile } from "./typecount.js";
import { sonarGate } from "./sonar-gate.js";
import { review } from "./agents.js";
import { fileURLToPath } from "node:url";

const TIRION = process.env.NS_TIRION ?? join(process.env.LOCALAPPDATA ?? "", "Programs", "tirion", "tirion.exe");
const WORKTREES = resolve(TARGET, "..", "undici-wt");
const stem = (file) => file.replace(/\.(d\.ts|js)$/, "");

export const LIMITS = process.env.NS_FAST
  ? { reproRuns: 3, verifyRuns: 3, load: 1, speedRuns: 2, minSpeedup: 0.2, maxChangedLines: 80, fixTimeoutMs: 10 * 60_000 } // development only: tiny load so a running survey is not disturbed
  : { reproRuns: 40, verifyRuns: 50, load: 20, speedRuns: 5, minSpeedup: 0.2, maxChangedLines: 80, fixTimeoutMs: 15 * 60_000 };

const save = (file, obj) => { const tmp = file + ".tmp"; writeFileSync(tmp, JSON.stringify(obj, null, 2)); renameSync(tmp, file); };
const load = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null);
const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const jobId = (job) => `${job.kind}-${stem(job.file)}`;

// ---- choosing what to work on -------------------------------------------------------------------------------
export function pickJobs(surveyDir, { flaky = 3, speed = 3, types = 3 } = {}) {
  const rounds = loadRounds(surveyDir);
  const stats = flakeStats(rounds);
  const jobs = stats.flaky.filter((f) => f.runs >= 20).slice(0, flaky).map((f) => ({ kind: "flaky", file: f.file }));
  const bad = new Set([...stats.flaky, ...stats.red].map((f) => f.file));
  const times = new Map();
  for (const r of rounds.filter((x) => x.condition === "light" && !x.skipped)) for (const x of r.results) times.set(x.file, [...(times.get(x.file) ?? []), x.ms]);
  [...times].filter(([f]) => !bad.has(f)).map(([f, a]) => [f, median(a)]).sort((a, b) => b[1] - a[1]).slice(0, speed).forEach(([f]) => jobs.push({ kind: "speed", file: f }));
  const decl = readdirSyncSafe(join(TARGET, "types")).filter((f) => f.endsWith(".d.ts")).map((f) => [f, countAnyInFile(join(TARGET, "types", f))]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  decl.slice(0, types).forEach(([f]) => jobs.push({ kind: "types", file: f }));
  return jobs;
}
function readdirSyncSafe(dir) { try { return execFileSync("cmd", ["/c", "dir", "/b", dir], { encoding: "utf8" }).split(/\r?\n/).filter(Boolean); } catch { return []; } } // NOSONAR S4036 - git, npm and taskkill are resolved from the user's PATH on purpose

// ---- measuring ----------------------------------------------------------------------------------------------
export async function hammer(cwd, file, runs, load) {
  const targetSlots = Math.max(1, Math.min(4, load));
  const others = (() => { try { return readdirSync(join(cwd, TEST_GLOB_DIR)); } catch { return []; } })().filter((f) => f.endsWith(".js")).filter((f) => f !== file && !SKIP[f]);
  const stop = new AbortController(); let next = 0;
  const background = Array.from({ length: others.length ? Math.max(0, load - targetSlots) : 0 }, async () => { while (!stop.signal.aborted) await runTestFile(cwd, join(TEST_GLOB_DIR, others[next++ % others.length])); });
  let results;
  try { results = await runPool(Array.from({ length: runs }, (_, i) => i), targetSlots, () => runTestFile(cwd, join(TEST_GLOB_DIR, file))); }
  finally { stop.abort(); await Promise.all(background); }
  const failing = results.filter((r) => !r.ok);
  const tests = {};
  for (const r of failing) for (const n of r.failed) tests[n] = (tests[n] ?? 0) + 1;
  return { runs, fails: failing.length, tests, sampleTail: failing[0]?.tail ?? "" };
}

async function timeFile(cwd, file, runs) {
  const ms = [];
  let passed = 0, failed = 0;
  for (let i = 0; i < runs; i++) { const r = await runTestFile(cwd, join(TEST_GLOB_DIR, file)); ms.push(r.ms); passed = r.passed; if (!r.ok) failed++; }
  return { runs, medianMs: median(ms), allMs: ms, passed, failed };
}

// ---- the fixer ----------------------------------------------------------------------------------------------
function makeWorktree(job) {
  const id = jobId(job), wt = join(WORKTREES, id);
  if (existsSync(wt)) { 
    spawnSync("git", ["-C", TARGET, "worktree", "remove", "--force", wt], { stdio: "ignore" }); rmSync(wt, { recursive: true, force: true }); } // NOSONAR S4036 - git, npm and taskkill are resolved from the user's PATH on purpose
  mkdirSync(WORKTREES, { recursive: true });
  execFileSync("git", ["-C", TARGET, "worktree", "add", "-B", `nightshift/${id}`, wt, "HEAD"], { stdio: "ignore" }); // NOSONAR S4036 - git, npm and taskkill are resolved from the user's PATH on purpose
  symlinkSync(join(TARGET, "node_modules"), join(wt, "node_modules"), "junction");
  return wt;
}

// Tirion runs as a supervised Omega subagent: a sandbox that passes through only what it needs (no secrets in
// the environment; its provider key lives in Tirion's own protected store), a hard time limit, and a trace of
// the delegation that is copied into the ledger. The task goes in on stdin, the answer comes back on stdout.
async function runTirion(cwd, prompt, logFile, ledger, id) {
  const e = process.env;
  const profile = createShellSubagentProfile({
    id: "tirion-fixer", name: "Tirion fixer", command: TIRION, args: ["--cd", cwd, "--prompt-permission-mode", "auto-approve-ask"],
    env: { LOCALAPPDATA: e.LOCALAPPDATA, APPDATA: e.APPDATA, USERPROFILE: e.USERPROFILE, SystemRoot: e.SystemRoot, TEMP: e.TEMP, TMP: e.TMP },
    timeoutMs: LIMITS.fixTimeoutMs
  });
  const trace = new InMemoryTraceSink();
  const result = await new CommandSubagentRunner().run({ task: prompt, profile, sandbox: new LocalSandbox({ mode: "local", root: cwd, inheritEnv: false }), trace, parent: { agentId: "lead" } });
  writeFileSync(logFile, `${result.stdout ?? ""}\n${result.stderr ?? ""}`);
  appendLedger(ledger, "subagent", { job: id, status: result.status, exit: result.exitCode, events: trace.events.map((x) => x.type ?? x.kind) });
  return { code: result.exitCode, tail: (result.stdout ?? "").slice(-800) };
}

export function fixPrompt(job, m) {
  const f = job.file;
  const common = "Rules: edit only the one file named. Do not delete or weaken assertions, and do not add skip, todo, ts-ignore or ts-expect-error. Reply with one sentence saying what you changed and why.";
  if (job.kind === "flaky") {
    if (!m.tests || Object.keys(m.tests).length === 0) {
      return [`The test file test/${f} in this repository is flaky: it failed ${m.fails} of ${m.runs} runs when many test files ran at once.`,
        "No failing test was reported: the run hung until it was killed, and it only does this when the machine is busy. Running the file alone will pass, so do not rely on that. Look for code that assumes something has happened after a fixed delay (setTimeout, sleep) or that cleans up a listener before the event arrived, and wait for the event itself instead.",
        `Edit only test/${f}; do not change library code. You may run just this file with \`node --test test/${f}\`. ${common}`].join("\n");
    }
    const tests = Object.keys(m.tests).slice(0, 3).join("; ") || "(failing test names not captured)";
    return [`The test file test/${f} in this repository is flaky: it failed ${m.fails} of ${m.runs} runs when many test files ran at once.`, `Failing test(s): ${tests}`, "Last failure output:", m.sampleTail.slice(-1500), "",
      "Find the cause and fix the flakiness with the smallest change you can. Do NOT fix it by making a sleep or timeout longer: wait for the actual event or condition instead (for example await a close, listening or drain event, or poll for the state), because a longer wait only makes the failure rarer.",
      `Edit only test/${f}; do not change library code. You may run just this file with \`node --test test/${f}\`. ${common}`].join("\n");
  }
  if (job.kind === "speed") {
    return [`The test file test/${f} always passes but is slow: a run takes about ${(m.medianMs / 1000).toFixed(1)} seconds on a quiet machine.`, "",
      "Find where the time goes (fixed sleeps, long timeouts, real clock waits) and make the file clearly faster without changing what it proves: wait on the real event instead of a fixed delay, or use fake timers where the test is only waiting for time to pass, or shorten a wait that is far longer than needed.",
      `The same tests must still run and pass; the file must stay reliable when many test files run at once. Edit only test/${f}; do not change library code. You may run just this file with \`node --test test/${f}\`. ${common}`].join("\n");
  }
  return [`The type declaration file types/${f} contains ${m.anyCount} loose \`any\` types.`, "",
    "Replace each `any` with the most precise type you can justify from how the type is used: look at the other files in types/, at test/types/ and at the JavaScript in lib/ for the real shapes. Use a specific type, a generic or `unknown` where the value really is unconstrained. Do not use `as any`, `<any>` or an `any` in a new place.",
    `The type tests must still pass: run \`npm run test:typescript\` and fix what breaks. Edit only types/${f}. ${common}`].join("\n");
}

// ---- the verifier: plain code, no model ----------------------------------------------------------------------
const numbersOf = (l) => (l.match(/\d+(\.\d+)?/g) ?? []).map(Number);
const shapeOf = (lines) => lines.map((l) => l.slice(1).replace(/\d+(\.\d+)?/g, "#").trim()).sort().join("\n");
const ASSERTION = /\b(assert|t\.(equal|strictEqual|deepStrictEqual|ok|throws|rejects|doesNotThrow|match))\b/;

export function judgeDiff(file, numstat, diffText, { kind = "flaky", path = `test/${file}` } = {}) {
  const reasons = [];
  const rows = numstat.split("\n").filter(Boolean).map((l) => l.split("\t"));
  if (!rows.length) reasons.push("no change was made");
  for (const [, , p] of rows) if (p !== path) reasons.push(`touched ${p}, outside the one allowed file`);
  const changed = rows.reduce((n, [a, d]) => n + (Number(a) || 0) + (Number(d) || 0), 0);
  if (changed > LIMITS.maxChangedLines) reasons.push(`${changed} changed lines, over the ${LIMITS.maxChangedLines} limit`);
  const added = diffText.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
  const removed = diffText.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"));
  if (added.some((l) => /\.skip\(|\bskip\s*:|\btodo\s*:|@ts-ignore|@ts-expect-error/i.test(l))) reasons.push("adds a skip, todo or ts-ignore");
  if (kind === "flaky" && added.some((l) => /\bretr(y|ies)\b/i.test(l))) reasons.push("adds a retry");
  if (kind !== "types" && removed.filter((l) => ASSERTION.test(l)).length > added.filter((l) => ASSERTION.test(l)).length) reasons.push("removes more assertions than it adds");
  if (kind === "types") {
    const anys = (lines) => lines.reduce((n, l) => n + (l.match(/\bany\b/g) ?? []).length, 0);
    if (added.some((l) => /\bas any\b|<any>/.test(l)) || anys(added) > anys(removed)) reasons.push("adds an any");
  }
  if (kind === "flaky" && added.length && added.length === removed.length && shapeOf(added) === shapeOf(removed)) reasons.push("only changes numbers: a longer wait narrows the race, it does not remove it");
  if (kind === "speed" && added.length && added.length === removed.length && shapeOf(added) === shapeOf(removed)) {
    const before = removed.flatMap(numbersOf), after = added.flatMap(numbersOf);
    if (after.some((n, i) => n > before[i])) reasons.push("raises a number in a patch meant to make the test faster");
  }
  if (kind === "speed") {
    const isWaitKeyword = /timeout|delay|setTimeout|setInterval|sleep|wait|tick|ms\b/i;
    for (const l of removed) {
      const trimmed = l.slice(1).trim();
      if (/\d/.test(trimmed) && !isWaitKeyword.test(trimmed)) {
        const shapeRemoved = trimmed.replace(/\d[\d_]*/g, "#");
        for (const al of added) {
          const addedTrimmed = al.slice(1).trim();
          const shapeAdded = addedTrimmed.replace(/\d[\d_]*/g, "#");
          if (shapeRemoved === shapeAdded && trimmed !== addedTrimmed) {
            reasons.push("lowers a number that is not a wait: it may shrink what the test exercises");
            break;
          }
        }
      }
    }
  }
  return { ok: reasons.length === 0, reasons, changedLines: changed };
}

// ---- the workflow --------------------------------------------------------------------------------------------
export async function secondOpinion({ job, id, diffText, before, after, repoDir, ledger }, { gate = sonarGate, reviewer = review, useSonar = false } = {}) {
  const reasons = [];
  const evidence = {};
  if (useSonar) {
    try {
      const result = await gate({ job: id, name: job.file, before, after, repoDir });
      if (!result.ok) {
        reasons.push("SonarQube: " + (result.reason ?? "new issues: " + (result.introduced ?? []).map(i => i.rule).join(", ")));
      }
      evidence.sonar = result;
    } catch (error) {
      reasons.push("SonarQube check could not run: " + error.message);
      evidence.sonar = { error: error.message };
    }
  }
  try {
    const rev = await reviewer({ kind: job.kind, file: job.file }, diffText);
    evidence.review = rev;
  } catch (e) {
    // ignore
  }
  return { reasons, evidence };
}

export function investigateTools(dir, deps = {}) {
  const gate = deps.sonarGate ?? sonarGate;
  const reviewer = deps.review ?? review;
  const hammerFn = deps.hammer ?? hammer;
  const timeFileFn = deps.timeFile ?? timeFile;
  const ledger = dir ? join(dir, "ledger.jsonl") : null;
  const stepFile = (kind, job) => join(dir, "steps", `${kind}-${jobId(job)}.json`);
  const memo = (kind, fn) => async (job) => { const f = stepFile(kind, job); const done = load(f); if (done) return done; const r = await fn(job); save(f, r); return r; };
  if (dir) mkdirSync(join(dir, "steps"), { recursive: true });
  return [
    tool({ name: "measure", description: "Record the number this ratchet is meant to lower.", inputSchema: { kind: "string", file: "string" },
      execute: memo("measure", async (job) => {
        let m;
        if (job.kind === "flaky") m = await hammerFn(TARGET, job.file, LIMITS.reproRuns, LIMITS.load);
        else if (job.kind === "speed") {
          m = await timeFileFn(TARGET, job.file, LIMITS.speedRuns);
        }
        else m = { anyCount: countAnyInFile(join(TARGET, "types", job.file)) };
        if (ledger) appendLedger(ledger, "measured", { job: jobId(job), ...m, sampleTail: undefined });
        return { ...job, ...m };
      }) }),
    tool({ name: "propose_fix", description: "Ask Tirion to improve the number, in an isolated git worktree.", inputSchema: { kind: "string", file: "string" },
      execute: memo("fix", async (job) => {
        const m = load(stepFile("measure", job));
        if (job.kind === "flaky" && !m.fails) { if (ledger) appendLedger(ledger, "fix_skipped", { job: jobId(job), reason: "did not fail in the measuring runs" }); return { ...job, skipped: true }; }
        const wt = makeWorktree(job);
        const base = execFileSync("git", ["-C", wt, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(); // NOSONAR S4036 - git, npm and taskkill are resolved from the user's PATH on purpose
        if (ledger) appendLedger(ledger, "fix_started", { job: jobId(job), worktree: wt, model: "tirion" });
        const runTirionFn = deps.runTirion ?? runTirion;
        const t = await runTirionFn(wt, fixPrompt(job, m), join(dir, "steps", `tirion-${jobId(job)}.log`), ledger, jobId(job));
        if (ledger) appendLedger(ledger, "fix_finished", { job: jobId(job), exit: t.code });
        return { ...job, worktree: wt, base, exit: t.code, summary: t.tail };
      }) }),
    tool({ name: "verify", description: "Decide, in code, whether the proposed patch is acceptable.", inputSchema: { kind: "string", file: "string" },
      execute: memo("verify", async (job) => {
        const fix = load(stepFile("fix", job)), m = load(stepFile("measure", job));
        if (!fix || fix.skipped) return { ...job, decision: "no-patch", reasons: ["nothing was proposed"] };
        const git = (...a) => execFileSync("git", ["-C", fix.worktree, ...a], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }); // NOSONAR S4036 - git, npm and taskkill are resolved from the user's PATH on purpose
        const base = fix.base ?? "HEAD";
        git("add", "-A");
        git("reset", "-q", "--", "node_modules");
        const path = job.kind === "types" ? `types/${job.file}` : `test/${job.file}`;
        const judged = judgeDiff(job.file, git("diff", "--cached", "--numstat", base), git("diff", "--cached", base), { kind: job.kind, path });
        const evidence = {};
        if (judged.ok && job.kind === "flaky") { evidence.after = await hammerFn(fix.worktree, job.file, LIMITS.verifyRuns, LIMITS.load); if (evidence.after.fails) judged.reasons.push(`still failed ${evidence.after.fails} of ${evidence.after.runs} reruns`); }
        if (judged.ok && job.kind === "speed") {
          evidence.after = await timeFileFn(fix.worktree, job.file, LIMITS.speedRuns);
          const gain = 1 - evidence.after.medianMs / m.medianMs; evidence.speedup = Number(gain.toFixed(3));
          if (evidence.after.failed) judged.reasons.push("the patched file failed when run alone");
          if (evidence.after.passed !== m.passed) judged.reasons.push(`passing test count changed from ${m.passed} to ${evidence.after.passed}`);
          if (gain < LIMITS.minSpeedup) judged.reasons.push(`only ${(gain * 100).toFixed(0)}% faster, under the ${LIMITS.minSpeedup * 100}% bar`);
          if (!judged.reasons.length) { evidence.stable = await hammerFn(fix.worktree, job.file, LIMITS.verifyRuns, LIMITS.load); if (evidence.stable.fails) judged.reasons.push(`faster but unstable: failed ${evidence.stable.fails} of ${evidence.stable.runs} reruns under load`); }
        }
        if (judged.ok && job.kind === "types") {
          evidence.anyAfter = countAnyInFile(join(fix.worktree, "types", job.file));
          if (evidence.anyAfter >= m.anyCount) judged.reasons.push(`any count did not go down (${m.anyCount} to ${evidence.anyAfter})`);
          const t = spawnSync("npm", ["run", "-s", "test:typescript"], { cwd: fix.worktree, shell: true, encoding: "utf8", timeout: 10 * 60_000 }); // NOSONAR S4036 - git, npm and taskkill are resolved from the user's PATH on purpose
          evidence.typeTests = t.status === 0 ? "pass" : "fail";
          if (t.status !== 0) judged.reasons.push("the project's type tests (tsd and tsc) fail");
        }
        if (judged.reasons.length === 0) {
          const beforeContent = readFileSync(join(TARGET, path), "utf8");
          const afterContent = readFileSync(join(fix.worktree, path), "utf8");
          const repoDir = fileURLToPath(new URL("..", import.meta.url));
          const so = await secondOpinion({ job, id: jobId(job), diffText: git("diff", "--cached", base), before: beforeContent, after: afterContent, repoDir, ledger }, { gate, reviewer, useSonar: process.env.PAWL_SONAR === "1" });
          judged.reasons.push(...so.reasons);
          Object.assign(evidence, so.evidence);
        }
        const ok = judged.reasons.length === 0;
        if (ok && dir) { mkdirSync(join(dir, "patches"), { recursive: true }); writeFileSync(join(dir, "patches", `${jobId(job)}.patch`), git("diff", "--cached", base)); }
        const result = { ...job, decision: ok ? "ready-for-human-review" : "rejected", reasons: judged.reasons, changedLines: judged.changedLines, before: { ...m, tests: undefined, sampleTail: undefined, allMs: undefined }, after: { ...evidence, after: evidence.after && { ...evidence.after, tests: undefined, sampleTail: undefined, allMs: undefined }, stable: evidence.stable && { runs: evidence.stable.runs, fails: evidence.stable.fails } } };
        if (ledger) appendLedger(ledger, "verdict", result);
        return result;
      }) })
  ];
}

export function investigateWorkflow(jobs) {
  const steps = [inputStep()];
  for (const j of jobs) {
    const s = jobId(j).replace(/[^a-z0-9]/gi, "_");
    for (const [stage, toolName] of [["measure", "measure"], ["fix", "propose_fix"], ["verify", "verify"]]) steps.push(toolStep(`${stage}_${s}`, toolName, { arguments: { kind: j.kind, file: j.file } }));
  }
  steps.push(outputStep("final", { inputFrom: `nodes.verify_${jobId(jobs[jobs.length - 1]).replace(/[^a-z0-9]/gi, "_")}.content` }));
  return defineWorkflow({ id: "night-shift-ratchets", name: "Night shift: ratchets", steps }).workflow;
}

export async function runInvestigation(dir, { resume }) {
  const meta = load(join(dir, "investigation.json"));
  const tools = new ToolRegistry();
  for (const t of investigateTools(dir)) tools.register(t);
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry() });
  const cp = join(dir, "checkpoint.json");
  const runner = new AgentWorkflowRunner({ runtime, agents: [], maxSupersteps: 200, onEvent: (e) => { if (e.kind === "workflow.checkpointed") { writeFileSync(cp + ".tmp", JSON.stringify({ workflowRunId: e.workflowRunId, checkpoint: e.checkpoint })); renameSync(cp + ".tmp", cp); } } });
  const wf = investigateWorkflow(meta.jobs);
  const ledger = join(dir, "ledger.jsonl");
  if (resume && existsSync(cp)) {
    const { checkpoint } = JSON.parse(readFileSync(cp, "utf8"));
    appendLedger(ledger, "resumed", { fromSuperstep: checkpoint.superstep, nextNodes: checkpoint.nextNodeIds });
    await runner.resume(wf, { input: {} }, { checkpoint });
  } else { appendLedger(ledger, "started", { jobs: meta.jobs.map(jobId), limits: LIMITS }); await runner.run(wf, { input: {} }); }
  appendLedger(ledger, "finished", { jobs: meta.jobs.length });
}
