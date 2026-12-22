import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const targetDir = mkdtempSync(join(tmpdir(), "ns-target-run-"));
process.env.NS_TARGET = targetDir;
writeFileSync(join(targetDir, "package.json"), JSON.stringify({ type: "module" }));
const testDir = join(targetDir, "test");
mkdirSync(testDir, { recursive: true });
writeFileSync(join(testDir, "pass.js"), "import { test } from 'node:test'; test('pass', () => {});");

const { runShift } = await import("../src/shift.js?update=" + Date.now());

test("runShift a) and b)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ns-run-"));
  const stopAt = new Date(Date.now() + 3600000).toISOString();
  writeFileSync(join(dir, "shift.json"), JSON.stringify({ rounds: 2, stopAt, target: "fake" }));

  // a) runShift with resume: false
  await runShift(dir, { resume: false });

  const ledgerPath = join(dir, "ledger.jsonl");
  assert.equal(existsSync(ledgerPath), true);
  const ledgerLines = readFileSync(ledgerPath, "utf8").trim().split("\n").map(l => JSON.parse(l));
  const kinds = ledgerLines.map(l => l.kind);
  assert.equal(kinds.includes("started"), true);
  assert.equal(kinds.includes("round"), true);
  assert.equal(kinds.includes("finished"), true);
  assert.equal(existsSync(join(dir, "checkpoint.json")), true);

  const roundEntries = ledgerLines.filter(l => l.kind === "round");
  assert.equal(roundEntries.length, 2);

  // b) runShift with resume: true
  // Clean up ledger or keep it? The instructions say: await runShift(dir, { resume: true }); assert there is a "resumed" entry and still exactly 2 "round" entries (finished rounds are not redone).
  // Wait, if runShift appends to ledger, running again might add another finished entry if it runs further or finishes, let's see what happens.
  await runShift(dir, { resume: true });
  const ledgerLines2 = readFileSync(ledgerPath, "utf8").trim().split("\n").map(l => JSON.parse(l));
  const kinds2 = ledgerLines2.map(l => l.kind);
  assert.equal(kinds2.includes("resumed"), true);
  const roundEntries2 = ledgerLines2.filter(l => l.kind === "round");
  assert.equal(roundEntries2.length, 2);
});
