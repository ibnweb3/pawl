// Append-only, hash-chained run log. Each line commits to the one before it, so an edit,
// deletion or reordering anywhere in the file breaks verification from that point on.
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const GENESIS = "0".repeat(64);
const digest = (prev, body) => createHash("sha256").update(prev).update(body).digest("hex");

export function readLedger(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

export function appendLedger(file, kind, data) {
  const entries = readLedger(file);
  const prev = entries.length ? entries[entries.length - 1].hash : GENESIS;
  const body = JSON.stringify({ seq: entries.length, ts: new Date().toISOString(), kind, data });
  const entry = { ...JSON.parse(body), prev, hash: digest(prev, body) };
  appendFileSync(file, JSON.stringify(entry) + "\n");
  return entry;
}

export function verifyLedger(file) {
  let prev = GENESIS;
  const entries = readLedger(file);
  for (const [i, e] of entries.entries()) {
    const { seq, ts, kind, data } = e;
    const body = JSON.stringify({ seq, ts, kind, data });
    if (e.seq !== i || e.prev !== prev || e.hash !== digest(prev, body)) return { ok: false, brokenAt: i, entries: entries.length };
    prev = e.hash;
  }
  return { ok: true, entries: entries.length, head: prev };
}
