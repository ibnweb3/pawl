import { existsSync, mkdirSync, readdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, TARGET } from "./config.js";
import { verifyLedger, readLedger } from "./ledger.js";
import { runShift } from "./shift.js";
import { writeReport } from "./report.js";
import { pickJobs, runInvestigation } from "./investigate.js";
import { isInvestigation, writeRatchetReport } from "./ratchet-report.js";
import { triage, scribe } from "./agents.js";
import { buildDashboard } from "./dashboard.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const [cmd, ...rest] = process.argv.slice(2);
const arg = (name, fallback) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : fallback; };
const runsDir = join(ROOT, "runs");
const loadKeys = () => { try { process.loadEnvFile(); } catch { /* no .env file */ } };
const latest = () => { const all = existsSync(runsDir) ? readdirSync(runsDir).filter((d) => d.startsWith("shift-")).sort() : []; return all.length ? join(runsDir, all[all.length - 1]) : null; };

if (cmd === "start") {
  const hours = Number(arg("hours", "7"));
  const crewEvery = Number(arg("crew", "10")); // agents look in every N rounds; 0 turns them off
  loadKeys();
  if (crewEvery && !process.env.GROQ_API_KEY) throw new Error("no GROQ_API_KEY in .env, so the agents cannot run; add it or pass --crew 0");
  const id = `shift-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const dir = join(runsDir, id);
  mkdirSync(join(dir, "rounds"), { recursive: true });
  const stopAt = new Date(Date.now() + hours * 3600_000).toISOString();
  writeFileSync(join(dir, "shift.json"), JSON.stringify({ id, hours, stopAt, rounds: Number(arg("rounds", "400")), target: TARGET.split(/[\\/]/).pop(), crewEvery }, null, 2));
  console.log(`shift ${id} until ${stopAt}`);
  await runShift(dir, { resume: false });
} else if (cmd === "resume") {
  const dir = arg("dir") ?? latest();
  if (!dir) throw new Error("no shift to resume");
  console.log(`resuming ${dir}`);
  loadKeys();
  await runShift(dir, { resume: true });
} else if (cmd === "investigate") {
  loadKeys();
  const surveyDir = arg("survey") ?? latest();
  const jobs = arg("jobs") ? arg("jobs").split(",").map((j) => { const [kind, file] = j.split(":"); return { kind, file }; }) : pickJobs(surveyDir, { flaky: Number(arg("flaky", "3")), speed: Number(arg("speed", "3")), types: Number(arg("types", "3")) });
  const dir = arg("dir") ?? join(runsDir, `investigate-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  const fresh = !existsSync(join(dir, "investigation.json"));
  mkdirSync(dir, { recursive: true });
  let triageResult = null;
  let reorderedJobs = jobs;
  if (fresh) {
    triageResult = await triage(jobs.map(j => ({ id: `${j.kind}:${j.file}`, kind: j.kind, file: j.file, evidence: j.evidence ?? "" })));
    if (triageResult && Array.isArray(triageResult.order)) {
      const orderMap = new Map(jobs.map(j => [`${j.kind}:${j.file}`, j]));
      reorderedJobs = triageResult.order.map(id => orderMap.get(id)).filter(Boolean);
    }
    writeFileSync(join(dir, "investigation.json"), JSON.stringify({ surveyDir, jobs: reorderedJobs, triage: triageResult ? { reason: triageResult.reason, source: triageResult.source } : undefined }, null, 2));
  }
  console.log(`ratchets: ${reorderedJobs.map((j) => `${j.kind}:${j.file}`).join(", ")} in ${dir}`);
  await runInvestigation(dir, { resume: !fresh });
  const verdicts = readLedger(join(dir, "ledger.jsonl")).filter((e) => e.kind === "verdict").map((e) => e.data);
  const scribeText = await scribe(verdicts);
  if (scribeText && scribeText.trim() !== "") {
    writeFileSync(join(dir, "summary.txt"), scribeText, "utf8");
  }
  writeRatchetReport(dir);
} else if (cmd === "report") {
  const dir = arg("dir") ?? latest();
  console.log(isInvestigation(dir) ? writeRatchetReport(dir) : writeReport(dir));
} else if (cmd === "verify-ledger") {
  const dir = arg("dir") ?? latest();
  console.log(JSON.stringify(verifyLedger(join(dir, "ledger.jsonl"))));
} else if (cmd === "dashboard") {
  const cssPath = join(__dirname, "dashboard.css");
  const css = existsSync(cssPath) ? readFileSync(cssPath, "utf8") : "";
  const html = buildDashboard(runsDir, css);
  const reportPath = join(ROOT, "report", "index.html");
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, html, "utf8");
  console.log(reportPath);
} else {
  console.log("usage: node src/cli.js start [--hours 7] [--rounds 400] [--crew 10] | resume [--dir D] | report [--dir D] | verify-ledger [--dir D] | dashboard");
}
