// Every few survey rounds the agents look at what has been found so far: one orders the flaky files for
// fixing, one writes a short status note. Both only advise. Their answers are checked in code (see
// agents.js) and the ledger records whether each one came from the model or was thrown away.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tool } from "@future-agi/omega-core";
import { askAgent, scribe, triage } from "./agents.js";
import { flakeStats, loadRounds } from "./analyze.js";
import { appendLedger } from "./ledger.js";

const checkFile = (dir, round) => join(dir, "crew", `check-${String(round).padStart(4, "0")}.json`);

// An agent call that never returns must not stop the night.
function withTimeout(ask, ms) {
  return (...args) => new Promise((resolve) => {
    const timer = setTimeout(() => resolve(""), ms);
    ask(...args).then(resolve, () => resolve("")).finally(() => clearTimeout(timer));
  });
}

export async function crewCheck(dir, round, { ask = askAgent, timeoutMs = 90_000 } = {}) {
  if (existsSync(checkFile(dir, round))) return JSON.parse(readFileSync(checkFile(dir, round), "utf8")); // done before a crash
  const flaky = flakeStats(loadRounds(dir)).flaky;
  if (!flaky.length) return { round, skipped: true, reason: "nothing flaky yet" };
  const bounded = withTimeout(ask, timeoutMs);
  const order = await triage(flaky.map((f) => ({ id: f.file, kind: "flaky", file: f.file, evidence: `failed ${f.fails} of ${f.runs} runs` })), { ask: bounded });
  const note = await scribe(flaky.map((f) => ({ file: f.file, failures: f.fails, runs: f.runs, afterRound: round })), { ask: bounded });
  const result = { round, triage: { order: order.order, reason: order.reason, source: order.source }, note, noteKept: note !== "" };
  mkdirSync(join(dir, "crew"), { recursive: true });
  const tmp = `${checkFile(dir, round)}.tmp`;
  writeFileSync(tmp, JSON.stringify(result, null, 2));
  renameSync(tmp, checkFile(dir, round));
  appendLedger(join(dir, "ledger.jsonl"), "crew", result);
  return result;
}

export function crewTool(dir, meta, deps) {
  return tool({
    name: "crew_check",
    description: "Ask the agents to order the flaky files found so far and to write a status note.",
    inputSchema: { round: "number" },
    execute: async ({ round }) => {
      if (Date.now() > Date.parse(meta.stopAt)) return { round, skipped: true, reason: "shift deadline passed" };
      return crewCheck(dir, round, deps);
    }
  });
}
