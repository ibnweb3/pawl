import test from "node:test";
import assert from "node:assert/strict";
import { secondOpinion } from "../src/investigate.js";

test("secondOpinion: ok when useSonar false or gate ok", async () => {
  const job = { kind: "flaky", file: "foo.js" };
  const fakeGate = async () => ({ ok: true, pr: "1" });
  const fakeReview = async () => ({ risk: "low", concerns: ["minor style"] });

  // useSonar: false should never call gate
  let gateCalled = false;
  const countingGate = async () => { gateCalled = true; return { ok: true, pr: "1" }; };

  const res1 = await secondOpinion(
    { job, id: "flaky-foo", diffText: "diff", before: "old", after: "new", repoDir: "/repo" },
    { gate: countingGate, reviewer: fakeReview, useSonar: false }
  );
  assert.equal(gateCalled, false);
  assert.deepEqual(res1.reasons, []);

  // useSonar: true with ok gate
  const res2 = await secondOpinion(
    { job, id: "flaky-foo", diffText: "diff", before: "old", after: "new", repoDir: "/repo" },
    { gate: fakeGate, reviewer: fakeReview, useSonar: true }
  );
  assert.deepEqual(res2.reasons, []);
});

test("secondOpinion: new issues rejects (adds reason)", async () => {
  const job = { kind: "flaky", file: "foo.js" };
  const fakeGate = async () => ({ ok: false, pr: "2", introduced: [{ rule: "bug:foo" }] });
  const fakeReview = async () => ({ risk: "high", concerns: ["bad stuff"] });

  const res = await secondOpinion(
    { job, id: "flaky-foo", diffText: "diff", before: "old", after: "new", repoDir: "/repo" },
    { gate: fakeGate, reviewer: fakeReview, useSonar: true }
  );
  assert.ok(res.reasons.length > 0);
  assert.match(res.reasons[0], /SonarQube/);
});

test("secondOpinion: gate throwing rejects (fail closed)", async () => {
  const job = { kind: "flaky", file: "foo.js" };
  const fakeGate = async () => { throw new Error("API down"); };
  const fakeReview = async () => ({ risk: "low", concerns: [] });

  const res = await secondOpinion(
    { job, id: "flaky-foo", diffText: "diff", before: "old", after: "new", repoDir: "/repo" },
    { gate: fakeGate, reviewer: fakeReview, useSonar: true }
  );
  assert.equal(res.reasons.length, 1);
  assert.match(res.reasons[0], /SonarQube check could not run: API down/);
});

test("secondOpinion: reviewer saying high risk adds no reason", async () => {
  const job = { kind: "flaky", file: "foo.js" };
  const fakeGate = async () => ({ ok: true, pr: "3" });
  const fakeReview = async () => ({ risk: "high", concerns: ["very risky logic", "critical flaw"] });

  const res = await secondOpinion(
    { job, id: "flaky-foo", diffText: "diff", before: "old", after: "new", repoDir: "/repo" },
    { gate: fakeGate, reviewer: fakeReview, useSonar: true }
  );
  assert.deepEqual(res.reasons, []);
  assert.equal(res.evidence.review.risk, "high");
  assert.equal(res.evidence.review.concerns.length, 2);
});
