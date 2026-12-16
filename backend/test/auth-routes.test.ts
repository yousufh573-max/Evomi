import assert from "node:assert/strict";
import { after, test } from "node:test";
import { maxLoginAttempts, throttleKey } from "../src/auth/throttle.ts";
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

const sessionCookie = (response: { headers: Headers }) => /^(opproxy_session=[^;]+)/u.exec(response.headers.get("set-cookie") ?? "")?.[1] ?? "";

test("registration validates every field at its boundary", async () => {
  const { app, db } = await setup();
  const base = { email: "new@example.com", password: "p".repeat(8), fullName: "New Buyer" };
  const cases: Array<[Record<string, unknown>, string]> = [
    [{ email: `${"a".repeat(245)}@example.com` }, "INVALID_EMAIL"],
    [{ email: "no-at-sign" }, "INVALID_EMAIL"],
    [{ password: "p".repeat(7) }, "INVALID_PASSWORD"],
    [{ password: "p".repeat(129) }, "INVALID_PASSWORD"],
    [{ password: 12345678 }, "INVALID_PASSWORD"],
    [{ fullName: "   " }, "INVALID_NAME"],
    [{ fullName: "n".repeat(121) }, "INVALID_NAME"],
  ];
  for (const [change, code] of cases) {
    const response = await app.post("/api/auth/register", { body: { ...base, ...change } });
    assert.equal(response.status, 400, JSON.stringify(change));
    assert.equal(response.body.code, code);
  }
  assert.equal(db.rows("user").length, 0);
});

test("registration normalizes the email, creates a session, and rejects duplicates", async () => {
  const { app, db } = await setup();
  const response = await app.post("/api/auth/register", { body: { email: "  New@Example.COM ", password: "p".repeat(128), fullName: "  New Buyer  " } });
  assert.equal(response.status, 201);
  const user = response.body.user as Record<string, unknown>;
  assert.equal(user.email, "new@example.com");
  assert.equal(user.fullName, "New Buyer");
  assert.equal(user.role, "USER");
  assert.equal("passwordHash" in user, false);
  assert.notEqual(db.rows("user")[0].passwordHash, "p".repeat(128));

  const me = await app.get("/api/auth/me", { cookie: sessionCookie(response) });
  assert.equal(me.status, 200);
  assert.equal(me.body.email, "new@example.com");

  const duplicate = await app.post("/api/auth/register", { body: { email: "new@example.com", password: "p".repeat(8), fullName: "Again" } });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, "EMAIL_IN_USE");
});

test("login succeeds with the right password and records failures with the wrong one", async () => {
  const { app, db } = await setup();
  seedUser(db, { email: "buyer@example.com" });
  const wrong = await app.post("/api/auth/login", { body: { email: "buyer@example.com", password: "wrong password" } });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.code, "INVALID_CREDENTIALS");
  const unknown = await app.post("/api/auth/login", { body: { email: "nobody@example.com", password: testPassword } });
  assert.equal(unknown.body.code, "INVALID_CREDENTIALS");
  assert.equal(db.rows("authThrottle").length, 2);

  const ok = await app.post("/api/auth/login", { body: { email: " BUYER@example.com ", password: testPassword } });
  assert.equal(ok.status, 200);
  assert.ok(sessionCookie(ok));
  assert.equal(db.rows("authThrottle").length, 1, "only the successful identity's failures are cleared");
});

test("invalid login input is rejected before throttling or lookup", async () => {
  const { app, db } = await setup();
  const response = await app.post("/api/auth/login", { body: { email: "buyer@example.com" } });
  assert.equal(response.status, 400);
  assert.equal(response.body.code, "INVALID_INPUT");
  assert.equal(db.calls.length, 0);
});

test("a throttled login is refused before Turnstile and before checking the password", async () => {
  let turnstileCalls = 0;
  const { app, db } = await setup({
    env: { NODE_ENV: "production", TURNSTILE_SECRET_KEY: "secret" },
    fetch: (async () => { turnstileCalls += 1; return Response.json({ success: true, hostname: "localhost" }); }) as typeof fetch,
  });
  seedUser(db, { email: "buyer@example.com" });
  db.seed("authThrottle", { key: throttleKey("127.0.0.1", "buyer@example.com"), attempts: maxLoginAttempts, resetAt: new Date("2030-01-01") });
  const response = await app.post("/api/auth/login", { body: { email: "buyer@example.com", password: testPassword, turnstileToken: "t".repeat(20) } });
  assert.equal(response.status, 429);
  assert.equal(response.body.code, "LOGIN_RATE_LIMITED");
  assert.equal(turnstileCalls, 0);
  assert.equal(db.calls.includes("user.findUnique"), false);
});

test("production login and registration require a valid Turnstile token", async () => {
  const { app, db } = await setup({
    env: { NODE_ENV: "production", TURNSTILE_SECRET_KEY: "secret" },
    fetch: (async () => Response.json({ success: false })) as typeof fetch,
  });
  seedUser(db, { email: "buyer@example.com" });
  const missing = await app.post("/api/auth/login", { body: { email: "buyer@example.com", password: testPassword } });
  assert.equal(missing.body.code, "TURNSTILE_REQUIRED");
  const failed = await app.post("/api/auth/register", { body: { email: "new@example.com", password: "p".repeat(8), fullName: "New", turnstileToken: "t".repeat(20) } });
  assert.equal(failed.body.code, "TURNSTILE_FAILED");
  assert.equal(db.rows("user").length, 1);
});

test("administrator sign-in refuses customer accounts", async () => {
  const { app, db } = await setup();
  seedUser(db, { email: "buyer@example.com" });
  seedUser(db, { email: "admin@example.com", role: "ADMIN" });
  const headers = { "x-opproxy-admin-login": "1" };
  const customer = await app.post("/api/auth/login", { headers, body: { email: "buyer@example.com", password: testPassword } });
  assert.equal(customer.status, 403);
  assert.equal(customer.body.code, "FORBIDDEN");
  assert.equal(customer.headers.get("set-cookie"), null);
  assert.equal(db.rows("session").length, 0);
  const admin = await app.post("/api/auth/login", { headers, body: { email: "admin@example.com", password: testPassword } });
  assert.equal(admin.status, 200);
  assert.equal((admin.body.user as { role: string }).role, "ADMIN");
});

test("logout-all revokes every session for the user", async () => {
  const context = await setup();
  const user = seedUser(context.db);
  const cookie = seedSession(context, String(user.id), "first");
  const other = seedSession(context, String(user.id), "second");
  const response = await context.app.post("/api/auth/logout-all", { cookie });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("set-cookie") ?? "", /Max-Age=0/u);
  assert.equal((await context.app.get("/api/auth/me", { cookie })).status, 401);
  assert.equal((await context.app.get("/api/auth/me", { cookie: other })).status, 401);
});

test("a customer changes their password with the current one and stays signed in here only", async () => {
  const context = await setup();
  const { app, db } = context;
  const user = seedUser(db, { email: "buyer@example.com" });
  const cookie = seedSession(context, String(user.id));
  const other = seedSession(context, String(user.id), "other-browser");

  const short = await app.post("/api/auth/password", { cookie, body: { currentPassword: testPassword, newPassword: "short" } });
  assert.equal(short.body.code, "INVALID_PASSWORD");
  const same = await app.post("/api/auth/password", { cookie, body: { currentPassword: testPassword, newPassword: testPassword } });
  assert.equal(same.body.code, "SAME_PASSWORD");
  const wrong = await app.post("/api/auth/password", { cookie, body: { currentPassword: "not my password", newPassword: "brand new password" } });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.code, "WRONG_PASSWORD");

  const ok = await app.post("/api/auth/password", { cookie, body: { currentPassword: testPassword, newPassword: "brand new password" } });
  assert.equal(ok.status, 200);
  const fresh = sessionCookie(ok);
  assert.ok(fresh);
  assert.equal((await app.get("/api/auth/me", { cookie: fresh })).status, 200);
  assert.equal((await app.get("/api/auth/me", { cookie: other })).status, 401);
  assert.equal((await app.get("/api/auth/me", { cookie })).status, 401);
  const login = await app.post("/api/auth/login", { body: { email: "buyer@example.com", password: "brand new password" } });
  assert.equal(login.status, 200);
  assert.ok(db.rows("auditLog").some((row) => row.action === "USER_PASSWORD_CHANGED"));
});

test("two password changes at once: exactly one is saved, the other is refused", async () => {
  const context = await setup();
  const { app, db } = context;
  const user = seedUser(db, { email: "buyer@example.com" });
  const first = seedSession(context, String(user.id), "tab-one");
  const second = seedSession(context, String(user.id), "tab-two");
  const results = await Promise.all([
    app.post("/api/auth/password", { cookie: first, body: { currentPassword: testPassword, newPassword: "first new password" } }),
    app.post("/api/auth/password", { cookie: second, body: { currentPassword: testPassword, newPassword: "second new password" } }),
  ]);
  const saved = results.filter((r) => r.status === 200);
  assert.equal(saved.length, 1);
  const refused = results.find((r) => r.status !== 200)!;
  assert.ok([401, 409].includes(refused.status), `unexpected ${refused.status}`);
  const winner = results[0].status === 200 ? "first new password" : "second new password";
  const loser = winner === "first new password" ? "second new password" : "first new password";
  assert.equal((await app.post("/api/auth/login", { body: { email: "buyer@example.com", password: winner } })).status, 200);
  assert.equal((await app.post("/api/auth/login", { body: { email: "buyer@example.com", password: loser } })).status, 401);
  assert.equal(db.rows("auditLog").filter((row) => row.action === "USER_PASSWORD_CHANGED").length, 1);
});

test("administrators cannot change their password from the browser", async () => {
  const context = await setup();
  const admin = seedUser(context.db, { email: "admin@example.com", role: "ADMIN" });
  const cookie = seedSession(context, String(admin.id));
  const response = await context.app.post("/api/auth/password", { cookie, body: { currentPassword: testPassword, newPassword: "brand new password" } });
  assert.equal(response.status, 403);
  assert.equal(response.body.code, "CUSTOMER_ONLY");
});
