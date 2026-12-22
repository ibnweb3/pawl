// The overnight shift as an Omega workflow: one superstep per survey round, checkpointed to disk
// before the next one starts. Kill the process at any point and `resume` continues from the last
// finished round; a round that was in flight is run again, never counted twice.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry, defineWorkflow, inputStep, outputStep, tool, toolStep } from "@future-agi/omega-core";
import { CONDITIONS, SKIP, TARGET, TEST_GLOB_DIR } from "./config.js";
import { crewTool } from "./crew.js";
import { appendLedger } from "./ledger.js";
import { flakeStats, loadRounds } from "./analyze.js";
import { runPool, runTestFile } from "./testrun.js";

const roundFile = (dir, n) => join(dir, "rounds", `round-${String(n).padStart(4, "0")}.json`);

export function listTestFiles() {
  return readdirSync(join(TARGET, TEST_GLOB_DIR)).filter((f) => f.endsWith(".js")).sort();
}

export function surveyTool(dir, meta) {
  const ledger = join(dir, "ledger.jsonl");
  return tool({
    name: "survey_round",
    description: "Run every test file of the target once and record which ones failed.",
    inputSchema: { round: "number" },
    execute: async ({ round }) => {
      if (Date.now() > Date.parse(meta.stopAt)) return { round, skipped: true, reason: "shift deadline passed" };
      if (existsSync(roundFile(dir, round))) return JSON.parse(readFileSync(roundFile(dir, round), "utf8")).summary; // finished before a crash
      const condition = round % 2 === 0 ? "light" : "heavy";
      const files = listTestFiles().filter((f) => !SKIP[f]);
      const started = Date.now();
      const results = await runPool(files, CONDITIONS[condition], (f) => runTestFile(TARGET, join(TEST_GLOB_DIR, f)));
      const failing = results.filter((r) => !r.ok);
      const prior = flakeStats(loadRounds(dir)).flaky.map((f) => f.file);
      const summary = { round, condition, files: results.length, failed: failing.map((r) => r.file), seconds: Math.round((Date.now() - started) / 1000) };
      mkdirSync(join(dir, "rounds"), { recursive: true });
      const tmp = roundFile(dir, round) + ".tmp";
      writeFileSync(tmp, JSON.stringify({ round, condition, results, summary }));
      renameSync(tmp, roundFile(dir, round));
      const now = flakeStats(loadRounds(dir)).flaky.map((f) => f.file);
      appendLedger(ledger, "round", { ...summary, newlyFlaky: now.filter((f) => !prior.includes(f)) });
      return summary;
    }
  });
}

export function surveyWorkflow(rounds, crewEvery = 0) {
  const steps = [inputStep()];
  for (let n = 1; n <= rounds; n++) {
    steps.push(toolStep(`round_${n}`, "survey_round", { arguments: { round: n } }));
    if (crewEvery && n % crewEvery === 0 && n < rounds) steps.push(toolStep(`crew_${n}`, "crew_check", { arguments: { round: n } }));
  }
  steps.push(outputStep("final", { inputFrom: `nodes.round_${rounds}.content` }));
  return defineWorkflow({ id: "night-shift-survey", name: "Night shift: survey", steps }).workflow;
}

const checkpointFile = (dir) => join(dir, "checkpoint.json");
function checkpointSaver(dir) {
  return (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    writeFileSync(`${checkpointFile(dir)}.tmp`, JSON.stringify({ workflowRunId: event.workflowRunId, checkpoint: event.checkpoint }));
    renameSync(`${checkpointFile(dir)}.tmp`, checkpointFile(dir));
  };
}

function makeRunner(dir, meta) {
  const tools = new ToolRegistry();
  tools.register(surveyTool(dir, meta));
  tools.register(crewTool(dir, meta));
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry() });
  // Omega stops a run after 64 supersteps by default; here each round and each crew check is one.
  return new AgentWorkflowRunner({ runtime, agents: [], onEvent: checkpointSaver(dir), maxSupersteps: meta.rounds * 2 + 10 });
}

export async function runShift(dir, { resume }) {
  const meta = JSON.parse(readFileSync(join(dir, "shift.json"), "utf8"));
  const ledger = join(dir, "ledger.jsonl");
  const runner = makeRunner(dir, meta);
  const workflow = surveyWorkflow(meta.rounds, meta.crewEvery);
  if (resume && existsSync(checkpointFile(dir))) {
    const { checkpoint } = JSON.parse(readFileSync(checkpointFile(dir), "utf8"));
    appendLedger(ledger, "resumed", { fromSuperstep: checkpoint.superstep, nextNodes: checkpoint.nextNodeIds, pid: process.pid });
    await runner.resume(workflow, { input: {} }, { checkpoint });
  } else {
    appendLedger(ledger, "started", { pid: process.pid, rounds: meta.rounds, stopAt: meta.stopAt, target: meta.target, skipped: SKIP });
    await runner.run(workflow, { input: {} });
  }
  const done = loadRounds(dir).length;
  const over = Date.now() > Date.parse(meta.stopAt) || done >= meta.rounds;
  appendLedger(ledger, over ? "finished" : "stopped_early", { rounds: done, plannedRounds: meta.rounds, stopAt: meta.stopAt });
}
