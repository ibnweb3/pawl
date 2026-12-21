import assert from "node:assert/strict";
import { test } from "node:test";
import { judgeDiff } from "../src/investigate.js";

const FILE = "pool.js";
const diff = (add, del = []) => ["--- a/test/pool.js", "+++ b/test/pool.js", ...del.map((l) => `-${l}`), ...add.map((l) => `+${l}`)].join("\n");

test("a small change to the one allowed file is accepted", () => {
  const r = judgeDiff(FILE, "3\t1\ttest/pool.js", diff(["await once(server, 'listening')"], ["await sleep(50)"]));
  assert.equal(r.ok, true);
});

test("a change to library code is refused", () => {
  const r = judgeDiff(FILE, "3\t1\tlib/dispatcher/pool.js", diff(["x"]));
  assert.equal(r.ok, false);
  assert.match(r.reasons[0], /outside the one allowed file/);
});

test("no change at all is refused", () => {
  assert.equal(judgeDiff(FILE, "", "").ok, false);
});

test("adding a skip, todo or retry is refused", () => {
  for (const line of ["test.skip('x', () => {})", "{ todo: true }", "retries: 3"]) {
    assert.equal(judgeDiff(FILE, "1\t0\ttest/pool.js", diff([line])).ok, false, line);
  }
});

test("removing assertions without adding any is refused", () => {
  const r = judgeDiff(FILE, "0\t2\ttest/pool.js", diff([], ["t.strictEqual(a, 1)", "assert.ok(b)"]));
  assert.equal(r.ok, false);
  assert.ok(r.reasons.includes("removes more assertions than it adds"));
});

test("a very large change is refused", () => {
  const r = judgeDiff(FILE, "200\t0\ttest/pool.js", diff(["x"]));
  assert.equal(r.ok, false);
});

test("a patch that only lengthens a wait is refused", () => {
  const r = judgeDiff(FILE, "1\t1\ttest/pool.js", diff(["await new Promise(resolve => setTimeout(resolve, 50))"], ["await new Promise(resolve => setTimeout(resolve, 10))"]));
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /only changes numbers/);
});

test("a patch that replaces a wait with an event is accepted", () => {
  const r = judgeDiff(FILE, "1\t1\ttest/pool.js", diff(["await once(socket, 'close')"], ["await new Promise(resolve => setTimeout(resolve, 10))"]));
  assert.equal(r.ok, true);
});
