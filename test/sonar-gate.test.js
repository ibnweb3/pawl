import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { sonarGate } from '../src/sonar-gate.js';

test('sonarGate: ok true path', async () => {
  const calls = [];
  const fakeRun = (cmd, args, cwd) => {
    calls.push({ cmd, args, cwd });
    if (cmd === 'git' && args[0] === 'worktree' && args[1] === 'add') {
      const wtPath = args[4];
      fs.mkdirSync(wtPath, { recursive: true });
    }
    if (cmd === 'git' && args[0] === 'rev-parse') {
      return 'abc123sha';
    }
    if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'create') {
      return 'https://github.com/x/y/pull/7';
    }
    return '';
  };

  const fakeWait = async (pr, sha) => {
    assert.equal(pr, '7');
    assert.equal(sha, 'abc123sha');
    return true;
  };

  const fakeFetchIssues = async (pr) => {
    assert.equal(pr, '7');
    return [];
  };

  const result = await sonarGate(
    { job: 'myjob', name: 'foo.js', before: 'old', after: 'new', repoDir: '/fake/repo' },
    { run: fakeRun, wait: fakeWait, fetchIssues: fakeFetchIssues }
  );

  assert.equal(result.ok, true);
  assert.equal(result.pr, '7');
  assert.deepEqual(result.introduced, []);

  // Check cleanup happened
  const closePrCall = calls.find(c => c.cmd === 'gh' && c.args[0] === 'pr' && c.args[1] === 'close' && c.args[2] === '7');
  assert.ok(closePrCall);
  const wtRemoveCall = calls.find(c => c.cmd === 'git' && c.args[0] === 'worktree' && c.args[1] === 'remove');
  assert.ok(wtRemoveCall);
  assert.equal(fs.existsSync(join(process.cwd(), 'candidate')), false);
});

test('sonarGate: introduced issue gives ok false', async () => {
  const fakeRun = (cmd, args, cwd) => {
    if (cmd === 'git' && args[0] === 'worktree' && args[1] === 'add') {
      fs.mkdirSync(args[4], { recursive: true });
    }
    if (cmd === 'git' && args[0] === 'rev-parse') return 'abc123sha';
    if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'create') return 'https://github.com/x/y/pull/8';
    return '';
  };

  const fakeWait = async () => true;
  const fakeFetchIssues = async () => [
    { rule: 'bug1', component: 'ibnweb3_pawl:candidates/myjob/after/foo.js' }
  ];

  const result = await sonarGate(
    { job: 'myjob', name: 'foo.js', before: 'old', after: 'new', repoDir: '/fake/repo' },
    { run: fakeRun, wait: fakeWait, fetchIssues: fakeFetchIssues }
  );

  assert.equal(result.ok, false);
  assert.equal(result.pr, '8');
  assert.equal(result.introduced.length, 1);
});

test('sonarGate: wait false gives the timeout reason', async () => {
  const fakeRun = (cmd, args, cwd) => {
    if (cmd === 'git' && args[0] === 'worktree' && args[1] === 'add') {
      fs.mkdirSync(args[4], { recursive: true });
    }
    if (cmd === 'git' && args[0] === 'rev-parse') return 'abc123sha';
    if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'create') return 'https://github.com/x/y/pull/9';
    return '';
  };

  const fakeWait = async () => false;

  const result = await sonarGate(
    { job: 'myjob', name: 'foo.js', before: 'old', after: 'new', repoDir: '/fake/repo' },
    { run: fakeRun, wait: fakeWait }
  );

  assert.equal(result.ok, false);
  assert.equal(result.pr, '9');
  assert.equal(result.reason, 'SonarQube analysis did not arrive in time');
});

test('sonarGate: the PR is closed and worktree removed even when fetchIssues throws', async () => {
  const calls = [];
  const fakeRun = (cmd, args, cwd) => {
    calls.push({ cmd, args });
    if (cmd === 'git' && args[0] === 'worktree' && args[1] === 'add') {
      fs.mkdirSync(args[4], { recursive: true });
    }
    if (cmd === 'git' && args[0] === 'rev-parse') return 'abc123sha';
    if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'create') return 'https://github.com/x/y/pull/10';
    return '';
  };

  const fakeWait = async () => true;
  const fakeFetchIssues = async () => {
    throw new Error('Network failure');
  };

  await assert.rejects(
    () => sonarGate(
      { job: 'myjob', name: 'foo.js', before: 'old', after: 'new', repoDir: '/fake/repo' },
      { run: fakeRun, wait: fakeWait, fetchIssues: fakeFetchIssues }
    ),
    /Network failure/
  );

  const closeCall = calls.find(c => c.cmd === 'gh' && c.args[0] === 'pr' && c.args[1] === 'close' && c.args[2] === '10');
  assert.ok(closeCall);
  const removeCall = calls.find(c => c.cmd === 'git' && c.args[0] === 'worktree' && c.args[1] === 'remove');
  assert.ok(removeCall);
});

test('sonarGate: worktree remove comes before pr close and local branch delete runs', async () => {
  const calls = [];
  const fakeRun = (cmd, args, cwd) => {
    calls.push({ cmd, args });
    if (cmd === 'git' && args[0] === 'worktree' && args[1] === 'add') {
      fs.mkdirSync(args[4], { recursive: true });
    }
    if (cmd === 'git' && args[0] === 'rev-parse') return 'abc123sha';
    if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'create') return 'https://github.com/x/y/pull/11';
    return '';
  };

  const fakeWait = async () => true;
  const fakeFetchIssues = async () => [];

  const result = await sonarGate(
    { job: 'myjob', name: 'foo.js', before: 'old', after: 'new', repoDir: '/fake/repo' },
    { run: fakeRun, wait: fakeWait, fetchIssues: fakeFetchIssues }
  );

  assert.equal(result.ok, true);

  const worktreeRemoveIdx = calls.findIndex(c => c.cmd === 'git' && c.args[0] === 'worktree' && c.args[1] === 'remove');
  const prCloseIdx = calls.findIndex(c => c.cmd === 'gh' && c.args[0] === 'pr' && c.args[1] === 'close');
  const branchDeleteIdx = calls.findIndex(c => c.cmd === 'git' && c.args[0] === 'branch' && c.args[1] === '-D');

  assert.ok(worktreeRemoveIdx !== -1);
  assert.ok(prCloseIdx !== -1);
  assert.ok(branchDeleteIdx !== -1);
  assert.ok(worktreeRemoveIdx < prCloseIdx);
  assert.ok(prCloseIdx < branchDeleteIdx);
});

