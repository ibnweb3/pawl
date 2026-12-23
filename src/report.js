import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { flakeStats, loadRounds } from "./analyze.js";
import { readLedger, verifyLedger } from "./ledger.js";

const pct = (x) => `${(x * 100).toFixed(1)}%`;

export function writeReport(dir) {
  const meta = JSON.parse(readFileSync(join(dir, "shift.json"), "utf8"));
  const ledger = readLedger(join(dir, "ledger.jsonl"));
  const chain = verifyLedger(join(dir, "ledger.jsonl"));
  const stats = flakeStats(loadRounds(dir));
  const t0 = ledger[0]?.ts, t1 = ledger[ledger.length - 1]?.ts;
  const hours = t0 && t1 ? (Date.parse(t1) - Date.parse(t0)) / 3600_000 : 0;
  const resumes = ledger.filter((e) => e.kind === "resumed").length;
  const windowLine = t0 && t1 ? `${t0} to ${t1} (${hours.toFixed(2)} h of wall-clock, ${resumes} resume(s) after a stop)` : "no ledger entries yet";
  const lines = [
    `# Morning report: ${meta.id}`, "",
    `- Target: ${meta.target}`,
    `- Window: ${windowLine}`,
    `- Full passes over the suite: ${stats.rounds}`,
    `- Ledger: ${chain.ok ? `intact, ${chain.entries} entries, head ${chain.head.slice(0, 12)}` : `BROKEN at entry ${chain.brokenAt}`}`, "",
    `## Flaky files (${stats.flaky.length})`, ""
  ];
  if (!stats.flaky.length) lines.push("None found in this window. That is a measured result, not a pass: see the run count above.");
  for (const f of stats.flaky) {
    lines.push(`### ${f.file}: failed ${f.fails} of ${f.runs} runs (${pct(f.rate)})`, `- light load: ${f.light.fails}/${f.light.runs}, heavy load: ${f.heavy.fails}/${f.heavy.runs}`);
    for (const t of f.tests.slice(0, 5)) lines.push(`- \`${t.name}\`: ${t.fails} ${t.fails === 1 ? "failure" : "failures"}`);
    lines.push("");
  }
  lines.push(`## Always failing (${stats.red.length})`, "", ...stats.red.map((f) => `- ${f.file} (${f.runs} of ${f.runs} runs): not flaky, broken in this environment`));
  const checks = ledger.filter((e) => e.kind === "crew").map((e) => e.data);
  if (checks.length) {
    const fromModel = checks.filter((c) => c.triage.source === "model").length;
    const notes = checks.filter((c) => c.noteKept);
    lines.push("", "## Agent checks", "", `- ${checks.length} checks; fix order taken from the model ${fromModel} times, status note kept ${notes.length} times`);
    if (notes.length) lines.push(`- Last note (written by a model; the sections above are authoritative): ${notes.at(-1).note}`);
  }
  const md = lines.join("\n") + "\n";
  writeFileSync(join(dir, "morning-report.md"), md);
  return md;
}
