import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readLedger, verifyLedger } from "./ledger.js";

const read = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);
const ms = (n) => `${(n / 1000).toFixed(1)} s`;

function line(v) {
  const b = v.before ?? {}, a = v.after ?? {};
  if (v.kind === "flaky") return `failed ${b.fails} of ${b.runs} runs under load -> ${a.after ? `${a.after.fails} of ${a.after.runs}` : "not re-measured"}`;
  if (v.kind === "speed") return `${b.medianMs ? ms(b.medianMs) : "?"} -> ${a.after ? ms(a.after.medianMs) : "not re-measured"}${a.speedup !== undefined ? ` (${(a.speedup * 100).toFixed(0)}% faster)` : ""}`;
  return `${b.anyCount} loose any -> ${a.anyAfter ?? "not re-measured"}${a.typeTests ? `, type tests ${a.typeTests}` : ""}`;
}

export function writeRatchetReport(dir) {
  const meta = read(join(dir, "investigation.json"));
  const ledger = readLedger(join(dir, "ledger.jsonl"));
  const chain = verifyLedger(join(dir, "ledger.jsonl"));
  const verdicts = ledger.filter((e) => e.kind === "verdict").map((e) => e.data);
  const resumed = ledger.filter((e) => e.kind === "resumed").length;
  const ready = verdicts.filter((v) => v.decision === "ready-for-human-review");
  const out = [
    `# Ratchet report: ${dir.split(/[\\/]/).pop()}`, "",
    `- Jobs: ${meta.jobs.length} (${["flaky", "speed", "types"].map((k) => `${meta.jobs.filter((j) => j.kind === k).length} ${k}`).join(", ")})`,
    `- Patches ready for a human to review: ${ready.length} of ${verdicts.length} decided. Nothing was merged.`,
    `- Resumed after a stop: ${resumed} time(s)`,
    `- Ledger: ${chain.ok ? `intact, ${chain.entries} entries, head ${chain.head.slice(0, 12)}` : `BROKEN at entry ${chain.brokenAt}`}`
  ];
  if (meta.triage) {
    out.push(`- Job order: chosen by ${meta.triage.source}: ${meta.triage.reason}`);
  }
  out.push("");
  for (const kind of ["flaky", "speed", "types"]) {
    const rows = verdicts.filter((v) => v.kind === kind);
    if (!rows.length) continue;
    out.push(`## ${{ flaky: "Flaky ratchet: failures under load", speed: "Speed ratchet: seconds per file", types: "Type ratchet: loose any" }[kind]}`, "");
    for (const v of rows) {
      out.push(`### ${v.file}: ${v.decision === "ready-for-human-review" ? "READY FOR REVIEW" : "REJECTED"}`, `- ${line(v)}`, `- changed lines: ${v.changedLines ?? 0}`);
      if (v.reasons?.length) out.push(`- why it was rejected: ${v.reasons.join("; ")}`);
      const after = v.after || {};
      if (after.review) {
        const rev = after.review;
        if (Array.isArray(rev.concerns) && rev.concerns.length > 0) {
          out.push(`- reviewer (advice only, ${rev.risk ?? "unknown"} risk): ${rev.concerns[0]}`);
        }
      }
      if (after.sonar) {
        const sonar = after.sonar;
        if (sonar.ok) {
          out.push(`- SonarQube pull request #${sonar.pr}: no new issues`);
        } else {
          out.push(`- SonarQube pull request #${sonar.pr}: new issues found`);
        }
      }
      if (v.decision === "ready-for-human-review") out.push(`- patch: patches/${kind}-${v.file.replace(/\.(d\.ts|js)$/, "")}.patch`);
      out.push("");
    }
  }
  const pending = meta.jobs.filter((j) => !verdicts.some((v) => v.kind === j.kind && v.file === j.file));
  // Skipped jobs get no verdict; the ledger is what says they were skipped.
  const skipped = new Set(ledger.filter((e) => e.kind === "fix_skipped").map((e) => e.data.job));
  const notReproduced = (j) => j.kind === "flaky" && skipped.has(`flaky-${j.file.replace(/\.js$/, "")}`);
  const fixSkippedFlaky = pending.filter(notReproduced);
  const realPending = pending.filter((j) => !notReproduced(j));
  if (realPending.length) out.push("## Not finished", "", ...realPending.map((j) => `- ${j.kind}: ${j.file}`), "");
  if (fixSkippedFlaky.length) {
    out.push("## Not reproduced", "", ...fixSkippedFlaky.map((j) => `- flaky: ${j.file} did not fail in the measuring runs, so no fix was asked for`), "");
  }
  const summaryPath = join(dir, "summary.txt");
  if (existsSync(summaryPath)) {
    const summaryText = readFileSync(summaryPath, "utf8").trim();
    if (summaryText) {
      out.push("## Summary (written by a model; the sections above are authoritative)", "", summaryText, "");
    }
  }
  const md = out.join("\n");
  writeFileSync(join(dir, "ratchet-report.md"), md);
  return md;
}

export const isInvestigation = (dir) => existsSync(join(dir, "investigation.json"));
export const listInvestigations = (runsDir) => (existsSync(runsDir) ? readdirSync(runsDir).filter((d) => d.startsWith("investigate-")).sort() : []);
