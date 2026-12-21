import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const targetDir = mkdtempSync(join(tmpdir(), "ns-target-"));
process.env.NS_TARGET = targetDir;
writeFileSync(join(targetDir, "package.json"), JSON.stringify({ type: "module" }));
const testDir = join(targetDir, "test");
mkdirSync(testDir, { recursive: true });

writeFileSync(join(testDir, "pass.js"), "import { test } from 'node:test'; test('pass', () => {});");
writeFileSync(join(testDir, "fail.js"), "import { test } from 'node:test'; test('fail', () => { throw new Error('fail'); });");

const { listTestFiles, surveyTool } = await import("../src/shift.js?update=" + Date.now());

test("1. listTestFiles returns the fake files sorted", () => {
  const files = listTestFiles();
  assert.deepEqual(files, ["fail.js", "pass.js"]);
});

test("2. surveyTool execute runs round, writes json and ledger, returns failing file summary", async () => {
  const workDir = mkdtempSync(join(tmpdir(), "ns-work-"));
  const meta = { stopAt: new Date(Date.now() + 60000).toISOString() };
  const toolObj = surveyTool(workDir, meta);
  const summary = await toolObj.execute({ round: 1 });

  assert.equal(summary.round, 1);
  assert.deepEqual(summary.failed, ["fail.js"]);

  const roundJsonPath = join(workDir, "rounds", "round-0001.json");
  assert.equal(existsSync(roundJsonPath), true);
  const roundData = JSON.parse(readFileSync(roundJsonPath, "utf8"));
  assert.equal(roundData.summary.round, 1);

  const ledgerPath = join(workDir, "ledger.jsonl");
  assert.equal(existsSync(ledgerPath), true);
  const ledgerContent = readFileSync(ledgerPath, "utf8");
  assert.match(ledgerContent, /"kind":"round"/);
});

test("3. surveyTool execute is idempotent", async () => {
  const workDir = mkdtempSync(join(tmpdir(), "ns-work-"));
  const meta = { stopAt: new Date(Date.now() + 60000).toISOString() };
  const toolObj = surveyTool(workDir, meta);
  
  const summary1 = await toolObj.execute({ round: 1 });
  const ledgerBefore = readFileSync(join(workDir, "ledger.jsonl"), "utf8");
  
  const summary2 = await toolObj.execute({ round: 1 });
  const ledgerAfter = readFileSync(join(workDir, "ledger.jsonl"), "utf8");

  assert.deepEqual(summary1, summary2);
  assert.equal(ledgerBefore, ledgerAfter);
});

test("4. surveyTool execute skips when stopAt is in the past", async () => {
  const workDir = mkdtempSync(join(tmpdir(), "ns-work-"));
  const meta = { stopAt: new Date(Date.now() - 60000).toISOString() };
  const toolObj = surveyTool(workDir, meta);
  const result = await toolObj.execute({ round: 1 });

  assert.deepEqual(result, { round: 1, skipped: true, reason: "shift deadline passed" });
});
