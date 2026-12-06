import assert from "node:assert/strict";
import test from "node:test";
import { ADMIN_PATH_DEFAULT, adminPathFrom, isUnder } from "./adminPath.ts";

test("a configured admin path must be one lowercase segment", () => {
  assert.equal(adminPathFrom("/back-office-7f3k"), "/back-office-7f3k");
  assert.equal(adminPathFrom(" /desk/ "), "/desk");
  for (const bad of [undefined, "", "/", "desk", "/Desk", "/a/b", "/x", "/a_b", "/../x", "//evil.test"]) {
    assert.equal(adminPathFrom(bad), ADMIN_PATH_DEFAULT, String(bad));
  }
});

test("paths the site already uses are refused", () => {
  for (const taken of ["/app", "/operator", "/pricing", "/sign-in", "/api", "/maintenance"]) {
    assert.equal(adminPathFrom(taken), ADMIN_PATH_DEFAULT, taken);
  }
});

test("isUnder matches the path and its children only", () => {
  assert.equal(isUnder("/ops", "/ops"), true);
  assert.equal(isUnder("/ops/users", "/ops"), true);
  assert.equal(isUnder("/opsx", "/ops"), false);
});
