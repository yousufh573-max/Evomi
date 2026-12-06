import assert from "node:assert/strict";
import { after, test } from "node:test";
import { maxLoginAttempts, throttleKey } from "../src/auth/throttle.ts";
import { EvomiError } from "../src/provider/evomi-error.ts";
import { customer, envelope, seedProvisioned, seedSession, seedUser, testDeps, testPassword, type TestContext } from "./helpers/fakes.ts";
import { startApp, type TestApp } from "./helpers/http.ts";

const apps: TestApp[] = [];
after(() => Promise.all(apps.map((app) => app.close())));

const quiet = async <T>(run: () => Promise<T>) => {
  const original = { error: console.error, log: console.log };
  console.error = () => {};
  console.log = () => {};
  try { return await run(); } finally { Object.assign(console, original); }
};

async function setup(options: Parameters<typeof testDeps>[0] = {}) {
  const context = testDeps(options);
  const app = await startApp(context.deps);
  apps.push(app);
  const admin = seedUser(context.db, { email: "admin@example.com", role: "ADMIN" });
  const buyer = seedUser(context.db, { email: "buyer@example.com", fullName: "Alice Buyer" });
  const buyerId = String(buyer.id);
  return {
    ...context, app, buyerId, adminId: String(admin.id), cookie: seedSession(context, String(admin.id)),
    order: (data: Record<string, unknown> = {}) => String(context.db.seed("transaction", { userId: buyerId, amountGb: 5, status: "PENDING", method: "binance", ...data }).id),
  } as TestContext & { app: TestApp; buyerId: string; adminId: string; cookie: string; order: (data?: Record<string, unknown>) => string };
}

test("the transaction list matches the console contract and filters by public status", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const waiting = context.order();
  context.order({ status: "REVIEW_REQUIRED", failureCategory: "TRAFFIC_ALLOCATION" });
  const all = await context.app.get("/api/admin/transactions?page=1&limit=20", { cookie: context.cookie });
  assert.equal(all.status, 200);
  assert.equal((all.body.pagination as { total: number }).total, 2);
  const review = await context.app.get("/api/admin/transactions?page=1&limit=20&status=review_required", { cookie: context.cookie });
  const [entry] = review.body.transactions as Array<Record<string, unknown>>;
  assert.equal(entry.status, "review_required");
  assert.equal(entry.failureCategory, "TRAFFIC_ALLOCATION");
  assert.deepEqual(entry.user, { id: context.buyerId, email: "buyer@example.com", fullName: "Alice Buyer" });
  assert.deepEqual(entry.providerActions, []);
  const byId = await context.app.get(`/api/admin/transactions?page=1&limit=20&transactionId=${waiting}`, { cookie: context.cookie });
  assert.deepEqual((byId.body.transactions as Array<{ id: string }>).map((item) => item.id), [waiting]);
  assert.equal((await context.app.get("/api/admin/transactions?status=bogus", { cookie: context.cookie })).body.code, "INVALID_STATUS");
});

test("approve credits the transaction and returns it completed with its provider write", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId, { residentialMb: 1000 });
  const id = context.order();
  const response = await context.app.post(`/api/admin/transactions/${id}/approve`, { cookie: context.cookie, body: { adminNotes: "paid via bank" } });
  assert.equal(response.status, 200);
  const transaction = response.body.transaction as Record<string, unknown>;
  assert.equal(transaction.status, "completed");
  assert.equal(transaction.approvedBy, context.adminId);
  const [action] = transaction.providerActions as Array<Record<string, unknown>>;
  assert.equal(action.action, "BALANCE_ADD");
  assert.equal(action.status, "APPLIED");
  assert.equal(action.amountGB, 5);
  assert.equal(action.reconciliationJob, null);
  assert.equal((await context.app.post(`/api/admin/transactions/${id}/approve`, { cookie: context.cookie, body: {} })).body.code, "TRANSACTION_CHANGED");
});

test("reject is refused once traffic was sent, and otherwise needs a note", async () => {
  const context = await setup();
  const waiting = context.order();
  assert.equal((await context.app.post(`/api/admin/transactions/${waiting}/reject`, { cookie: context.cookie, body: {} })).body.code, "INVALID_ADMIN_NOTE");
  const rejected = await context.app.post(`/api/admin/transactions/${waiting}/reject`, { cookie: context.cookie, body: { adminNotes: "payment never arrived" } });
  assert.equal((rejected.body.transaction as { status: string }).status, "rejected");

  const credited = context.order({ status: "REVIEW_REQUIRED" });
  context.db.seed("providerAction", { userId: context.buyerId, idempotencyKey: `tx:${credited}:1`, amountMb: 5000, balanceBeforeMb: 0, status: "UNKNOWN", transactionId: credited });
  assert.equal((await context.app.post(`/api/admin/transactions/${credited}/reject`, { cookie: context.cookie, body: { adminNotes: "no" } })).body.code, "PROVIDER_WRITE_EXISTS");
});

test("provider retry needs a real note and only applies to failed transactions", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const waiting = context.order();
  assert.equal((await context.app.post(`/api/admin/transactions/${waiting}/provider-retry`, { cookie: context.cookie, body: { adminNotes: "short" } })).body.code, "INVALID_ADMIN_NOTE");
  assert.equal((await context.app.post(`/api/admin/transactions/${waiting}/provider-retry`, { cookie: context.cookie, body: { adminNotes: "retrying after outage" } })).body.code, "TRANSACTION_CHANGED");
  const failed = context.order({ status: "FAILED", fulfilAttempts: 1 });
  const retried = await context.app.post(`/api/admin/transactions/${failed}/provider-retry`, { cookie: context.cookie, body: { adminNotes: "retrying after outage" } });
  assert.equal((retried.body.transaction as { status: string }).status, "completed");
});

test("a correction settles an unresolved write and can never contradict the provider", async () => {
  const context = await setup();
  const account = seedProvisioned(context, context.buyerId, { residentialMb: 1000 });
  const id = context.order();
  context.evomi.changeBalance = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  await quiet(() => context.app.post(`/api/admin/transactions/${id}/approve`, { cookie: context.cookie, body: {} }));
  const path = `/api/admin/transactions/${id}/status`;
  const note = "checked the provider dashboard";

  assert.equal((await context.app.post(path, { cookie: context.cookie, body: { status: "completed", providerOutcome: "UNCHANGED", adminNotes: note } })).body.code, "PROVIDER_OUTCOME_REQUIRED");
  assert.equal((await context.app.post(path, { cookie: context.cookie, body: { status: "rejected", providerOutcome: "APPLIED", adminNotes: note } })).body.code, "INVALID_STATUS");
  assert.equal((await context.app.post(path, { cookie: context.cookie, body: { status: "completed", providerOutcome: "NOT_APPLIED", adminNotes: note } })).body.code, "INVALID_STATUS");

  context.evomi.getCustomer = async () => envelope(customer({ username: String(account.username) }, { balance: 1000, proxy_key: "k" }));
  const corrected = await context.app.post(path, { cookie: context.cookie, body: { status: "rejected", providerOutcome: "NOT_APPLIED", adminNotes: note } });
  assert.equal(corrected.status, 200);
  assert.equal((corrected.body.transaction as { status: string }).status, "rejected");
  assert.equal(context.db.rows("providerAction")[0].status, "NOT_APPLIED");
  assert.equal(context.db.rows("providerWriteLock").length, 0);
});

test("without a pending write, completed needs a landed credit and other statuses need none", async () => {
  const context = await setup();
  const noCredit = context.order({ status: "FAILED" });
  const path = (id: string) => `/api/admin/transactions/${id}/status`;
  const note = "bookkeeping correction";
  assert.equal((await context.app.post(path(noCredit), { cookie: context.cookie, body: { status: "completed", providerOutcome: "UNCHANGED", adminNotes: note } })).body.code, "NO_APPLIED_CREDIT");
  assert.equal((await context.app.post(path(noCredit), { cookie: context.cookie, body: { status: "cancelled", providerOutcome: "APPLIED", adminNotes: note } })).body.code, "INVALID_PROVIDER_OUTCOME");
  assert.equal((await context.app.post(path(noCredit), { cookie: context.cookie, body: { status: "cancelled", providerOutcome: "UNCHANGED", adminNotes: note } })).status, 200);

  const credited = context.order({ status: "REVIEW_REQUIRED" });
  context.db.seed("providerAction", { userId: context.buyerId, idempotencyKey: `tx:${credited}:1`, amountMb: 5000, balanceBeforeMb: 0, status: "APPLIED", balanceMb: 5000, transactionId: credited });
  assert.equal((await context.app.post(path(credited), { cookie: context.cookie, body: { status: "failed", providerOutcome: "UNCHANGED", adminNotes: note } })).body.code, "CREDIT_ALREADY_APPLIED");
  const completed = await context.app.post(path(credited), { cookie: context.cookie, body: { status: "completed", providerOutcome: "UNCHANGED", adminNotes: note } });
  assert.equal((completed.body.transaction as { status: string }).status, "completed");

  const waiting = context.order();
  assert.equal((await context.app.post(path(waiting), { cookie: context.cookie, body: { status: "cancelled", providerOutcome: "UNCHANGED", adminNotes: note } })).body.code, "TRANSACTION_NOT_CORRECTABLE");
});

test("sign-in activity is recorded without storing email addresses", async () => {
  const context = await setup();
  const login = (body: Record<string, unknown>, headers: Record<string, string> = {}) => context.app.post("/api/auth/login", { body, headers });
  await login({ email: "buyer@example.com", password: testPassword, timezone: "Europe/Berlin" });
  await login({ email: "buyer@example.com", password: "wrong password" });
  await login({ email: "ghost@example.com", password: "wrong password" });
  await login({ email: "buyer@example.com", password: testPassword }, { "x-opproxy-admin-login": "1" });
  context.db.seed("authThrottle", { key: throttleKey("127.0.0.1", "blocked@example.com"), attempts: maxLoginAttempts, resetAt: new Date("2030-01-01") });
  await login({ email: "blocked@example.com", password: "x" });
  await context.app.post("/api/auth/register", { body: { email: "new@example.com", password: "p".repeat(8), fullName: "New" } });

  const rows = context.db.rows("authActivity");
  assert.deepEqual(rows.map((row) => `${row.event}:${row.outcome}:${row.surface}`), [
    "LOGIN:SUCCESS:CUSTOMER", "LOGIN:INVALID_CREDENTIALS:CUSTOMER", "LOGIN:INVALID_CREDENTIALS:CUSTOMER",
    "LOGIN:ROLE_DENIED:ADMIN", "LOGIN:RATE_LIMITED:CUSTOMER", "REGISTER:SUCCESS:CUSTOMER",
  ]);
  assert.equal(rows[0].timezone, "Europe/Berlin");
  assert.equal(rows[1].emailFingerprint, rows[0].emailFingerprint, "the same address yields the same fingerprint");
  assert.notEqual(rows[2].emailFingerprint, rows[0].emailFingerprint);
  assert.equal(rows[2].userId, null);
  assert.equal(JSON.stringify(rows).includes("@example.com"), false, "no email address is stored");

  const listed = await context.app.get(`/api/admin/auth-activity?page=1&limit=20&userId=${context.buyerId}`, { cookie: context.cookie });
  const activity = listed.body.activity as Array<Record<string, unknown>>;
  assert.equal(activity.length, 3);
  assert.deepEqual(activity[0].user, { id: context.buyerId, email: "buyer@example.com", fullName: "Alice Buyer" });
});

test("a failure to record activity never blocks sign-in", async () => {
  const context = await setup();
  (context.deps.db.authActivity as unknown as { create: () => Promise<never> }).create = async () => { throw new Error("activity table unavailable"); };
  const response = await quiet(() => context.app.post("/api/auth/login", { body: { email: "buyer@example.com", password: testPassword } }));
  assert.equal(response.status, 200);
});
