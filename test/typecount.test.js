import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { TARGET } from "../src/config.js";

const have = existsSync(`${TARGET}/node_modules/typescript`);

test("counts any keywords but not comments or strings", { skip: !have && "target project is not installed" }, async () => {
  const { countAny } = await import("../src/typecount.js");
  const src = ["// any in a comment", "type A = { a: any; b: string }", "declare const s: 'any'", "function f(x: any[]): any"].join("\n");
  assert.equal(countAny(src), 3);
});
