import { buildDashboard } from "../src/dashboard.js";
import { appendLedger } from "../src/ledger.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("buildDashboard builds complete static html document and escapes notes including script tags", () => {
  const tmp = mkdtempSync(join(tmpdir(), "dashboard-runs-"));
  
  // Create survey dir
  const shiftDir = join(tmp, "shift-2026-12-21T00-00-00-000Z");
  mkdirSync(join(shiftDir, "rounds"), { recursive: true });
  appendLedger(join(shiftDir, "ledger.jsonl"), "started", { target: "undici" });
  appendLedger(join(shiftDir, "ledger.jsonl"), "finished", {});
  
  // Create round with flaky file
  writeFileSync(join(shiftDir, "rounds", "round-0001.json"), JSON.stringify({
    round: 1,
    condition: "heavy",
    skipped: false,
    results: [
      { file: "flaky-test.js", ok: false, timedOut: false, failed: ["some test failure"] }
    ]
  }));

  // Create ratchet run dir
  const invDir = join(tmp, "investigate-2026-12-22T00-00-00-000Z");
  mkdirSync(join(invDir, "patches"), { recursive: true });
  writeFileSync(join(invDir, "investigation.json"), JSON.stringify({
    jobs: [
      { kind: "flaky", file: "skipped-test.js" }
    ]
  }));
  appendLedger(join(invDir, "ledger.jsonl"), "started", { jobs: ["flaky-flaky-test", "flaky-rejected-test", "flaky-skipped-test"] });
  appendLedger(join(invDir, "ledger.jsonl"), "resumed", { fromSuperstep: 1 });
  appendLedger(join(invDir, "ledger.jsonl"), "fix_skipped", { job: "flaky-skipped-test", reason: "did not fail" });

  // Approved verdict with patch
  appendLedger(join(invDir, "ledger.jsonl"), "verdict", {
    kind: "flaky",
    file: "flaky-test.js",
    decision: "ready-for-human-review",
    before: { fails: 5, runs: 20 },
    after: { after: { fails: 0, runs: 50 } }
  });
  writeFileSync(join(invDir, "patches", "flaky-flaky-test.patch"), "diff --git a/test/flaky-test.js b/test/flaky-test.js\n+console.log('fix');\n");

  // Rejected verdict (with hold in review notes to test "Check first")
  appendLedger(join(invDir, "ledger.jsonl"), "verdict", {
    kind: "flaky",
    file: "rejected-test.js",
    decision: "ready-for-human-review",
    before: { fails: 5, runs: 20 },
    after: { after: { fails: 0, runs: 50 } }
  });
  writeFileSync(join(invDir, "patches", "flaky-rejected-test.patch"), "diff --git a/test/rejected-test.js b/test/rejected-test.js\n+console.log('fix2');\n");

  // review-notes.json with script tag and hold
  const reviewNotesPath = join(tmp, "review-notes.json");
  writeFileSync(reviewNotesPath, JSON.stringify({
    jobs: {
      "flaky:flaky-test.js": { "note": "<script>alert('xss')</script> Check this patch carefully." },
      "flaky:rejected-test.js": { "hold": true, "note": "Hold note" }
    },
    limits: [
      "Test limit one."
    ]
  }));

  const css = "body { color: #333; }";
  const html = buildDashboard(tmp, css);

  assert.ok(html.includes("<!doctype html>"));
  assert.ok(html.includes("lang=\"en\""));
  assert.ok(html.includes("<title>Pawl report</title>"));
  assert.ok(html.includes("<style>\nbody { color: #333; }\n</style>"));
  assert.ok(html.includes("<main>"));
  assert.ok(html.includes("https://github.com/ibnweb3/pawl"));

  // Check statuses appear
  assert.ok(html.includes("Ready"));
  assert.ok(html.includes("Check first"));
  assert.ok(html.includes("Not reproduced"));

  // Assert note is escaped and no raw <script> tag from note exists
  assert.ok(!html.includes("<script>alert('xss')</script>"));
  assert.ok(html.includes("&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;"));
  assert.ok(html.includes("class=\"diff-add\""));
  assert.ok(html.includes("class=\"diff-meta\""));

  // Empty runsDir omits Pulling the plug and renders empty states cleanly
  const emptyTmp = mkdtempSync(join(tmpdir(), "dashboard-empty-"));
  const emptyHtml = buildDashboard(emptyTmp, css);
  assert.ok(!emptyHtml.includes("Pulling the plug"));
  assert.ok(emptyHtml.includes("No ratchet runs recorded yet."));
  assert.ok(emptyHtml.includes("No flaky files observed in this survey."));
  assert.ok(emptyHtml.includes("No runs recorded yet."));

  // Add a second shift folder with a later name whose ledger has "started", "resumed" and "finished"
  const shiftDir2 = join(tmp, "shift-2026-12-21T01-00-00-000Z");
  mkdirSync(join(shiftDir2, "rounds"), { recursive: true });
  appendLedger(join(shiftDir2, "ledger.jsonl"), "started", { target: "undici" });
  appendLedger(join(shiftDir2, "ledger.jsonl"), "resumed", { fromSuperstep: 1 });
  appendLedger(join(shiftDir2, "ledger.jsonl"), "finished", {});
  writeFileSync(join(shiftDir2, "rounds", "round-0001.json"), JSON.stringify({
    round: 1,
    condition: "heavy",
    skipped: false,
    results: [
      { file: "resumed-only.js", ok: false, timedOut: false, failed: ["round 1 fail"] },
      { file: "resumed-only.js", ok: true, timedOut: false, failed: [] }
    ]
  }));

  const html2 = buildDashboard(tmp, css);
  assert.ok(!html2.includes("resumed-only.js"));
});
