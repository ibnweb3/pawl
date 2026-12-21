import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadRounds, flakeStats } from "../src/analyze.js";

test("loadRounds returns empty array if rounds dir does not exist", () => {
  const tmp = mkdtempSync(join(tmpdir(), "shift-test-"));
  assert.deepEqual(loadRounds(tmp), []);
});

test("loadRounds parses and sorts valid rounds json", () => {
  const tmp = mkdtempSync(join(tmpdir(), "shift-test-"));
  const roundsDir = join(tmp, "rounds");
  mkdirSync(roundsDir);
  writeFileSync(join(roundsDir, "round-0002.json"), JSON.stringify({ round: 2, condition: "light", results: [] }));
  writeFileSync(join(roundsDir, "round-0001.json"), JSON.stringify({ round: 1, condition: "heavy", results: [] }));
  writeFileSync(join(roundsDir, "not-json.txt"), "ignored");

  const rounds = loadRounds(tmp);
  assert.equal(rounds.length, 2);
  assert.equal(rounds[0].round, 1);
  assert.equal(rounds[1].round, 2);
});

test("flakeStats computes runs, fails, rates, and verdicts correctly", () => {
  const rounds = [
    {
      round: 1,
      condition: "light",
      results: [
        { file: "stable.js", ok: true },
        { file: "flaky.js", ok: false, timedOut: false, failed: ["test 1"] },
        { file: "red.js", ok: false, timedOut: true, failed: ["test 2"] }
      ]
    },
    {
      round: 2,
      condition: "heavy",
      skipped: true,
      results: [
        { file: "stable.js", ok: true },
        { file: "flaky.js", ok: true },
        { file: "red.js", ok: false, timedOut: false, failed: ["test 2"] }
      ]
    }
  ];

  const stats = flakeStats(rounds);
  assert.equal(stats.rounds, 1); // skipped rounds are filtered out
  assert.equal(stats.files.length, 3);

  const stable = stats.files.find((f) => f.file === "stable.js");
  assert.equal(stable.verdict, "stable");
  assert.equal(stable.rate, 0);

  const flaky = stats.files.find((f) => f.file === "flaky.js");
  assert.equal(flaky.verdict, "flaky");
  assert.equal(flaky.fails, 1);
  assert.equal(flaky.runs, 2);
  assert.equal(flaky.rate, 0.5);
  assert.equal(flaky.tests[0].name, "test 1");
  assert.equal(flaky.tests[0].fails, 1);

  const red = stats.files.find((f) => f.file === "red.js");
  assert.equal(red.verdict, "always-red");
  assert.equal(red.fails, 2);
  assert.equal(red.runs, 2);
  assert.equal(red.rate, 1);
  assert.equal(red.timeouts, 1);

  assert.equal(stats.flaky.length, 1);
  assert.equal(stats.red.length, 1);
});
