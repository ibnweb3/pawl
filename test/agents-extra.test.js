import assert from "node:assert/strict";
import { test } from "node:test";
import { askAgent, triage, review, scribe } from "../src/agents.js";
import { writeRatchetReport } from "../src/ratchet-report.js";
import { appendLedger } from "../src/ledger.js";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("askAgent returns empty string when GROQ_API_KEY is missing", async () => {
  const oldKey = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  try {
    const res = await askAgent("Test", "instructions", "input");
    assert.equal(res, "");
  } finally {
    if (oldKey !== undefined) process.env.GROQ_API_KEY = oldKey;
  }
});

test("askAgent returns empty string when fetch throws", async () => {
  const oldKey = process.env.GROQ_API_KEY;
  const oldFetch = globalThis.fetch;
  process.env.GROQ_API_KEY = "fake";
  globalThis.fetch = async () => {
    throw new Error("network error");
  };
  try {
    const res = await askAgent("Test", "instructions", "input");
    assert.equal(res, "");
  } finally {
    globalThis.fetch = oldFetch;
    if (oldKey !== undefined) process.env.GROQ_API_KEY = oldKey;
    else delete process.env.GROQ_API_KEY;
  }
});

test("triage, review, and scribe with injected ask fakes returning JSON in json fences, bare array, and garbage", async () => {
  const candidates = [{ id: "c1" }, { id: "c2" }];
  
  // 1. JSON inside ```json fences for triage
  const t1 = await triage(candidates, {
    ask: async () => "Here is your json:\n```json\n{\"order\": [\"c2\", \"c1\"], \"reason\": \"fenced triage\"}\n```"
  });
  assert.equal(t1.source, "model");
  assert.deepEqual(t1.order, ["c2", "c1"]);
  assert.equal(t1.reason, "fenced triage");

  // 2. Bare array for triage (invalid structure since it expects object with order)
  const t2 = await triage(candidates, {
    ask: async () => "[\"c1\", \"c2\"]"
  });
  assert.equal(t2.source, "code");

  // 3. Garbage for review
  const r1 = await review({ file: "a.js" }, "diff text", {
    ask: async () => "This is not json at all."
  });
  assert.equal(r1.risk, "unknown");
  assert.deepEqual(r1.concerns, []);

  // 4. Faithful scribe vs invented numbers
  const verdicts = [
    { kind: "flaky", file: "a.js", verdict: "ready-for-human-review", before: { fails: 5, runs: 20 }, after: { fails: 0, runs: 50 }, sonar: { ok: true, pr: 1 } },
    { kind: "speed", file: "b.js", verdict: "rejected", reasons: ["too slow"], sonar: { ok: false, pr: 2 } }
  ];

  const scribeFaithful = await scribe(verdicts, {
    ask: async () => "We investigated 2 files, verdict count is 2, before runs 20."
  });
  assert.equal(scribeFaithful, "We investigated 2 files, verdict count is 2, before runs 20.");

  const scribeInvented = await scribe(verdicts, {
    ask: async () => "We checked 99 files successfully."
  });
  assert.equal(scribeInvented, "");
});

test("writeRatchetReport covers investigation.json, ledger.jsonl with appendLedger, summary.txt and verdicts", () => {
  const tmp = mkdtempSync(join(tmpdir(), "ratchet-extra-"));
  
  writeFileSync(join(tmp, "investigation.json"), JSON.stringify({
    jobs: [
      { kind: "flaky", file: "a.js" },
      { kind: "speed", file: "b.js" },
      { kind: "types", file: "c.d.ts" },
      { kind: "flaky", file: "d.js" }
    ]
  }));
  
  writeFileSync(join(tmp, "summary.txt"), "This is a summary of the investigation shift.");

  const ledgerPath = join(tmp, "ledger.jsonl");
  appendLedger(ledgerPath, "resumed", { ts: new Date().toISOString() });
  appendLedger(ledgerPath, "verdict", {
    kind: "flaky",
    file: "a.js",
    decision: "ready-for-human-review",
    before: { fails: 5, runs: 20 },
    after: { after: { fails: 0, runs: 50 }, review: { risk: "low", concerns: ["none"] }, sonar: { ok: true, pr: 1 } },
    changedLines: 5
  });
  appendLedger(ledgerPath, "verdict", {
    kind: "speed",
    file: "b.js",
    decision: "rejected",
    reasons: ["too slow"],
    before: { medianMs: 1000 },
    after: { after: { medianMs: 900 }, speedup: 0.1 },
    sonar: { ok: false, pr: 2 }
  });

  const md = writeRatchetReport(tmp);
  assert.ok(md.includes("Ratchet report"));
  assert.ok(md.includes("summary of the investigation"));
  assert.ok(md.includes("READY FOR REVIEW"));
  assert.ok(md.includes("rejected"));
});
