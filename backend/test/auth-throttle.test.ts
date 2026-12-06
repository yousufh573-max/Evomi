import assert from "node:assert/strict";
import { test } from "node:test";
import { clearLoginFailures, loginWindowMs, maxLoginAttempts, takeLoginAttempt, throttleKey } from "../src/auth/throttle.ts";
import { testDeps } from "./helpers/fakes.ts";

test("throttle keys are hashes that never contain the email or IP", () => {
  const key = throttleKey("203.0.113.9", "buyer@example.com");
  assert.match(key, /^[0-9a-f]{64}$/u);
  assert.equal(key, throttleKey("203.0.113.9", "buyer@example.com"));
  assert.notEqual(key, throttleKey("203.0.113.10", "buyer@example.com"));
  assert.notEqual(key, throttleKey("203.0.113.9", "other@example.com"));
});

test("login is blocked past the attempt limit and reopens when the window expires", async () => {
  const { deps, clock, db } = testDeps();
  const key = throttleKey("ip", "buyer@example.com");
  for (let attempt = 1; attempt <= maxLoginAttempts; attempt += 1) await takeLoginAttempt(deps, key);
  await assert.rejects(takeLoginAttempt(deps, key), { code: "LOGIN_RATE_LIMITED", status: 429 });
  assert.equal(JSON.stringify(db.rows("authThrottle")).includes("buyer@example.com"), false);

  clock.advance(loginWindowMs - 1);
  await assert.rejects(takeLoginAttempt(deps, key), { code: "LOGIN_RATE_LIMITED" });
  clock.advance(1);
  // The first attempt after expiry starts a fresh window rather than continuing the old count.
  await takeLoginAttempt(deps, key);
  assert.equal(db.rows("authThrottle")[0].attempts, 1);
});

test("a successful login clears the count", async () => {
  const { deps, db } = testDeps();
  const key = throttleKey("ip", "buyer@example.com");
  for (let attempt = 0; attempt < maxLoginAttempts; attempt += 1) await takeLoginAttempt(deps, key);
  await clearLoginFailures(deps, key);
  assert.equal(db.rows("authThrottle").length, 0);
  await takeLoginAttempt(deps, key);
});

test("parallel attempts are each counted before any password check", async () => {
  const { deps } = testDeps();
  const key = throttleKey("ip", "buyer@example.com");
  const results = await Promise.allSettled(Array.from({ length: maxLoginAttempts + 5 }, () => takeLoginAttempt(deps, key)));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, maxLoginAttempts);
});

test("other identities are not affected by one blocked key", async () => {
  const { deps } = testDeps();
  const blocked = throttleKey("ip", "a@example.com");
  for (let attempt = 0; attempt < maxLoginAttempts; attempt += 1) await takeLoginAttempt(deps, blocked);
  await assert.rejects(takeLoginAttempt(deps, blocked));
  await takeLoginAttempt(deps, throttleKey("ip", "b@example.com"));
});
