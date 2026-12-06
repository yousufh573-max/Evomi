import assert from "node:assert/strict";
import { after, test } from "node:test";
import { maxLoginAttempts, throttleKey } from "../src/auth/throttle.ts";
import { AUTH_ACTIVITY_RETENTION_MS, purgeExpired } from "../src/platform/housekeeping.ts";
import { seedSession, seedUser, testDeps, testPassword, type TestContext } from "./helpers/fakes.ts";
import { startApp, type TestApp } from "./helpers/http.ts";

const apps: TestApp[] = [];
after(() => Promise.all(apps.map((app) => app.close())));

async function setup(options: Parameters<typeof testDeps>[0] = {}): Promise<TestContext & { app: TestApp }> {
  const context = testDeps(options);
  const app = await startApp(context.deps);
  apps.push(app);
  return { ...context, app };
}

test("website maintenance closes the customer area, proxy data, and registration", async () => {
  const context = await setup();
  const customer = seedUser(context.db);
  const cookie = seedSession(context, String(customer.id));
  context.db.seed("platformSettings", { id: 1, websiteMaintenance: true });

  for (const [method, path] of [["GET", "/api/user/dashboard"], ["GET", "/api/proxy/countries"], ["GET", "/api/proxy/regions"], ["GET", "/api/proxy/continents"], ["GET", "/api/proxy/isps"], ["GET", "/api/user/gateway/usage-history"], ["POST", "/api/auth/register"]] as const) {
    const response = await context.app.request(method, path, { cookie, body: method === "POST" ? { email: "x@example.com", password: "p".repeat(8), fullName: "X" } : undefined });
    assert.equal(response.status, 503, path);
    assert.equal(response.body.code, "SITE_MAINTENANCE", path);
  }
  assert.equal(context.db.rows("user").length, 1, "registration must not create an account during maintenance");
  assert.equal(context.evomi.calls.length, 0);
  assert.equal((await context.app.get("/api/status/maintenance")).body.websiteMaintenance, true);
  assert.equal((await context.app.get("/api/health")).status, 200);
});

test("sign-in and the admin console stay open so maintenance can be turned off", async () => {
  const context = await setup();
  seedUser(context.db, { email: "admin@example.com", role: "ADMIN" });
  context.db.seed("platformSettings", { id: 1, websiteMaintenance: true });

  const login = await context.app.post("/api/auth/login", { body: { email: "admin@example.com", password: testPassword } });
  assert.equal(login.status, 200);
  const cookie = /^(opproxy_session=[^;]+)/u.exec(login.headers.get("set-cookie") ?? "")?.[1] ?? "";
  // Read once so "on" is cached; the test clock is frozen, so only invalidation can clear it.
  assert.equal((await context.app.get("/api/proxy/countries")).status, 503);
  const turnedOff = await context.app.put("/api/admin/settings/maintenance", { cookie, body: { websiteMaintenance: false, rechargeMaintenance: false } });
  assert.equal(turnedOff.status, 200);
  // The change applies on the very next request instead of waiting for the cache to expire.
  assert.equal((await context.app.get("/api/proxy/countries")).status, 200);
});

test("authentication failures use the standard error shape", async () => {
  const context = await setup();
  for (const options of [{}, { cookie: "opproxy_session=unknown" }]) {
    const response = await context.app.get("/api/user/dashboard", options);
    assert.equal(response.status, 401);
    assert.equal(response.body.code, "UNAUTHENTICATED");
    assert.equal(typeof response.body.requestId, "string");
    assert.equal(response.body.retryable, false);
  }
});

test("housekeeping removes only expired sessions, throttle windows, and old sign-in activity", async () => {
  const context = testDeps();
  const now = context.clock().getTime();
  context.db.seed("session", { userId: "u", tokenHash: "expired", expiresAt: new Date(now - 1) });
  context.db.seed("session", { userId: "u", tokenHash: "live", expiresAt: new Date(now + 60_000) });
  context.db.seed("authThrottle", { key: "old", attempts: 8, resetAt: new Date(now - 1) });
  context.db.seed("authThrottle", { key: "current", attempts: 2, resetAt: new Date(now + 60_000) });
  context.db.seed("authActivity", { emailFingerprint: "old", event: "LOGIN", outcome: "SUCCESS", surface: "CUSTOMER", ipAddress: "x", createdAt: new Date(now - AUTH_ACTIVITY_RETENTION_MS - 1) });
  context.db.seed("authActivity", { emailFingerprint: "recent", event: "LOGIN", outcome: "SUCCESS", surface: "CUSTOMER", ipAddress: "x", createdAt: new Date(now - AUTH_ACTIVITY_RETENTION_MS + 60_000) });
  assert.deepEqual(await purgeExpired(context.deps), { sessions: 1, throttles: 1, activity: 1, notifications: 0, proofs: 0 });
  assert.deepEqual(context.db.rows("session").map((row) => row.tokenHash), ["live"]);
  assert.deepEqual(context.db.rows("authThrottle").map((row) => row.key), ["current"]);
  assert.deepEqual(context.db.rows("authActivity").map((row) => row.emailFingerprint), ["recent"], "sign-in activity is kept for 90 days");
});

test("the login throttle sees the real client address only when proxy hops are configured", async () => {
  const blockedClient = "203.0.113.9";
  const seedBlock = (context: TestContext) => context.db.seed("authThrottle", { key: throttleKey(blockedClient, "buyer@example.com"), attempts: maxLoginAttempts, resetAt: new Date("2030-01-01") });
  const body = { email: "buyer@example.com", password: "wrong password" };
  const headers = { "X-Forwarded-For": blockedClient };

  const direct = await setup();
  seedBlock(direct);
  // Without trust, a client cannot choose its own address by sending a header.
  assert.equal((await direct.app.post("/api/auth/login", { body, headers })).status, 401);

  const proxied = await setup({ env: { TRUST_PROXY_HOPS: "1" } });
  seedBlock(proxied);
  assert.equal((await proxied.app.post("/api/auth/login", { body, headers })).status, 429);
});
