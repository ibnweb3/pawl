import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTap } from "../src/tap.js";

const tap = [
  "TAP version 13",
  "# Subtest: suite",
  "    # Subtest: good",
  "    ok 1 - good",
  "    # Subtest: bad",
  "    not ok 2 - bad",
  "not ok 1 - suite",
  "ok 2 - skipped one # SKIP"
].join("\n");

test("only the deepest failing test is reported, not its parent suite", () => {
  assert.deepEqual(parseTap(tap), ["suite > bad"]);
});

test("skipped and passing tests are never reported", () => {
  assert.deepEqual(parseTap("ok 1 - a\nok 2 - b # SKIP"), []);
});
