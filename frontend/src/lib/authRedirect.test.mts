import assert from "node:assert/strict";
import test from "node:test";
import { buildAuthPath, getSafePostAuthPath } from "./authRedirect.ts";

test("after sign-in people return to the page they wanted inside the app", () => {
  for (const path of ["/app", "/app/billing?amountGB=20", "/app/history", "/app/usage#chart"]) {
    assert.equal(getSafePostAuthPath(path), path);
  }
});

test("anything outside the app falls back to the proxies page", () => {
  const attempts = [
    null, undefined, "", "/", "/ops", "/operator", "https://evil.example", "//evil.example/app",
    "/app\\..\\ops", "/\\evil.example", "/apps", "/app/../ops", "/app/%2e%2e/ops", "/app@evil.example",
    "javascript:alert(1)", "/dashboard",
  ];
  for (const attempt of attempts) {
    const result = getSafePostAuthPath(attempt);
    assert.ok(result === "/app" || result.startsWith("/app/"), `${String(attempt)} -> ${result}`);
    assert.equal(new URL(result, "https://site.test").origin, "https://site.test");
  }
});

test("sign-in links carry only a safe destination", () => {
  assert.equal(buildAuthPath("/sign-in", "/app/billing?amountGB=5"), "/sign-in?next=%2Fapp%2Fbilling%3FamountGB%3D5");
  assert.equal(buildAuthPath("/sign-up", "https://evil.example"), "/sign-up?next=%2Fapp");
});
