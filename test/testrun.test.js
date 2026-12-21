import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runTestFile, runPool } from "../src/testrun.js";

test("runPool executes items with concurrency", async () => {
  const items = [1, 2, 3, 4, 5];
  const results = await runPool(items, 2, async (x) => x * 10);
  assert.deepEqual(results, [10, 20, 30, 40, 50]);
});
