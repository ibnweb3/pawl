import test from "node:test";
import assert from "node:assert";
import { triage, review, scribe } from "../src/agents.js";

test("triage: valid model response", async () => {
  const candidates = [
    { id: "c1", kind: "bug", file: "a.js", evidence: "foo" },
    { id: "c2", kind: "feature", file: "b.js", evidence: "bar" }
  ];
  const fakeAsk = async () => JSON.stringify({ order: ["c2", "c1"], reason: "prioritized c2" });
  const res = await triage(candidates, { ask: fakeAsk });
  assert.deepStrictEqual(res, {
    order: ["c2", "c1"],
    reason: "prioritized c2",
    source: "model"
  });
});

test("triage: invalid answer falls back to code order", async () => {
  const candidates = [
    { id: "c1", kind: "bug", file: "a.js", evidence: "foo" },
    { id: "c2", kind: "feature", file: "b.js", evidence: "bar" }
  ];
  // missing c2, has c3
  const fakeAsk = async () => JSON.stringify({ order: ["c1", "c3"], reason: "bad" });
  const res = await triage(candidates, { ask: fakeAsk });
  assert.strictEqual(res.source, "code");
  assert.deepStrictEqual(res.order, ["c1", "c2"]);
});

test("triage: unparsable JSON falls back to code order", async () => {
  const candidates = [{ id: "c1", kind: "bug", file: "a.js", evidence: "foo" }];
  const fakeAsk = async () => "not json";
  const res = await triage(candidates, { ask: fakeAsk });
  assert.strictEqual(res.source, "code");
  assert.deepStrictEqual(res.order, ["c1"]);
});

test("review: valid model response", async () => {
  const job = { id: "j1" };
  const diff = "diff content";
  const fakeAsk = async () => '```json\n{"risk":"medium","concerns":["concern 1"]}\n```';
  const res = await review(job, diff, { ask: fakeAsk });
  assert.deepStrictEqual(res, {
    risk: "medium",
    concerns: ["concern 1"],
    source: "model"
  });
});

test("review: invalid risk or unparsable falls back", async () => {
  const job = { id: "j1" };
  const diff = "diff";
  const fakeAsk = async () => JSON.stringify({ risk: "extreme", concerns: [] });
  const res = await review(job, diff, { ask: fakeAsk });
  assert.deepStrictEqual(res, {
    risk: "unknown",
    concerns: [],
    source: "code"
  });
});

test("scribe: accepts faithful summary", async () => {
  const verdicts = [{ id: 1, score: 95 }];
  const fakeAsk = async () => "Verdict 1 scored 95 out of 1 items reviewed.";
  const res = await scribe(verdicts, { ask: fakeAsk });
  assert.strictEqual(res, "Verdict 1 scored 95 out of 1 items reviewed.");
});

test("scribe: rejects invented number", async () => {
  const verdicts = [{ id: 1, score: 95 }];
  // 42 is invented (not in verdicts or verdicts.length which is 1)
  const fakeAsk = async () => "Reviewed 42 items with great success.";
  const res = await scribe(verdicts, { ask: fakeAsk });
  assert.strictEqual(res, "");
});

test("scribe: rejects rejected verdict whose file name is missing from model text", async () => {
  const verdicts = [
    { kind: "flaky", file: "secret.js", decision: "rejected", reasons: ["bad"] }
  ];
  const fakeAsk = async () => "Summary without mentioning file name.";
  const res = await scribe(verdicts, { ask: fakeAsk });
  assert.strictEqual(res, "");
});

test("scribe: rejects invented word number and accepts valid word number", async () => {
  const verdicts = [{ id: 1, score: 95 }];
  const fakeAskBad = async () => "Evaluated twelve files in this batch.";
  const resBad = await scribe(verdicts, { ask: fakeAskBad });
  assert.strictEqual(resBad, "");

  const verdictsWith12 = [{ id: 1, count: 12 }];
  const fakeAskGood = async () => "Evaluated twelve files in this batch.";
  const resGood = await scribe(verdictsWith12, { ask: fakeAskGood });
  assert.strictEqual(resGood, "Evaluated twelve files in this batch.");
});

test("scribe: accepts rejected verdict whose file name is present in model text", async () => {
  const verdicts = [
    { kind: "flaky", file: "secret.js", decision: "rejected", reasons: ["bad"] }
  ];
  const fakeAsk = async () => "Summary mentioning secret.js correctly, the only one.";
  const res = await scribe(verdicts, { ask: fakeAsk });
  assert.strictEqual(res, "Summary mentioning secret.js correctly, the only one.");
});
