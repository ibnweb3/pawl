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

const typesDiff = (add, del = []) => ["--- a/types/x.d.ts", "+++ b/types/x.d.ts", ...del.map((l) => `-${l}`), ...add.map((l) => `+${l}`)].join("\n");
const TYPES = { kind: "types", path: "types/x.d.ts" };

test("types: replacing any with unknown is accepted", () => {
  assert.equal(judgeDiff("x.d.ts", "1\t1\ttypes/x.d.ts", typesDiff(["  body: unknown"], ["  body: any"]), TYPES).ok, true);
});

test("types: adding an any, as any or ts-ignore is refused", () => {
  for (const line of ["  body: any", "const a = b as any", "// @ts-ignore"]) {
    assert.equal(judgeDiff("x.d.ts", "1\t0\ttypes/x.d.ts", typesDiff([line]), TYPES).ok, false, line);
  }
});

test("types: touching another declaration file is refused", () => {
  assert.equal(judgeDiff("x.d.ts", "1\t1\ttypes/y.d.ts", typesDiff(["a"], ["b"]), TYPES).ok, false);
});

test("speed: a shorter wait is accepted but a longer one is refused", () => {
  const speed = { kind: "speed" };
  const shorter = judgeDiff(FILE, "1\t1\ttest/pool.js", diff(["await sleep(100)"], ["await sleep(1000)"]), speed);
  const longer = judgeDiff(FILE, "1\t1\ttest/pool.js", diff(["await sleep(2000)"], ["await sleep(1000)"]), speed);
  assert.equal(shorter.ok, true);
  assert.equal(longer.ok, false);
});

test("speed: count reduction example is rejected, but setTimeout and delayMs reductions are accepted", () => {
  const speed = { kind: "speed" };
  // Count example: const count = 10_000 to const count = 100
  const countDiff = judgeDiff(FILE, "1\t1\ttest/pool.js", diff(["const count = 100"], ["const count = 10_000"]), speed);
  assert.equal(countDiff.ok, false);
  assert.match(countDiff.reasons.join(), /lowers a number that is not a wait/);

  // setTimeout(done, 500) to setTimeout(done, 10)
  const timeoutDiff = judgeDiff(FILE, "1\t1\ttest/pool.js", diff(["setTimeout(done, 10)"], ["setTimeout(done, 500)"]), speed);
  assert.equal(timeoutDiff.ok, true);

  // path: '/slow?delayMs=2500' to delayMs=10
  const delayDiff = judgeDiff(FILE, "1\t1\ttest/pool.js", diff(["path: '/slow?delayMs=10'"], ["path: '/slow?delayMs=2500'"]), speed);
  assert.equal(delayDiff.ok, true);
});

test("speed: the word retry is fine in a speed patch, but not in a flaky one", () => {
  const line = ["// retry the request once"];
  assert.equal(judgeDiff(FILE, "1\t0\ttest/pool.js", diff(line), { kind: "speed" }).ok, true);
  assert.equal(judgeDiff(FILE, "1\t0\ttest/pool.js", diff(line), { kind: "flaky" }).ok, false);
});

test("types: converting several any and keeping one is accepted", () => {
  const del = ["  a (x: any): void", "  b (y: any): void", "  c (z: any, w: any): void"];
  const add = ["  a (x: Req): void", "  b (y: Req): void", "  c (z: Req, w: Record<string, any>): void"];
  assert.equal(judgeDiff("x.d.ts", "3\t3\ttypes/x.d.ts", typesDiff(add, del), TYPES).ok, true);
});
