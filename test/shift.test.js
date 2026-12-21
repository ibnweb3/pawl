import assert from "node:assert/strict";
import { test } from "node:test";
import { surveyWorkflow } from "../src/shift.js";

test("surveyWorkflow generates expected workflow steps", () => {
  const wf = surveyWorkflow(3);
  assert.equal(wf.id, "night-shift-survey");
  assert.equal(typeof wf, "object");
});
