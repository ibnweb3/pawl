// Runs one test file the way the target project does (node --test, --expose-gc) and reports the result.
import { spawn, spawnSync } from "node:child_process";
import { basename } from "node:path";
import { parseTap } from "./tap.js";

export function runTestFile(target, file, { timeoutMs = 120_000 } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, ["--expose-gc", "--test", "--test-reporter=tap", file], { cwd: target, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      // kill the whole tree: node --test spawns a child per file
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    }, timeoutMs);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ file: basename(file), ok: code === 0 && !timedOut, timedOut, code, ms: Date.now() - started, failed: timedOut ? [] : parseTap(out), passed: (out.match(/^\s*ok \d+ - (?!.*# (SKIP|TODO))/gm) ?? []).length, tail: code === 0 ? "" : out.slice(-1500) });
    });
  });
}

export async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await worker(items[i]);
    }
  }));
  return results;
}
