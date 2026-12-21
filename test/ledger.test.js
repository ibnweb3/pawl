import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { appendLedger, verifyLedger } from "../src/ledger.js";

const fresh = () => join(mkdtempSync(join(tmpdir(), "ns-ledger-")), "ledger.jsonl");

test("an untouched ledger verifies and reports its head", () => {
  const f = fresh();
  appendLedger(f, "a", { n: 1 });
  appendLedger(f, "b", { n: 2 });
  const v = verifyLedger(f);
  assert.equal(v.ok, true);
  assert.equal(v.entries, 2);
});

test("editing an entry breaks verification at that entry", () => {
  const f = fresh();
  for (let i = 0; i < 3; i++) appendLedger(f, "round", { i });
  const lines = readFileSync(f, "utf8").split("\n").filter(Boolean);
  lines[1] = lines[1].replace('"i":1', '"i":99');
  writeFileSync(f, lines.join("\n") + "\n");
  assert.deepEqual(verifyLedger(f), { ok: false, brokenAt: 1, entries: 3 });
});

test("deleting an entry breaks verification", () => {
  const f = fresh();
  for (let i = 0; i < 3; i++) appendLedger(f, "round", { i });
  const lines = readFileSync(f, "utf8").split("\n").filter(Boolean);
  writeFileSync(f, [lines[0], lines[2]].join("\n") + "\n");
  assert.equal(verifyLedger(f).ok, false);
});
