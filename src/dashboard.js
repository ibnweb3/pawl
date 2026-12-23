import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { flakeStats, loadRounds } from "./analyze.js";
import { readLedger, verifyLedger } from "./ledger.js";

const esc = (str) => {
  if (str === undefined || str === null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

const ms = (n) => `${(n / 1000).toFixed(1)} s`;

function read(f) {
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
}

function getMainSurvey(runsDir) {
  if (!existsSync(runsDir)) return null;
  const shiftDirs = readdirNames(runsDir, "shift-");
  const finishedDirs = [];
  for (const dir of shiftDirs) {
    const ledgerPath = join(runsDir, dir, "ledger.jsonl");
    const entries = readLedger(ledgerPath);
    const hasFinished = entries.some((e) => e.kind === "finished");
    const hasResumed = entries.some((e) => e.kind === "resumed");
    if (hasFinished && !hasResumed) {
      finishedDirs.push(dir);
    }
  }
  if (finishedDirs.length > 0) {
    return join(runsDir, finishedDirs[finishedDirs.length - 1]);
  }
  return shiftDirs.length ? join(runsDir, shiftDirs[shiftDirs.length - 1]) : null;
}

function readdirNames(dir, prefix) {
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir).filter((d) => d.startsWith(prefix)).sort();
  } catch {
    return [];
  }
}

export function buildDashboard(runsDir, css) {
  const mainDir = getMainSurvey(runsDir);
  const rounds = mainDir ? loadRounds(mainDir) : [];
  const stats = flakeStats(rounds);
  const mainLedger = mainDir ? readLedger(join(mainDir, "ledger.jsonl")) : [];
  
  let hoursVal = 0;
  if (mainLedger.length) {
    const t0 = mainLedger[0]?.ts;
    const t1 = mainLedger[mainLedger.length - 1]?.ts;
    if (t0 && t1) {
      hoursVal = (Date.parse(t1) - Date.parse(t0)) / 3600_000;
    }
  }
  const numRounds = stats.rounds;
  const flakyCount = stats.flaky.length;

  const reviewNotesPath = join(runsDir, "review-notes.json");
  const reviewNotes = read(reviewNotesPath) ?? { jobs: {}, limits: [] };

  const ratchetDirs = readdirNames(runsDir, "investigate-");
  const jobMap = new Map();

  for (const rDir of ratchetDirs) {
    const rPath = join(runsDir, rDir);
    const rLedger = readLedger(join(rPath, "ledger.jsonl"));
    const verdicts = rLedger.filter((e) => e.kind === "verdict").map((e) => e.data);
    const skippedEntries = rLedger.filter((e) => e.kind === "fix_skipped");
    const skippedJobs = new Set(skippedEntries.map((e) => e.data.job));

    for (const v of verdicts) {
      const key = `${v.kind}:${v.file}`;
      jobMap.set(key, { kind: v.kind, file: v.file, verdict: v, ratchetRunDir: rPath, skipped: false });
    }
    const meta = read(join(rPath, "investigation.json"));
    if (meta && Array.isArray(meta.jobs)) {
      for (const j of meta.jobs) {
        const key = `${j.kind}:${j.file}`;
        const hasVerdict = verdicts.some((v) => v.kind === j.kind && v.file === j.file);
        const hasSkipped = skippedJobs.has(`${j.kind}-${j.file.replace(/\.(d\.ts|js)$/, "")}`);
        if (!jobMap.has(key)) {
          jobMap.set(key, { kind: j.kind, file: j.file, verdict: verdicts.find(v => v.kind === j.kind && v.file === j.file) || null, ratchetRunDir: rPath, skipped: hasSkipped });
        }
      }
    }
  }

  // Let's compute Ready count for figures
  let readyCount = 0;
  for (const item of jobMap.values()) {
    if (item.verdict && item.verdict.decision === "ready-for-human-review" && !reviewNotes.jobs?.[`${item.kind}:${item.file}`]?.hold) {
      readyCount++;
    }
  }

  // Let's build sections:
  // 1. Header
  const headerHtml = `<h1>Pawl</h1>\n<p class="lead">Overnight maintenance for a test suite. An AI proposes patches, plain code decides, and every step goes into a tamper-evident log.</p>\n<p class="sub">Target: nodejs/undici</p>`;

  // 2. Figures
  const figuresHtml = `<div class="figures">\n` +
    `  <div class="figure"><b>${hoursVal.toFixed(1)}</b><span>hours unattended</span></div>\n` +
    `  <div class="figure"><b>${numRounds}</b><span>full passes over the test suite</span></div>\n` +
    `  <div class="figure"><b>${flakyCount}</b><span>flaky files found</span></div>\n` +
    `  <div class="figure"><b>${readyCount}</b><span>patches ready for human review</span></div>\n` +
    `</div>`;

  // 3. Results table
  // Order: Ready, Check first, Rejected, Not reproduced
  // Let's categorize and sort jobMap values
  const resultsItems = [...jobMap.values()];
  const getCategoryOrder = (item) => {
    if (!item.verdict) return 3; // Not reproduced / only skipped
    const noteObj = reviewNotes.jobs?.[`${item.kind}:${item.file}`] || {};
    const decision = item.verdict.decision;
    if (decision === "ready-for-human-review") {
      if (noteObj.hold) return 1; // Check first
      return 0; // Ready
    }
    return 2; // Rejected
  };

  resultsItems.sort((a, b) => {
    const orderA = getCategoryOrder(a);
    const orderB = getCategoryOrder(b);
    if (orderA !== orderB) return orderA - orderB;
    return a.file.localeCompare(b.file);
  });

  const formatBeforeAfter = (v) => {
    if (!v) return "—";
    const b = v.before || {};
    const a = v.after || {};
    if (v.kind === "flaky") {
      const af = a.after;
      const afterStr = af ? `${af.fails} of ${af.runs}` : "not re-measured";
      return `failed ${b.fails ?? "?"} of ${b.runs ?? "?"} reruns, then ${afterStr}`;
    }
    if (v.kind === "speed") {
      const bMs = b.medianMs !== undefined ? ms(b.medianMs) : "?";
      const aMs = a.after?.medianMs !== undefined ? ms(a.after.medianMs) : "not re-measured";
      return `${bMs} to ${aMs}`;
    }
    if (v.kind === "types") {
      const bAny = b.anyCount ?? "?";
      const aAny = a.anyAfter ?? "not re-measured";
      return `${bAny} loose any to ${aAny}`;
    }
    return "";
  };

  const getStatusInfo = (item) => {
    if (!item.verdict) {
      return { cls: "none", label: "Not reproduced" };
    }
    const v = item.verdict;
    const noteObj = reviewNotes.jobs?.[`${item.kind}:${item.file}`] || {};
    if (v.decision === "ready-for-human-review") {
      if (noteObj.hold) {
        return { cls: "hold", label: "Check first" };
      }
      return { cls: "ok", label: "Ready" };
    }
    if (v.decision === "rejected") {
      return { cls: "bad", label: "Rejected" };
    }
    return { cls: "none", label: v.decision };
  };

  const getPatchHtml = (item) => {
    if (!item.verdict || item.verdict.decision !== "ready-for-human-review") return "";
    const patchName = `${item.kind}-${item.file.replace(/\.(d\.ts|js)$/, "")}.patch`;
    const patchPath = join(item.ratchetRunDir, "patches", patchName);
    if (existsSync(patchPath)) {
      const patchText = readFileSync(patchPath, "utf8");
      return `<details><summary>Patch</summary><pre>${esc(patchText)}</pre></details>`;
    }
    return "";
  };

  const resultsRows = resultsItems.map((item) => {
    const noteObj = reviewNotes.jobs?.[`${item.kind}:${item.file}`] || {};
    const noteText = noteObj.note ? `<p class="note">${esc(noteObj.note)}</p>` : "";
    const status = getStatusInfo(item);
    const baText = formatBeforeAfter(item.verdict);
    const patchHtml = getPatchHtml(item);

    let reasonsHtml = "";
    if (item.verdict && item.verdict.decision === "rejected" && Array.isArray(item.verdict.reasons) && item.verdict.reasons.length) {
      reasonsHtml = `<p class="note">${esc(item.verdict.reasons.join("; "))}</p>`;
    }

    const ratchetLabel = { flaky: "flaky", speed: "speed", types: "types" }[item.kind] ?? item.kind;

    return `<tr>` +
      `<td>${esc(item.file)}${noteText}${patchHtml}</td>` +
      `<td>${esc(ratchetLabel)}</td>` +
      `<td>${esc(baText)}</td>` +
      `<td><span class="status ${status.cls}">${esc(status.label)}</span>${reasonsHtml}</td>` +
      `</tr>`;
  }).join("\n");

  const resultsHtml = `<h2>Results</h2>\n<div class="scroll">\n<table class="stack">\n<thead>\n<tr><th>File</th><th>Ratchet</th><th>Before and after</th><th>Status</th></tr>\n</thead>\n<tbody>\n${resultsRows}\n</tbody>\n</table>\n</div>`;

  // 4. Overnight survey
  const flakyFiles = stats.flaky; // already sorted by rate desc
  const flakyRows = flakyFiles.map((f) => {
    const ratePct = (f.rate * 100).toFixed(1);
    const barWidth = Math.min(100, Math.max(0, ratePct));
    return `<tr>` +
      `<td>${esc(f.file)}</td>` +
      `<td>${f.fails} of ${f.runs}<div class="bar"><i style="width:${barWidth}%"></i></div></td>` +
      `<td>${f.light.fails}/${f.light.runs}</td>` +
      `<td>${f.heavy.fails}/${f.heavy.runs}</td>` +
      `</tr>`;
  }).join("\n");

  const alwaysRedList = stats.red.map((f) => esc(f.file)).join(", ");
  const alwaysRedP = stats.red.length ? `<p>Always failing: ${alwaysRedList}.</p>` : `<p>No always-failing files.</p>`;

  const surveyHtml = `<h2>Overnight survey</h2>\n<div class="scroll">\n<table>\n<thead>\n<tr><th>File</th><th>Failed</th><th>Light load</th><th>Heavy load</th></tr>\n</thead>\n<tbody>\n${flakyRows}\n</tbody>\n</table>\n</div>\n${alwaysRedP}`;

  // 5. Pulling the plug
  // Find first ratchet run whose ledger has a "resumed" entry
  let plugLedger = [];
  let plugResumedIndex = -1;
  for (const rDir of ratchetDirs) {
    const rPath = join(runsDir, rDir);
    const rLedger = readLedger(join(rPath, "ledger.jsonl"));
    const idx = rLedger.findIndex((e) => e.kind === "resumed");
    if (idx >= 0) {
      plugLedger = rLedger;
      plugResumedIndex = idx;
      break;
    }
  }

  let plugRows = "";
  if (plugLedger.length && plugResumedIndex >= 0) {
    const startIdx = Math.max(0, plugResumedIndex - 4);
    const endIdx = Math.min(plugLedger.length - 1, plugResumedIndex + 4);
    const sliceEntries = plugLedger.slice(startIdx, endIdx + 1);
    plugRows = sliceEntries.map((e) => {
      // Time: HH:MM:SS UTC from ts e.g. "2026-12-22T09:31:32.633Z" -> extract time part
      let timeStr = "";
      if (e.ts) {
        const d = new Date(e.ts);
        const hh = String(d.getUTCHours()).padStart(2, "0");
        const mm = String(d.getUTCMinutes()).padStart(2, "0");
        const ss = String(d.getUTCSeconds()).padStart(2, "0");
        timeStr = `${hh}:${mm}:${ss} UTC`;
      }
      const event = esc(e.kind);
      const job = esc(e.data?.job || e.data?.file || (e.data?.nextNodes ? e.data.nextNodes.join(", ") : ""));
      return `<tr><td>${timeStr}</td><td>${event}</td><td>${job}</td></tr>`;
    }).join("\n");
  }

  const plugHtml = `<h2>Pulling the plug</h2>\n<p>The whole process tree was killed during a fix, then restarted. Finished jobs were not run again.</p>\n<div class="scroll">\n<table>\n<thead>\n<tr><th>Time (HH:MM:SS UTC)</th><th>Event</th><th>Job</th></tr>\n</thead>\n<tbody>\n${plugRows}\n</tbody>\n</table>\n</div>`;

  // 6. How a patch gets through
  const stepsHtml = `<h2>How a patch gets through</h2>\n<ol class="steps">\n<li>Measure the number in code.</li>\n<li>Tirion proposes a patch in an isolated git worktree.</li>\n<li>Code rejects patches that touch other files, weaken assertions, lengthen waits or shrink the test.</li>\n<li>Code measures again.</li>\n<li>A passing patch is written out for a person; nothing is merged.</li>\n</ol>`;

  // 7. Limits (omit if none)
  let limitsHtml = "";
  if (Array.isArray(reviewNotes.limits) && reviewNotes.limits.length > 0) {
    const liItems = reviewNotes.limits.map((l) => `<li>${esc(l)}</li>`).join("\n");
    limitsHtml = `<h2>Limits</h2>\n<ul>\n${liItems}\n</ul>`;
  }

  // 8. Logs
  // Table Run, Ledger entries, Chain (verifyLedger: "intact" or "broken"), Head (first 12 chars in <code>)
  const allRunDirs = readdirNames(runsDir, "shift-").concat(readdirNames(runsDir, "investigate-")).sort();
  const logsRows = allRunDirs.map((runName) => {
    const runPath = join(runsDir, runName);
    const ledgerPath = join(runPath, "ledger.jsonl");
    const vResult = verifyLedger(ledgerPath);
    const chainStatus = vResult.ok ? "intact" : "broken";
    const headStr = vResult.head ? `<code>${esc(vResult.head.slice(0, 12))}</code>` : "—";
    const entriesCount = vResult.entries ?? readLedger(ledgerPath).length;
    return `<tr><td>${esc(runName)}</td><td>${entriesCount}</td><td>${esc(chainStatus)}</td><td>${headStr}</td></tr>`;
  }).join("\n");

  const logsHtml = `<h2>Logs</h2>\n<div class="scroll">\n<table>\n<thead>\n<tr><th>Run</th><th>Ledger entries</th><th>Chain</th><th>Head</th></tr>\n</thead>\n<tbody>\n${logsRows}\n</tbody>\n</table>\n</div>`;

  // 9. Footer
  const footerHtml = `<footer>Generated from the run logs by node src/cli.js dashboard. Source: <a href="https://github.com/ibnweb3/pawl">https://github.com/ibnweb3/pawl</a>.</footer>`;

  const bodyContent = [
    headerHtml,
    figuresHtml,
    resultsHtml,
    surveyHtml,
    plugHtml,
    stepsHtml,
    limitsHtml,
    logsHtml,
    footerHtml
  ].filter(Boolean).join("\n\n");

  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Pawl report</title>\n<style>\n${css}\n</style>\n</head>\n<body>\n<main>\n${bodyContent}\n</main>\n</body>\n</html>\n`;
}
