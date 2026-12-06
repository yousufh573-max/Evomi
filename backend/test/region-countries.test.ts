import assert from "node:assert/strict";
import test from "node:test";
import { regionCountries } from "../src/provider/region-countries.ts";

test("regions are tagged with the country their name belongs to", () => {
  assert.deepEqual(regionCountries({ id: "texas", name: "Texas" }), ["US"]);
  assert.deepEqual(regionCountries({ id: "western.cape", name: "Western Cape" }), ["ZA"]);
  assert.deepEqual(regionCountries({ id: "dhaka.division", name: "Dhaka Division" }), ["BD"], "administrative words are ignored");
  assert.deepEqual(regionCountries({ id: "departamento.de.montevideo", name: "Departamento De Montevideo" }), ["UY"]);
  assert.deepEqual(regionCountries({ id: "kharkivska.oblast", name: "Kharkivska Oblast" }), ["UA"], "hand-checked spellings");
});

test("a name several countries use keeps every country, and an unknown name none", () => {
  assert.deepEqual(regionCountries({ id: "punjab", name: "Punjab" }), ["IN", "PK"]);
  assert.deepEqual(regionCountries({ id: "nowhere.land", name: "Nowhere Land" }), []);
});
