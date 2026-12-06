import assert from "node:assert/strict";
import test from "node:test";
import { resolveStoredCode } from "./locationCodes.ts";

const options = [
  { code: "north.west", name: "North-West" },
  { code: ".capaccio", name: " Capaccio" },
  { code: "new.york", name: "New York" },
  { code: "x", name: "A B" },
  { code: "a.b", name: "X" },
];

test("stored selections resolve to the current gateway code", () => {
  assert.equal(resolveStoredCode("north.west", options), "north.west");
  assert.equal(resolveStoredCode("north-west", options), "north.west", "an older name-derived code");
  assert.equal(resolveStoredCode("capaccio", options), ".capaccio", "a name with stray spaces");
  assert.equal(resolveStoredCode("New York", options), "new.york", "the name itself");
  assert.equal(resolveStoredCode("  NEW.YORK ", options), "new.york");
});

test("an exact code wins over another place's name, and unknown values resolve to nothing", () => {
  assert.equal(resolveStoredCode("x", options), "x");
  assert.equal(resolveStoredCode("atlantis", options), "");
  assert.equal(resolveStoredCode("  ", options), "");
  const twins = [{ code: "punjab.in", name: "Punjab" }, { code: "punjab.pk", name: "Punjab" }];
  assert.equal(resolveStoredCode("punjab", twins), "", "a shared name is not guessed");
  assert.equal(resolveStoredCode("punjab.pk", twins), "punjab.pk");
  const codeTwin = [{ code: "punjab", name: "Punjab" }, { code: "punjab.pk", name: "Punjab" }];
  assert.equal(resolveStoredCode("Punjab", codeTwin), "", "a shared name is refused even when it equals one code");
  assert.equal(resolveStoredCode("punjab", codeTwin), "punjab", "the exact code still selects it");
});

test("country codes match whatever case they were saved in", () => {
  const countries = [{ code: "AF", name: "Afghanistan" }, { code: "US", name: "United States" }];
  assert.equal(resolveStoredCode("us", countries), "US", "the default 'us' must not fall back to the first country");
  assert.equal(resolveStoredCode("US", countries), "US");
  assert.equal(resolveStoredCode("United States", countries), "US");
});

test("saved values are normalized exactly as the server normalizes typed input", () => {
  const places = [{ code: "los.angeles", name: "Los Angeles" }, { code: "são.paulo", name: "São Paulo" }];
  assert.equal(resolveStoredCode("Los  Angeles", places), "los.angeles", "collapsed whitespace");
  assert.equal(resolveStoredCode("Sa\u0303o Paulo", places), "são.paulo", "composed accents");
  assert.equal(resolveStoredCode("LOS.ANGELES", places), "los.angeles");
});
