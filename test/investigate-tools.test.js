import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";

test("investigateTools handles flaky, speed, types and memoization correctly", async () => {
  const baseTmp = mkdtempSync(join(tmpdir(), "investigate-tools-"));
  const targetDir = join(baseTmp, "target");
  const surveyDir = join(baseTmp, "survey");
  mkdirSync(targetDir, { recursive: true });
  mkdirSync(surveyDir, { recursive: true });

  // Set up git repo in targetDir
  execFileSync("git", ["init"], { cwd: targetDir, stdio: "ignore" });
  execFileSync("git", ["config", "user.name", "Test User"], { cwd: targetDir, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: targetDir, stdio: "ignore" });
  
  writeFileSync(join(targetDir, ".gitignore"), "node_modules/\n");
  mkdirSync(join(targetDir, "node_modules"), { recursive: true });
  writeFileSync(join(targetDir, "node_modules", "package.json"), "{}\n");
  
  mkdirSync(join(targetDir, "test"), { recursive: true });
  mkdirSync(join(targetDir, "types"), { recursive: true });
  writeFileSync(join(targetDir, "test", "slow.js"), "assert.strictEqual(1, 1);\n");
  writeFileSync(join(targetDir, "types", "x.d.ts"), "export type A = any;\nexport type B = any;\n");
  
  execFileSync("git", ["add", "."], { cwd: targetDir, stdio: "ignore" });
  execFileSync("git", ["commit", "-m", "initial"], { cwd: targetDir, stdio: "ignore" });

  process.env.NS_TARGET = targetDir;
  const { investigateTools } = await import("../src/investigate.js");

  // Case a) flaky job, fake hammer returns fails 0: propose_fix returns skipped, verify returns decision "no-patch".
  {
    const tools = investigateTools(surveyDir, {
      hammer: async () => ({ runs: 40, fails: 0, tests: {}, sampleTail: "" }),
      runTirion: async () => ({ code: 0, tail: "done" }),
      review: async () => ({ risk: "low", concerns: [] })
    });
    const measureTool = tools.find(t => t.name === "measure");
    const proposeTool = tools.find(t => t.name === "propose_fix");
    const verifyTool = tools.find(t => t.name === "verify");

    const job = { kind: "flaky", file: "slow.js" };
    const measured = await measureTool.execute(job);
    assert.equal(measured.fails, 0);

    const proposed = await proposeTool.execute(job);
    assert.equal(proposed.skipped, true);

    const verified = await verifyTool.execute(job);
    assert.equal(verified.decision, "no-patch");
  }

  // Case b) speed job, fake runTirion edits test/slow.js in the worktree, fake timeFile reports medianMs 1000 before and 500 after with the same passed count, fake hammer reports 0 fails: verify returns "ready-for-human-review" and patches/speed-slow.patch exists. Pass deps.review as async () => ({ risk: "low", concerns: [] }).
  {
    const surveyDirB = join(baseTmp, "survey-b");
    mkdirSync(surveyDirB, { recursive: true });
    let timeCallCount = 0;
    const tools = investigateTools(surveyDirB, {
      hammer: async () => ({ runs: 50, fails: 0, tests: {}, sampleTail: "" }),
      timeFile: async () => {
        timeCallCount++;
        if (timeCallCount === 1) {
          return { runs: 5, medianMs: 1000, allMs: [1000], passed: 0, failed: 0 };
        } else {
          return { runs: 5, medianMs: 500, allMs: [500], passed: 0, failed: 0 };
        }
      },
      runTirion: async (wt) => {
        writeFileSync(join(wt, "test", "slow.js"), "assert.strictEqual(1, 1); // faster 100\n");
        return { code: 0, tail: "done" };
      },
      review: async () => ({ risk: "low", concerns: [] })
    });
    const measureTool = tools.find(t => t.name === "measure");
    const proposeTool = tools.find(t => t.name === "propose_fix");
    const verifyTool = tools.find(t => t.name === "verify");

    const job = { kind: "speed", file: "slow.js" };
    await measureTool.execute(job);
    await proposeTool.execute(job);
    const verified = await verifyTool.execute(job);
    assert.equal(verified.decision, "ready-for-human-review");
    assert.ok(existsSync(join(surveyDirB, "patches", "speed-slow.patch")));
  }

  // Case c) same but fake runTirion edits a different file: verify returns "rejected".
  {
    const surveyDirC = join(baseTmp, "survey-c");
    mkdirSync(surveyDirC, { recursive: true });
    let timeCallCount = 0;
    const tools = investigateTools(surveyDirC, {
      hammer: async () => ({ runs: 50, fails: 0, tests: {}, sampleTail: "" }),
      timeFile: async () => {
        timeCallCount++;
        if (timeCallCount === 1) {
          return { runs: 5, medianMs: 1000, allMs: [1000], passed: 0, failed: 0 };
        } else {
          return { runs: 5, medianMs: 500, allMs: [500], passed: 0, failed: 0 };
        }
      },
      runTirion: async (wt) => {
        writeFileSync(join(wt, "test", "other.js"), "assert.strictEqual(1, 1);\n");
        return { code: 0, tail: "done" };
      },
      review: async () => ({ risk: "low", concerns: [] })
    });
    const measureTool = tools.find(t => t.name === "measure");
    const proposeTool = tools.find(t => t.name === "propose_fix");
    const verifyTool = tools.find(t => t.name === "verify");

    const job = { kind: "speed", file: "slow.js" };
    await measureTool.execute(job);
    await proposeTool.execute(job);
    const verified = await verifyTool.execute(job);
    assert.equal(verified.decision, "rejected");
  }

  // Case e) a fake runTirion that edits test/slow.js AND creates a new file test/other.js and runs git add -A then git commit in the worktree; verify must return "rejected".
  {
    const surveyDirE = join(baseTmp, "survey-e");
    mkdirSync(surveyDirE, { recursive: true });
    let timeCallCount = 0;
    const tools = investigateTools(surveyDirE, {
      hammer: async () => ({ runs: 50, fails: 0, tests: {}, sampleTail: "" }),
      timeFile: async () => {
        timeCallCount++;
        if (timeCallCount === 1) {
          return { runs: 5, medianMs: 1000, allMs: [1000], passed: 0, failed: 0 };
        } else {
          return { runs: 5, medianMs: 500, allMs: [500], passed: 0, failed: 0 };
        }
      },
      runTirion: async (wt) => {
        writeFileSync(join(wt, "test", "slow.js"), "assert.strictEqual(1, 1); // faster 100\n");
        writeFileSync(join(wt, "test", "other.js"), "assert.strictEqual(1, 1);\n");
        execFileSync("git", ["-C", wt, "add", "-A"], { stdio: "ignore" });
        execFileSync("git", ["-C", wt, "commit", "-m", "fix and new file"], { stdio: "ignore" });
        return { code: 0, tail: "done" };
      },
      review: async () => ({ risk: "low", concerns: [] })
    });
    const measureTool = tools.find(t => t.name === "measure");
    const proposeTool = tools.find(t => t.name === "propose_fix");
    const verifyTool = tools.find(t => t.name === "verify");

    const job = { kind: "speed", file: "slow.js" };
    await measureTool.execute(job);
    await proposeTool.execute(job);
    const verified = await verifyTool.execute(job);
    assert.equal(verified.decision, "rejected");
  }

  // Case d) calling measure twice returns the same stored result.
  {
    const surveyDirD = join(baseTmp, "survey-d");
    mkdirSync(surveyDirD, { recursive: true });
    let calls = 0;
    const tools = investigateTools(surveyDirD, {
      hammer: async () => {
        calls++;
        return { runs: 40, fails: 5, tests: {}, sampleTail: "" };
      },
      runTirion: async () => ({ code: 0, tail: "done" }),
      review: async () => ({ risk: "low", concerns: [] })
    });
    const measureTool = tools.find(t => t.name === "measure");
    const job = { kind: "flaky", file: "slow.js" };
    const r1 = await measureTool.execute(job);
    const r2 = await measureTool.execute(job);
    assert.deepEqual(r1, r2);
    assert.equal(calls, 1);
  }
});
