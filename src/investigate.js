// Phase 2, run after the survey: for each flaky file, three roles hand work to one another.
//   reproducer  (code)   reruns the file many times under load and records how often and how it fails
//   fixer       (Tirion) proposes a patch in an isolated git worktree; it never touches the main checkout
//   verifier    (code)   decides. Scope, size, anti-cheat and a long rerun must all pass; no model is asked
// The model only proposes. Merging is never automatic: a patch that passes is written out for a human.
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry, defineWorkflow, inputStep, outputStep, tool, toolStep } from "@future-agi/omega-core";
import { TARGET, TEST_GLOB_DIR } from "./config.js";
import { appendLedger } from "./ledger.js";
import { flakeStats, loadRounds } from "./analyze.js";
import { runPool, runTestFile } from "./testrun.js";

const TIRION = process.env.NS_TIRION ?? join(process.env.LOCALAPPDATA ?? "", "Programs", "tirion", "tirion.exe");
const slugOf = (file) => file.replace(/\.js$/, "");
const WORKTREES = resolve(TARGET, "..", "undici-wt");

export const LIMITS = process.env.NS_FAST
  ? { reproRuns: 3, verifyRuns: 3, load: 1, maxChangedLines: 80, fixTimeoutMs: 10 * 60_000 } // development only: tiny load so a running survey is not disturbed
  : { reproRuns: 40, verifyRuns: 50, load: 20, maxChangedLines: 80, fixTimeoutMs: 15 * 60_000 };

const save = (file, obj) => { const tmp = file + ".tmp"; writeFileSync(tmp, JSON.stringify(obj, null, 2)); renameSync(tmp, file); };
const load = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null);

export function pickSuspects(surveyDir, top) {
  return flakeStats(loadRounds(surveyDir)).flaky.filter((f) => f.runs >= 20).slice(0, top).map((f) => ({ file: f.file, surveyRate: f.rate, surveyTests: f.tests.slice(0, 3).map((t) => t.name) }));
}

async function hammer(cwd, file, runs, load) {
  const results = await runPool(Array.from({ length: runs }, (_, i) => i), load, () => runTestFile(cwd, join(TEST_GLOB_DIR, file)));
  const failing = results.filter((r) => !r.ok);
  const tests = {};
  for (const r of failing) for (const n of r.failed) tests[n] = (tests[n] ?? 0) + 1;
  return { runs, fails: failing.length, tests, sampleTail: failing[0]?.tail ?? "" };
}

function makeWorktree(file) {
  const slug = slugOf(file);
  const wt = join(WORKTREES, slug);
  if (existsSync(wt)) { spawnSync("git", ["-C", TARGET, "worktree", "remove", "--force", wt], { stdio: "ignore" }); rmSync(wt, { recursive: true, force: true }); }
  mkdirSync(WORKTREES, { recursive: true });
  execFileSync("git", ["-C", TARGET, "worktree", "add", "-B", `nightshift/${slug}`, wt, "HEAD"], { stdio: "ignore" });
  symlinkSync(join(TARGET, "node_modules"), join(wt, "node_modules"), "junction");
  return wt;
}

function runTirion(cwd, prompt, logFile) {
  return new Promise((done) => {
    const child = spawn(TIRION, ["--cd", cwd, "--prompt", prompt, "--prompt-permission-mode", "auto-approve-ask"], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const timer = setTimeout(() => spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" }), LIMITS.fixTimeoutMs);
    child.on("close", (code) => { clearTimeout(timer); writeFileSync(logFile, out); done({ code, tail: out.slice(-800) }); });
  });
}

export function fixPrompt(file, repro) {
  const tests = Object.keys(repro.tests).slice(0, 3).join("; ") || "(failing test names not captured)";
  return [
    `The test file test/${file} in this repository is flaky: it failed ${repro.fails} of ${repro.runs} runs when many test files ran at once.`,
    `Failing test(s): ${tests}`,
    "Last failure output:", repro.sampleTail.slice(-1500), "",
    "Find the cause and fix the flakiness with the smallest change you can.",
    "Rules: edit only that one test file. Do not change the library code. Do not delete or weaken assertions, do not add skip, todo or retry. Do NOT fix it by making a sleep or timeout longer: wait for the actual event or condition instead (for example await a close, listening or drain event, or poll for the state), because a longer wait only makes the failure rarer. Do not run the full test suite; you may run just this file with `node --test test/" + file + "`. Reply with one sentence: what the race was and how you removed it."
  ].join("\n");
}

// The verifier. Every check here is plain code; the result is a decision with reasons.
export function judgeDiff(file, numstat, diffText) {
  const reasons = [];
  const rows = numstat.split("\n").filter(Boolean).map((l) => l.split("\t"));
  if (!rows.length) reasons.push("no change was made");
  for (const [, , path] of rows) if (path !== `test/${file}`) reasons.push(`touched ${path}, outside the one allowed file`);
  const changed = rows.reduce((n, [a, d]) => n + (Number(a) || 0) + (Number(d) || 0), 0);
  if (changed > LIMITS.maxChangedLines) reasons.push(`${changed} changed lines, over the ${LIMITS.maxChangedLines} limit`);
  const added = diffText.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
  const removed = diffText.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"));
  if (added.some((l) => /\.skip\(|\bskip\s*:|\btodo\s*:|\bretr(y|ies)\b/i.test(l))) reasons.push("adds a skip, todo or retry");
  const assertion = /\b(assert|t\.(equal|strictEqual|deepStrictEqual|ok|throws|rejects|doesNotThrow|match))\b/;
  if (removed.filter((l) => assertion.test(l)).length > added.filter((l) => assertion.test(l)).length) reasons.push("removes more assertions than it adds");
  // A patch that only changes numbers (a longer sleep, a bigger timeout) makes the race rarer, it does not remove it.
  const shape = (lines) => lines.map((l) => l.slice(1).replace(/\d+(\.\d+)?/g, "#").trim()).sort().join("\n");
  if (added.length && added.length === removed.length && shape(added) === shape(removed)) reasons.push("only changes numbers: a longer wait narrows the race, it does not remove it");
  return { ok: reasons.length === 0, reasons, changedLines: changed };
}

export function investigateTools(dir, surveyDir) {
  const ledger = join(dir, "ledger.jsonl");
  const stepFile = (kind, file) => join(dir, "steps", `${kind}-${slugOf(file)}.json`);
  const memo = (kind, fn) => async ({ file }) => { const f = stepFile(kind, file); const done = load(f); if (done) return done; const r = await fn(file); save(f, r); return r; };
  mkdirSync(join(dir, "steps"), { recursive: true });
  return [
    tool({ name: "reproduce", description: "Rerun a flaky test file many times under load.", inputSchema: { file: "string" },
      execute: memo("reproduce", async (file) => {
        const r = await hammer(TARGET, file, LIMITS.reproRuns, LIMITS.load);
        appendLedger(ledger, "reproduced", { file, runs: r.runs, fails: r.fails, tests: r.tests });
        return { file, ...r, tail: undefined };
      }) }),
    tool({ name: "propose_fix", description: "Ask Tirion to fix the flakiness in an isolated git worktree.", inputSchema: { file: "string" },
      execute: memo("fix", async (file) => {
        const repro = load(stepFile("reproduce", file));
        if (!repro.fails) { appendLedger(ledger, "fix_skipped", { file, reason: "did not fail in the reproduction runs" }); return { file, skipped: true }; }
        const wt = makeWorktree(file);
        appendLedger(ledger, "fix_started", { file, worktree: wt, model: "tirion" });
        const t = await runTirion(wt, fixPrompt(file, repro), join(dir, "steps", `tirion-${slugOf(file)}.log`));
        appendLedger(ledger, "fix_finished", { file, exit: t.code });
        return { file, worktree: wt, exit: t.code, summary: t.tail };
      }) }),
    tool({ name: "verify", description: "Decide, in code, whether the proposed patch is acceptable.", inputSchema: { file: "string" },
      execute: memo("verify", async (file) => {
        const fix = load(stepFile("fix", file)); const repro = load(stepFile("reproduce", file));
        if (!fix || fix.skipped) return { file, decision: "no-patch", reasons: ["nothing was proposed"] };
        const git = (...a) => execFileSync("git", ["-C", fix.worktree, ...a], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
        const numstat = git("diff", "--numstat"), diff = git("diff");
        const judged = judgeDiff(file, numstat, diff);
        let after = null;
        if (judged.ok) { after = await hammer(fix.worktree, file, LIMITS.verifyRuns, LIMITS.load); if (after.fails) judged.reasons.push(`still failed ${after.fails} of ${after.runs} reruns`); }
        const ok = judged.ok && after && after.fails === 0;
        if (ok) { mkdirSync(join(dir, "patches"), { recursive: true }); writeFileSync(join(dir, "patches", `${slugOf(file)}.patch`), diff); }
        const result = { file, decision: ok ? "ready-for-human-review" : "rejected", reasons: judged.reasons, changedLines: judged.changedLines, before: { fails: repro.fails, runs: repro.runs }, after: after && { fails: after.fails, runs: after.runs } };
        appendLedger(ledger, "verdict", result);
        return result;
      }) })
  ];
}

export function investigateWorkflow(files) {
  const steps = [inputStep()];
  for (const f of files) {
    const s = slugOf(f).replace(/[^a-z0-9]/gi, "_");
    steps.push(toolStep(`reproduce_${s}`, "reproduce", { arguments: { file: f } }), toolStep(`fix_${s}`, "propose_fix", { arguments: { file: f } }), toolStep(`verify_${s}`, "verify", { arguments: { file: f } }));
  }
  steps.push(outputStep("final", { inputFrom: `nodes.verify_${slugOf(files[files.length - 1]).replace(/[^a-z0-9]/gi, "_")}.content` }));
  return defineWorkflow({ id: "night-shift-investigate", name: "Night shift: investigate", steps }).workflow;
}

export async function runInvestigation(dir, { resume }) {
  const meta = load(join(dir, "investigation.json"));
  const tools = new ToolRegistry();
  for (const t of investigateTools(dir, meta.surveyDir)) tools.register(t);
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry() });
  const cp = join(dir, "checkpoint.json");
  const runner = new AgentWorkflowRunner({ runtime, agents: [], maxSupersteps: 100, onEvent: (e) => { if (e.kind === "workflow.checkpointed") { writeFileSync(cp + ".tmp", JSON.stringify({ workflowRunId: e.workflowRunId, checkpoint: e.checkpoint })); renameSync(cp + ".tmp", cp); } } });
  const wf = investigateWorkflow(meta.files);
  const ledger = join(dir, "ledger.jsonl");
  if (resume && existsSync(cp)) {
    const { checkpoint } = JSON.parse(readFileSync(cp, "utf8"));
    appendLedger(ledger, "resumed", { fromSuperstep: checkpoint.superstep, nextNodes: checkpoint.nextNodeIds });
    await runner.resume(wf, { input: {} }, { checkpoint });
  } else { appendLedger(ledger, "started", { files: meta.files, limits: LIMITS }); await runner.run(wf, { input: {} }); }
  appendLedger(ledger, "finished", { files: meta.files.length });
}
