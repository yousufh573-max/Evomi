import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { maxLoginAttempts, throttleKey } from "../src/auth/throttle.ts";
import { createFulfilment } from "../src/billing/fulfilment.ts";
import { EvomiError } from "../src/provider/evomi-error.ts";
import { createReconciler } from "../src/provider/reconciliation.ts";
import { STALE_PENDING_MS } from "../src/provider/reconciliation-policy.ts";
import { createProviderService } from "../src/provider/service.ts";
import { customer, envelope, seedProvisioned, seedSession, seedUser, testDeps, type TestContext } from "./helpers/fakes.ts";
import { startApp, type TestApp } from "./helpers/http.ts";

// Regression tests for the Phase 2 review findings.

const apps: TestApp[] = [];
after(() => Promise.all(apps.map((app) => app.close())));

const quiet = async <T>(run: () => Promise<T>) => {
  const original = { error: console.error, log: console.log };
  console.error = () => {};
  console.log = () => {};
  try { return await run(); } finally { Object.assign(console, original); }
};

function setup(options: Parameters<typeof testDeps>[0] = {}) {
  const context = testDeps(options);
  const user = seedUser(context.db, { email: "buyer@example.com" });
  const admin = seedUser(context.db, { role: "ADMIN" });
  const provider = createProviderService(context.deps);
  const userId = String(user.id);
  return {
    ...context, userId, adminId: String(admin.id), provider, fulfilment: createFulfilment(context.deps, provider),
    order: (data: Record<string, unknown> = {}) => String(context.db.seed("transaction", { userId, amountGb: 2, status: "PENDING", method: "admin", ...data }).id),
    transaction: (id: string) => context.db.rows("transaction").find((row) => row.id === id)!,
  };
}
const approve = (context: ReturnType<typeof setup>, id: string, from: Array<"PENDING" | "FAILED"> = ["PENDING"]) =>
  context.fulfilment.fulfil(id, { from, provisionIfNeeded: false, actorId: context.adminId, notes: "" });

test("a provider write that may still be in flight cannot be settled", async () => {
  const context = setup();
  seedProvisioned(context, context.userId);
  const action = context.db.seed("providerAction", { userId: context.userId, idempotencyKey: "in-flight-1", amountMb: 1000, balanceBeforeMb: 1000, status: "PENDING" });
  context.db.seed("providerWriteLock", { userId: context.userId, actionId: action.id });
  await assert.rejects(context.provider.resolveProviderAction(String(action.id), "NOT_APPLIED", context.adminId, "looks unchanged"), { code: "WRITE_IN_FLIGHT" });
  context.clock.advance(STALE_PENDING_MS);
  assert.equal((await context.provider.resolveProviderAction(String(action.id), "NOT_APPLIED", context.adminId, "stale and unchanged")).status, "NOT_APPLIED");
});

test("a provider success outranks an earlier not-applied verdict and sends the payment to review", async () => {
  const context = setup();
  seedProvisioned(context, context.userId, { residentialMb: 1000 });
  const id = context.order();
  context.evomi.changeBalance = async (username) => {
    // An operator settles the write as not applied while the request is still in flight.
    const action = context.db.rows("providerAction")[0];
    action.status = "NOT_APPLIED";
    context.db.rows("providerWriteLock").length = 0;
    context.transaction(id).status = "FAILED";
    return envelope(customer({ username: String(username) }, { balance: 3000, proxy_key: "k" }));
  };
  await quiet(() => assert.rejects(approve(context, id), { code: "PROVIDER_REVIEW_REQUIRED" }));
  assert.equal(context.db.rows("providerAction")[0].status, "APPLIED", "the provider's confirmation is recorded");
  assert.equal(context.transaction(id).status, "REVIEW_REQUIRED", "the payment cannot be retried and credited twice");
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "PROVIDER_WRITE_LATE_SUCCESS"));
  await assert.rejects(approve(context, id, ["FAILED"]), { code: "TRANSACTION_CHANGED" });
});

test("a late result from an earlier attempt never overwrites a newer attempt", async () => {
  const context = setup();
  seedProvisioned(context, context.userId);
  const id = context.order();
  context.evomi.changeBalance = async (username) => {
    // Meanwhile the payment was settled and a second attempt claimed it.
    Object.assign(context.transaction(id), { status: "PROCESSING", fulfilAttempts: 2 });
    return envelope(customer({ username: String(username) }, { balance: 3000, proxy_key: "k" }));
  };
  await quiet(() => assert.rejects(approve(context, id), { code: "PROVIDER_REVIEW_REQUIRED" }));
  assert.equal(context.transaction(id).status, "PROCESSING", "attempt 2 still owns the transaction");
  assert.equal(context.transaction(id).fulfilAttempts, 2);
});

test("settling a write as applied completes a failed payment, and refuses one that cannot follow", async () => {
  const context = setup();
  const account = seedProvisioned(context, context.userId);
  context.evomi.getCustomer = async () => envelope(customer({ username: String(account.username) }, { balance: 3000, proxy_key: "k" }));
  const seedWrite = (transactionId: string) => {
    const action = context.db.seed("providerAction", { userId: context.userId, idempotencyKey: `tx:${transactionId}:1`, amountMb: 2000, balanceBeforeMb: 1000, status: "UNKNOWN", transactionId });
    context.db.seed("providerWriteLock", { userId: context.userId, actionId: action.id });
    return String(action.id);
  };

  const failed = context.order({ status: "FAILED" });
  await context.provider.resolveProviderAction(seedWrite(failed), "APPLIED", context.adminId, "provider shows the credit");
  assert.equal(context.transaction(failed).status, "APPROVED");
  assert.equal(context.transaction(failed).balanceBeforeMb, 1000);

  const rejected = context.order({ status: "REJECTED" });
  const actionId = seedWrite(rejected);
  await assert.rejects(context.provider.resolveProviderAction(actionId, "APPLIED", context.adminId, "provider shows the credit"), { code: "TRANSACTION_STATE_CONFLICT" });
  assert.equal(context.db.rows("providerAction").find((row) => row.id === actionId)!.status, "UNKNOWN", "the settlement rolled back");
  assert.equal(context.db.rows("providerWriteLock").length, 1);
});

test("the before-balance is read live, and an unreadable balance sends nothing", async () => {
  const context = setup();
  const account = seedProvisioned(context, context.userId, { residentialMb: 1000 });
  context.evomi.getCustomer = async () => envelope(customer({ username: String(account.username) }, { balance: 4000, proxy_key: "k" }));
  const id = context.order();
  const result = await approve(context, id);
  assert.equal(result.balanceBeforeMb, 4000, "a stale cache would have said 1000");
  assert.equal(context.db.rows("providerAction")[0].balanceBeforeMb, 4000);

  const unreadable = context.order();
  context.evomi.getCustomer = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  await quiet(() => assert.rejects(approve(context, unreadable), { code: "PROVIDER_BALANCE_UNAVAILABLE" }));
  assert.equal(context.transaction(unreadable).status, "FAILED", "nothing was sent, so a retry is safe");
  assert.equal(context.evomi.calls.filter((call) => call.method === "changeBalance").length, 1);
});

test("a transaction left in processing by a crash is flagged for review", async () => {
  const context = setup();
  seedProvisioned(context, context.userId);
  const id = context.order({ status: "PROCESSING" });
  const reconciler = createReconciler(context.deps);
  assert.equal(await reconciler.flagStuckTransactions(10), 0, "a fresh claim may still be running");
  context.clock.advance(STALE_PENDING_MS);
  await quiet(() => reconciler.runOnce());
  assert.equal(context.transaction(id).status, "REVIEW_REQUIRED");
});

async function startAdmin() {
  const context = testDeps();
  const app = await startApp(context.deps);
  apps.push(app);
  const admin = seedUser(context.db, { email: "admin@example.com", role: "ADMIN" });
  const buyer = seedUser(context.db, { email: "buyer@example.com" });
  return { ...context, app, buyerId: String(buyer.id), cookie: seedSession(context, String(admin.id)), customerCookie: seedSession(context, String(buyer.id), "customer-token") } as TestContext & { app: TestApp; buyerId: string; cookie: string; customerCookie: string };
}

test("manual credits cannot use the payment key namespace", async () => {
  const context = await startAdmin();
  seedProvisioned(context, context.buyerId);
  const response = await context.app.post(`/api/admin/users/${context.buyerId}/traffic/add`, { cookie: context.cookie, body: { amountGB: 1, idempotencyKey: "tx:abc:1", adminNotes: "manual" } });
  assert.equal(response.body.code, "INVALID_IDEMPOTENCY_KEY");
});

test("unknown transactions return 404 and failed approvals are still audited", async () => {
  const context = await startAdmin();
  assert.equal((await context.app.post("/api/admin/transactions/missing/reject", { cookie: context.cookie, body: { adminNotes: "no" } })).status, 404);
  seedProvisioned(context, context.buyerId);
  const id = String(context.db.seed("transaction", { userId: context.buyerId, amountGb: 1, status: "PENDING" }).id);
  context.evomi.changeBalance = async () => { throw new EvomiError("Evomi rejected the reseller API key.", 503, "EVOMI_AUTH_REJECTED", undefined, 401); };
  const response = await context.app.post(`/api/admin/transactions/${id}/approve`, { cookie: context.cookie, body: {} });
  assert.equal(response.status, 503);
  const audit = context.db.rows("auditLog").find((entry) => entry.action === "TRANSACTION_APPROVED");
  assert.ok(audit, "the failed approval is audited");
  assert.equal((audit!.metadata as { outcome: string }).outcome, "EVOMI_AUTH_REJECTED");
});

test("customers cannot reach the new admin routes, and cookie writes need the CSRF header", async () => {
  const context = await startAdmin();
  const id = String(context.db.seed("transaction", { userId: context.buyerId, amountGb: 1, status: "PENDING" }).id);
  for (const [method, path] of [["GET", "/api/admin/transactions"], ["GET", "/api/admin/auth-activity"], ["POST", `/api/admin/transactions/${id}/approve`], ["POST", `/api/admin/transactions/${id}/status`]] as const) {
    assert.equal((await context.app.request(method, path, { cookie: context.customerCookie, body: method === "POST" ? {} : undefined })).status, 403, path);
  }
  const noCsrf = await context.app.post(`/api/admin/transactions/${id}/approve`, { cookie: context.cookie, csrf: false, body: {} });
  assert.equal(noCsrf.body.code, "CSRF_REQUIRED");
  assert.equal(context.db.rows("transaction").find((row) => row.id === id)!.status, "PENDING");
});

test("a locked-out client is recorded once per throttle window, not once per request", async () => {
  const context = await startAdmin();
  context.db.seed("authThrottle", { key: throttleKey("127.0.0.1", "blocked@example.com"), attempts: maxLoginAttempts, resetAt: new Date("2030-01-01") });
  for (let attempt = 0; attempt < 5; attempt += 1) await context.app.post("/api/auth/login", { body: { email: "blocked@example.com", password: "x" } });
  assert.equal(context.db.rows("authActivity").filter((row) => row.outcome === "RATE_LIMITED").length, 1);
});

test("the console offers exactly the correction statuses the backend accepts", async () => {
  const rules = new URL("../../frontend/src/lib/adminRules.ts", import.meta.url).href;
  const { CORRECTION_TARGETS } = await import(rules) as { CORRECTION_TARGETS: readonly string[] };
  const offered = [...CORRECTION_TARGETS].sort();
  const routes = readFileSync(new URL("../src/billing/corrections.ts", import.meta.url), "utf8");
  const accepted = [...(/CORRECTION_TARGETS = new Set\(\[([^\]]+)\]\)/u.exec(routes)?.[1] ?? "").matchAll(/"([a-z_]+)"/gu)].map((match) => match[1]).sort();
  assert.ok(offered.length > 0 && accepted.length > 0);
  assert.deepEqual(offered, accepted);
});
