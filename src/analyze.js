// Turns the per-round result files into flake statistics. Pure functions: no model involved.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export function loadRounds(shiftDir) {
  const dir = join(shiftDir, "rounds");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));
}

export function flakeStats(rounds) {
  const files = new Map();
  for (const round of rounds) {
    for (const r of round.results) {
      const s = files.get(r.file) ?? { file: r.file, runs: 0, fails: 0, light: { runs: 0, fails: 0 }, heavy: { runs: 0, fails: 0 }, tests: new Map(), timeouts: 0 };
      s.runs++;
      s[round.condition].runs++;
      if (!r.ok) {
        s.fails++;
        s[round.condition].fails++;
        if (r.timedOut) s.timeouts++;
        for (const name of r.failed) s.tests.set(name, (s.tests.get(name) ?? 0) + 1);
      }
      files.set(r.file, s);
    }
  }
  const all = [...files.values()].map((s) => ({
    ...s,
    tests: [...s.tests].map(([name, fails]) => ({ name, fails })).sort((a, b) => b.fails - a.fails),
    rate: s.runs ? s.fails / s.runs : 0,
    verdict: s.fails === 0 ? "stable" : s.fails === s.runs ? "always-red" : "flaky"
  }));
  return { files: all, flaky: all.filter((f) => f.verdict === "flaky").sort((a, b) => b.rate - a.rate), red: all.filter((f) => f.verdict === "always-red"), rounds: rounds.filter((r) => !r.skipped).length };
}
