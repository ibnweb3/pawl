import test from "node:test";
import assert from "node:assert";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

test("investigation helpers and workflow runner", async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "pawl-investigate-"));
  process.env.NS_TARGET = tmp;

  // Dynamically import investigate.js after setting process.env.NS_TARGET
  const { fixPrompt, investigateWorkflow, runInvestigation } = await import("../src/investigate.js");

  await t.test("a) fixPrompt for the three kinds", () => {
    const flakyJob = { kind: "flaky", file: "foo.test.js" };
    const flakyMeta = { fails: 3, runs: 40, tests: { testName: 3 }, sampleTail: "error output sample" };
    const flakyPrompt = fixPrompt(flakyJob, flakyMeta);
    assert.strictEqual(typeof flakyPrompt, "string");
    assert.ok(flakyPrompt.includes("test/foo.test.js"), "flaky prompt names test file");

    const speedJob = { kind: "speed", file: "bar.test.js" };
    const speedMeta = { medianMs: 2000 };
    const speedPrompt = fixPrompt(speedJob, speedMeta);
    assert.strictEqual(typeof speedPrompt, "string");
    assert.ok(speedPrompt.includes("test/bar.test.js"), "speed prompt names test file");

    const typesJob = { kind: "types", file: "baz.d.ts" };
    const typesMeta = { anyCount: 2 };
    const typesPrompt = fixPrompt(typesJob, typesMeta);
    assert.strictEqual(typeof typesPrompt, "string");
    assert.ok(typesPrompt.includes("types/baz.d.ts"), "types prompt names declaration file");
  });

  await t.test("b) investigateWorkflow with two jobs returns a workflow", () => {
    const jobs = [
      { kind: "flaky", file: "a.js" },
      { kind: "speed", file: "b.js" }
    ];
    const wf = investigateWorkflow(jobs);
    assert.ok(wf, "investigateWorkflow returns a truthy workflow object");
  });

  await t.test("c) runInvestigation with resume: false and resume: true", async () => {
    const invDir = mkdtempSync(join(tmpdir(), "pawl-inv-run-"));
    mkdirSync(join(invDir, "steps"), { recursive: true });

    const job = { kind: "flaky", file: "a.js" };
    writeFileSync(join(invDir, "investigation.json"), JSON.stringify({ jobs: [job] }));

    // Pre-write stored step results so tools return them without doing work
    const jobIdStr = "flaky-a";
    writeFileSync(join(invDir, "steps", `measure-${jobIdStr}.json`), JSON.stringify({ kind: "flaky", file: "a.js", runs: 40, fails: 0 }));
    writeFileSync(join(invDir, "steps", `fix-${jobIdStr}.json`), JSON.stringify({ kind: "flaky", file: "a.js", skipped: true }));
    writeFileSync(join(invDir, "steps", `verify-${jobIdStr}.json`), JSON.stringify({ kind: "flaky", file: "a.js", decision: "no-patch", reasons: ["nothing was proposed"] }));

    await runInvestigation(invDir, { resume: false });

    const ledgerPath = join(invDir, "ledger.jsonl");
    assert.ok(existsSync(ledgerPath), "ledger.jsonl exists");
    const ledgerContent = readFileSync(ledgerPath, "utf8");
    assert.ok(ledgerContent.includes("started"), "ledger has started entry");
    assert.ok(ledgerContent.includes("finished"), "ledger has finished entry");

    // Test resume: true
    await runInvestigation(invDir, { resume: true });
    const resumedLedgerContent = readFileSync(ledgerPath, "utf8");
    assert.ok(resumedLedgerContent.includes("resumed"), "ledger has resumed entry");
  });
});
