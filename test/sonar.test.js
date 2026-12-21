import test from 'node:test';
import assert from 'node:assert/strict';
import { compareIssues, fetchPrIssues, waitForAnalysis } from '../src/sonar.js';

test('compareIssues: introduced issue gives ok false', () => {
  const issues = [
    { rule: 'rule1', component: 'ibnweb3_pawl:candidates/job1/before/x.js' },
    { rule: 'rule1', component: 'ibnweb3_pawl:candidates/job1/after/x.js' },
    { rule: 'rule1', component: 'ibnweb3_pawl:candidates/job1/after/x.js' },
  ];
  const result = compareIssues(issues, 'job1');
  assert.equal(result.ok, false);
  assert.deepEqual(result.introduced, [
    { rule: 'rule1', before: 1, after: 2 }
  ]);
});

test('compareIssues: same or fewer issues gives ok true', () => {
  const issues = [
    { rule: 'rule1', component: 'ibnweb3_pawl:candidates/job1/before/x.js' },
    { rule: 'rule1', component: 'ibnweb3_pawl:candidates/job1/before/x.js' },
    { rule: 'rule1', component: 'ibnweb3_pawl:candidates/job1/after/x.js' },
  ];
  const result = compareIssues(issues, 'job1');
  assert.equal(result.ok, true);
  assert.deepEqual(result.introduced, []);
});

test('compareIssues: other jobs ignored', () => {
  const issues = [
    { rule: 'rule1', component: 'ibnweb3_pawl:candidates/job2/before/x.js' },
    { rule: 'rule1', component: 'ibnweb3_pawl:candidates/job2/after/x.js' },
    { rule: 'rule1', component: 'ibnweb3_pawl:candidates/job1/after/x.js' },
  ];
  const result = compareIssues(issues, 'job1');
  assert.equal(result.ok, false);
  assert.deepEqual(result.introduced, [
    { rule: 'rule1', before: 0, after: 1 }
  ]);
});

test('fetchPrIssues: HTTP error throws', async () => {
  const fakeFetch = async () => ({
    ok: false,
    status: 404
  });
  await assert.rejects(
    () => fetchPrIssues('123', { fetchImpl: fakeFetch }),
    /404/
  );
});

test('fetchPrIssues: throws if total exceeds issues length', async () => {
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ({
      issues: [{ rule: 'r1' }],
      paging: { total: 2 }
    })
  });
  await assert.rejects(
    () => fetchPrIssues('123', { fetchImpl: fakeFetch }),
    /Paging total/
  );
});

test('waitForAnalysis: true when commit sha matches', async () => {
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ({
      pullRequests: [
        { key: '123', commit: { sha: 'abc1234' } }
      ]
    })
  });
  const res = await waitForAnalysis('123', 'abc1234', { fetchImpl: fakeFetch, tries: 2, delayMs: 1 });
  assert.equal(res, true);
});

test('waitForAnalysis: false when tries exhausted or sha mismatch', async () => {
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ({
      pullRequests: [
        { key: '123', commit: { sha: 'wrongsha' } }
      ]
    })
  });
  const res = await waitForAnalysis('123', 'abc1234', { fetchImpl: fakeFetch, tries: 2, delayMs: 1 });
  assert.equal(res, false);
});
