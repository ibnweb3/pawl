import assert from "node:assert/strict";
import { test } from "node:test";
import { pickJobs, fixPrompt, LIMITS } from "../src/investigate.js";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("pickJobs selects flaky, speed and types jobs correctly", () => {
  const tmp = mkdtempSync(join(tmpdir(), "investigate-"));
  const roundsDir = join(tmp, "rounds");
  mkdirSync(roundsDir);
  writeFileSync(join(roundsDir, "round-0001.json"), JSON.stringify({
    round: 1,
    condition: "light",
    results: [
      { file: "flaky-file.js", ok: false, timedOut: false, failed: ["t1"] },
      { file: "speed-file.js", ok: true }
    ]
  }));
  // create enough runs for flaky-file to have runs >= 20
  for (let i = 2; i <= 21; i++) {
    writeFileSync(join(roundsDir, `round-${String(i).padStart(4, "0")}.json`), JSON.stringify({
      round: i,
      condition: i % 2 === 0 ? "light" : "heavy",
      results: [
        { file: "flaky-file.js", ok: i % 2 === 0 ? false : true, timedOut: false, failed: ["t1"] },
        { file: "speed-file.js", ok: true }
      ]
    }));
  }

  const jobs = pickJobs(tmp, { flaky: 1, speed: 1, types: 0 });
  assert.ok(jobs.some((j) => j.kind === "flaky" && j.file === "flaky-file.js"));
  assert.ok(jobs.some((j) => j.kind === "speed" && j.file === "speed-file.js"));
});

test("fixPrompt generates appropriate prompt for flaky, speed, and types", () => {
  const flakyPrompt = fixPrompt({ kind: "flaky", file: "foo.js" }, { fails: 5, runs: 20, tests: { "test 1": 3 }, sampleTail: "failure tail" });
  assert.match(flakyPrompt, /flaky/);

  const speedPrompt = fixPrompt({ kind: "speed", file: "bar.js" }, { medianMs: 2500 });
  assert.match(speedPrompt, /slow/);

  const flakyHangPrompt = fixPrompt({ kind: "flaky", file: "foo.js" }, { fails: 5, runs: 20, tests: {}, sampleTail: "" });
  assert.match(flakyHangPrompt, /No failing test was reported: the run hung until it was killed/);
  assert.doesNotMatch(flakyHangPrompt, /Failing test\(s\):/);
  assert.doesNotMatch(flakyHangPrompt, /Last failure output:/);

  const flakyNormalPrompt = fixPrompt({ kind: "flaky", file: "foo.js" }, { fails: 5, runs: 20, tests: { "test 1": 3 }, sampleTail: "failure tail" });
  assert.match(flakyNormalPrompt, /Failing test\(s\):/);
  assert.match(flakyNormalPrompt, /Last failure output:/);

  const typesPrompt = fixPrompt({ kind: "types", file: "baz.d.ts" }, { anyCount: 4 });
  assert.match(typesPrompt, /any/);
});

test("LIMITS object is defined properly", () => {
  assert.ok(LIMITS.reproRuns > 0);
  assert.ok(LIMITS.verifyRuns > 0);
});
