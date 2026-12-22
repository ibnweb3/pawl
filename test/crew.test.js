import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { crewCheck } from "../src/crew.js";

// Two rounds in which b.js fails once, so it counts as flaky.
function shiftDir() {
  const dir = mkdtempSync(join(tmpdir(), "ns-crew-"));
  mkdirSync(join(dir, "rounds"));
  [[1, false], [2, true]].forEach(([round, ok]) => writeFileSync(join(dir, "rounds", `round-000${round}.json`),
    JSON.stringify({ round, condition: "heavy", results: [{ file: "b.js", ok, failed: [], ms: 1, passed: 1 }] })));
  return dir;
}

const ledgerOf = (dir) => readFileSync(join(dir, "ledger.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("a crew check records the model's answers once", async () => {
  const dir = shiftDir();
  let calls = 0;
  const ask = async (name) => { calls++; return name === "Triage" ? '{"order":["b.js"],"reason":"only one"}' : "b.js is flaky."; };
  const first = await crewCheck(dir, 2, { ask });
  assert.equal(first.triage.source, "model");
  assert.equal(first.noteKept, true);
  await crewCheck(dir, 2, { ask });
  assert.equal(calls, 2);
  assert.equal(ledgerOf(dir).filter((e) => e.kind === "crew").length, 1);
});

test("an agent that never answers does not stop the shift", async () => {
  const dir = shiftDir();
  const result = await crewCheck(dir, 2, { ask: () => new Promise(() => {}), timeoutMs: 20 });
  assert.equal(result.triage.source, "code");
  assert.equal(result.noteKept, false);
});
