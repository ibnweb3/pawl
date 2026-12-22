import { test } from "node:test";
import assert from "node:assert";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("hammer executes with background files and runs target", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "hammer-"));
  mkdirSync(join(tmp, "test"), { recursive: true });
  writeFileSync(join(tmp, "package.json"), JSON.stringify({ type: "module" }));
  writeFileSync(join(tmp, "test", "target.js"), `
    import { test } from "node:test";
    import { setTimeout } from "node:timers/promises";
    import assert from "node:assert";
    test("target test", async () => {
      await setTimeout(1500);
      assert.strictEqual(true, true);
    });
  `);
  writeFileSync(join(tmp, "test", "other.js"), `
    import { test } from "node:test";
    import { appendFileSync } from "node:fs";
    import { join } from "node:path";
    test("other test", () => {
      appendFileSync(process.env.NS_MARKER, "x");
    });
  `);
  process.env.NS_MARKER = join(tmp, "marker.txt");

  process.env.NS_TARGET = tmp;
  const { hammer } = await import("../src/investigate.js");
  const res = await hammer(tmp, "target.js", 2, 6);
  assert.strictEqual(res.runs, 2);
  assert.strictEqual(res.fails, 0);
  assert.strictEqual(existsSync(process.env.NS_MARKER), true);
});
