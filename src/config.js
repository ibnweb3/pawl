import { resolve } from "node:path";

export const ROOT = resolve(import.meta.dirname, "..");
export const TARGET = process.env.NS_TARGET ?? resolve(ROOT, "target/undici");
export const TEST_GLOB_DIR = "test"; // top-level *.js files, same as the project's own `test:unit`

// Files that never finish on this Windows machine (hung past 180 s in the first baseline pass).
// They are skipped, and the skip is written to the ledger so nobody can mistake it for a pass.
export const SKIP = {
  "connect-pre-shared-session.js": "hangs past 180 s on Windows in baseline",
  "http2-connection.js": "hangs past 180 s on Windows in baseline",
  "http2-dispatcher.js": "hangs past 180 s on Windows in baseline",
  "http2-trailers.js": "hangs past 180 s on Windows in baseline",
  "https.js": "hangs past 180 s on Windows in baseline"
};

// Even rounds run with light contention, odd rounds with heavy contention. A test that only
// fails under heavy contention is still a flaky test, and the ledger records which it was.
export const CONDITIONS = { light: 4, heavy: 20 };
