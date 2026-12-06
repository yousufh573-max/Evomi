import assert from "node:assert/strict";
import test from "node:test";
import { inputRules, numberRuleError, textRuleError } from "./inputRules.ts";

test("text rules explain what is missing before anything is sent", () => {
  assert.equal(textRuleError("Admin note", "   ", inputRules.adminNote), "Admin note is required.");
  assert.equal(textRuleError("Admin note", "ok", inputRules.adminNote), null);
  assert.equal(textRuleError("Investigation notes", "too short", inputRules.adminInvestigationNote), "Investigation notes needs at least 10 characters.");
  assert.equal(textRuleError("Admin note", "x".repeat(1001), inputRules.adminNote), "Admin note can be at most 1000 characters.");
});

test("number rules accept whole values in range only", () => {
  assert.equal(numberRuleError("Traffic to add", 5, inputRules.trafficAdjustment), null);
  for (const bad of [0, -5, 101, 2.5, Number.NaN]) {
    assert.equal(numberRuleError("Traffic to add", bad, inputRules.trafficAdjustment), "Traffic to add must be a whole number from 1 to 100.", String(bad));
  }
});

test("every rule has a hint to show in its tooltip", () => {
  for (const [name, rule] of Object.entries(inputRules)) assert.ok(rule.hint.length > 10, name);
});
