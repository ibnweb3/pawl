import assert from "node:assert/strict";
import { test } from "node:test";
import { writeReport } from "../src/report.js";
import { writeRatchetReport, isInvestigation, listInvestigations } from "../src/ratchet-report.js";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("writeReport generates markdown report from shift dir", () => {
  const tmp = mkdtempSync(join(tmpdir(), "report-"));
  writeFileSync(join(tmp, "shift.json"), JSON.stringify({ id: "test-shift", target: "undici" }));
  writeFileSync(join(tmp, "ledger.jsonl"), JSON.stringify({ kind: "resumed", ts: new Date().toISOString() }) + "\n");
  const roundsDir = join(tmp, "rounds");
  mkdirSync(roundsDir);
  writeFileSync(join(roundsDir, "round-0001.json"), JSON.stringify({
    round: 1,
    condition: "light",
    skipped: false,
    results: [
      { file: "a.js", ok: false, timedOut: false, failed: ["test a"] },
      { file: "b.js", ok: false, timedOut: true, failed: [] }
    ]
  }));

  const md = writeReport(tmp);
  assert.ok(md.includes("Morning report: test-shift"));
  assert.ok(md.includes("Flaky files"));
  assert.ok(md.includes("Always failing"));
});

test("writeRatchetReport generates markdown ratchet report and investigation helpers work", () => {
  const tmp = mkdtempSync(join(tmpdir(), "ratchet-"));
  assert.equal(isInvestigation(tmp), false);
  const runsDir = mkdtempSync(join(tmpdir(), "runs-"));
  assert.deepEqual(listInvestigations(runsDir), []);

  writeFileSync(join(tmp, "investigation.json"), JSON.stringify({ jobs: [{ kind: "flaky", file: "a.js" }, { kind: "speed", file: "b.js" }, { kind: "types", file: "c.d.ts" }] }));
  writeFileSync(join(tmp, "ledger.jsonl"), [
    JSON.stringify({ kind: "resumed" }),
    JSON.stringify({ kind: "verdict", data: { kind: "flaky", file: "a.js", decision: "ready-for-human-review", before: { fails: 5, runs: 20 }, after: { after: { fails: 0, runs: 50 } }, changedLines: 5 } }),
    JSON.stringify({ kind: "verdict", data: { kind: "speed", file: "b.js", decision: "rejected", reasons: ["too slow"], before: { medianMs: 1000 }, after: { after: { medianMs: 900 }, speedup: 0.1 } } }),
    JSON.stringify({ kind: "verdict", data: { kind: "types", file: "c.d.ts", decision: "ready-for-human-review", before: { anyCount: 3 }, after: { anyAfter: 0, typeTests: "pass" }, changedLines: 2 } })
  ].join("\n") + "\n");

  assert.equal(isInvestigation(tmp), true);
  const md = writeRatchetReport(tmp);
  assert.ok(md.includes("Ratchet report"));
  assert.ok(md.includes("Flaky ratchet"));
  assert.ok(md.includes("Speed ratchet"));
  assert.ok(md.includes("Type ratchet"));
});
