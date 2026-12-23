import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { compareIssues, fetchPrIssues, waitForAnalysis } from './sonar.js';

export async function sonarGate({ job, name, before, after, repoDir, pr_base = "main" }, deps = {}) {
  const run = deps.run || ((cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim());
  const compare = deps.compare || compareIssues;
  const fetchIssues = deps.fetchIssues || fetchPrIssues;
  const wait = deps.wait || waitForAnalysis;

  const dir = fs.mkdtempSync(join(os.tmpdir(), "sonar-gate-"));
  const wtDir = join(dir, "wt");
  const branch = "candidate/" + job + "-" + Date.now();

  let prCreated = false;
  let prNumber = null;
  let worktreeAdded = false;

  try {
    run("git", ["worktree", "add", "-b", branch, wtDir, pr_base], repoDir);
    worktreeAdded = true;

    const candidateDir = join(wtDir, "candidates", job);
    fs.mkdirSync(join(candidateDir, "before"), { recursive: true });
    fs.mkdirSync(join(candidateDir, "after"), { recursive: true });

    fs.writeFileSync(join(candidateDir, "before", name), before, "utf8");
    fs.writeFileSync(join(candidateDir, "after", name), after, "utf8");

    run("git", ["add", "candidates"], wtDir);
    run("git", ["commit", "-m", `Candidate patch for ${job}: SonarQube check, not for merge`], wtDir);
    run("git", ["push", "origin", branch], wtDir);

    const sha = run("git", ["rev-parse", "HEAD"], wtDir);
    const url = run("gh", ["pr", "create", "--base", pr_base, "--head", branch, "--title", "Candidate: " + job, "--body", "Automated SonarQube check of a proposed patch. Not for merge."], wtDir);

    const match = url.match(/\/pull\/(\d+)(?:[^\d]|$)/);
    if (!match) {
      // parse number from the end of url
      const parts = url.split("/");
      prNumber = parts[parts.length - 1];
    } else {
      prNumber = match[1];
    }
    // ensure prNumber is numeric string or whatever
    prNumber = prNumber.trim();
    prCreated = true;

    const ready = await wait(prNumber, sha);
    if (!ready) {
      return { ok: false, pr: prNumber, reason: "SonarQube analysis did not arrive in time" };
    }

    const issues = await fetchIssues(prNumber);
    const r = compare(issues, job);
    return { ok: r.ok, pr: prNumber, introduced: r.introduced };
  } finally {
    if (worktreeAdded) {
      try {
        run("git", ["worktree", "remove", "--force", wtDir], repoDir);
      } catch (e) {
        // ignore cleanup errors
      }
    }
    if (prCreated && prNumber) {
      try {
        run("gh", ["pr", "close", prNumber, "--delete-branch"], repoDir);
      } catch (e) {
        // ignore cleanup errors
      }
    }
    if (worktreeAdded) {
      try {
        run("git", ["branch", "-D", branch], repoDir);
      } catch (e) {
        // ignore cleanup errors
      }
    }
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      // ignore cleanup errors
    }
  }
}
