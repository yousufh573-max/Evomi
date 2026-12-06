import assert from "node:assert/strict";
import { after, test } from "node:test";
import { cdkDisplayStatus, cdkKeys, cdkLookup, cdkSuffix, encryptCdkCode, generateCdkCode, normalizeCdkCode } from "../src/billing/cdk-codes.ts";
import { createCdkService } from "../src/billing/cdks.ts";
import { createCorrections } from "../src/billing/corrections.ts";
import { createFulfilment } from "../src/billing/fulfilment.ts";
import { FAILED_RETRY_MS, MAX_AUTOMATIC_ATTEMPTS } from "../src/billing/retry-policy.ts";
import { createProviderService } from "../src/provider/service.ts";
import { customer, envelope, seedProvisioned, seedSession, seedUser, testDeps, testEncryptionKey, type TestContext } from "./helpers/fakes.ts";
import { startApp, type TestApp } from "./helpers/http.ts";

// Regression tests for the Phase 3 review findings.

const apps: TestApp[] = [];
after(() => Promise.all(apps.map((app) => app.close())));
const keys = cdkKeys(testEncryptionKey);

const quiet = async <T>(run: () => Promise<T>) => {
  const original = { error: console.error, log: console.log };
  console.error = () => {};
  console.log = () => {};
  try { return await run(); } finally { Object.assign(console, original); }
};

function seedCode(context: TestContext, data: Record<string, unknown> = {}) {
  const batch = context.db.seed("cdkBatch", { amountGb: 2 });
  const plain = generateCdkCode(2);
  const normalized = normalizeCdkCode(plain);
  const row = context.db.seed("cdkCode", { batchId: batch.id, codeEncrypted: encryptCdkCode(normalized, keys), codeLookup: cdkLookup(normalized, keys), codeSuffix: cdkSuffix(normalized), ...data });
  return { plain, id: String(row.id), row };
}

async function setup(options: Parameters<typeof testDeps>[0] = {}) {
  const context = testDeps(options);
  const app = await startApp(context.deps);
  apps.push(app);
  const admin = seedUser(context.db, { role: "ADMIN" });
  const buyerId = String(seedUser(context.db, { email: "buyer@example.com" }).id);
  return { ...context, app, buyerId, cookie: seedSession(context, String(admin.id)), buyerCookie: seedSession(context, buyerId, "buyer") } as TestContext & { app: TestApp; buyerId: string; cookie: string; buyerCookie: string };
}

const redeem = (context: Awaited<ReturnType<typeof setup>>, code: string) =>
  context.app.post("/api/user/cdks/redeem", { cookie: context.buyerCookie, body: { code, turnstileToken: "token-value-123" } });

test("a redemption that stalled before any write can be failed and retried instead of only cancelled", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const transaction = context.db.seed("transaction", { userId: context.buyerId, amountGb: 2, method: "CDK", status: "REVIEW_REQUIRED", fulfilAttempts: 1, failureCategory: "TRAFFIC_ALLOCATION" });
  seedCode(context, { status: "CLAIMED", redeemerId: context.buyerId, transactionId: transaction.id });
  const toFailed = await context.app.post(`/api/admin/transactions/${transaction.id}/status`, { cookie: context.cookie, body: { status: "failed", providerOutcome: "UNCHANGED", adminNotes: "nothing reached the provider" } });
  assert.equal(toFailed.status, 200);
  const retried = await context.app.post(`/api/admin/transactions/${transaction.id}/provider-retry`, { cookie: context.cookie, body: { adminNotes: "retry after the crash" } });
  assert.equal(retried.status, 200);
  assert.equal(transaction.status, "APPROVED");
  assert.equal(context.evomi.calls.filter((call) => call.method === "changeBalance").length, 1);

  // Once something was sent, a code can only be completed or cancelled.
  const sent = context.db.seed("transaction", { userId: context.buyerId, amountGb: 2, method: "CDK", status: "REVIEW_REQUIRED" });
  context.db.seed("providerAction", { userId: context.buyerId, idempotencyKey: `tx:${sent.id}:1`, amountMb: 2000, balanceBeforeMb: 0, status: "APPLIED", transactionId: sent.id });
  const refused = await context.app.post(`/api/admin/transactions/${sent.id}/status`, { cookie: context.cookie, body: { status: "failed", providerOutcome: "UNCHANGED", adminNotes: "trying to fail it" } });
  assert.deepEqual([refused.status, refused.body.code], [400, "INVALID_STATUS"]);
});

test("a slow attempt whose transaction was flagged meanwhile sends nothing", async () => {
  const context = testDeps();
  const buyer = String(seedUser(context.db).id);
  seedProvisioned(context, buyer);
  const transaction = context.db.seed("transaction", { userId: buyer, amountGb: 1, status: "PENDING" });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  context.evomi.getCustomer = async (username) => { await gate; return envelope(customer({ username }, { balance: 1000, proxy_key: "k" })); };
  const provider = createProviderService(context.deps);
  const running = createFulfilment(context.deps, provider).fulfil(String(transaction.id), { from: ["PENDING"], provisionIfNeeded: false, actorId: buyer, notes: "" });
  await new Promise((resolve) => setTimeout(resolve, 10));
  // The stuck-transaction sweep flags it while the attempt waits in the provider queue.
  transaction.status = "REVIEW_REQUIRED";
  release();
  await quiet(() => assert.rejects(running, { code: "TRANSACTION_CHANGED" }));
  assert.equal(context.db.rows("providerAction").length, 0, "nothing was journaled");
  assert.equal(context.evomi.calls.filter((call) => call.method === "changeBalance").length, 0);
  assert.equal(transaction.status, "REVIEW_REQUIRED");
});

test("cancelling a code settles the write and the transaction in one step", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const transaction = context.db.seed("transaction", { userId: context.buyerId, amountGb: 2, method: "CDK", status: "REVIEW_REQUIRED", fulfilAttempts: 1 });
  const code = seedCode(context, { status: "CLAIMED", redeemerId: context.buyerId, transactionId: transaction.id });
  const action = context.db.seed("providerAction", { userId: context.buyerId, idempotencyKey: `tx:${transaction.id}:1`, amountMb: 2000, balanceBeforeMb: 1000, status: "UNKNOWN", transactionId: transaction.id });
  context.db.seed("providerWriteLock", { userId: context.buyerId, actionId: action.id });
  const calls = context.db.calls.length;
  const settled = await context.app.post(`/api/admin/cdks/${code.id}/resolve`, { cookie: context.cookie, body: { resolution: "CONFIRM_NOT_APPLIED", adminNotes: "balance did not change" } });
  assert.equal(settled.status, 200);
  assert.deepEqual([transaction.status, transaction.adminNotes, action.status], ["CANCELLED", "balance did not change", "NOT_APPLIED"]);
  assert.equal(context.db.calls.slice(calls).filter((call) => call === "transaction.updateMany").length, 1, "no separate follow-up update that could silently miss");
});

test("redemption is refused before the lookup while an earlier write is unsettled, and reveals nothing about the code", async () => {
  const context = await setup();
  const code = seedCode(context);
  seedProvisioned(context, context.buyerId);
  context.db.seed("providerWriteLock", { userId: context.buyerId, actionId: "earlier-write" });
  const unknown = await redeem(context, generateCdkCode(2));
  const busy = await redeem(context, code.plain);
  assert.deepEqual([unknown.status, unknown.body.code], [busy.status, busy.body.code], "a busy customer learns nothing about which codes exist");
  assert.equal(context.evomi.calls.length, 0, "no code reaches the provider before it is claimed");
  assert.deepEqual([busy.status, busy.body.code], [503, "RECHARGE_BUSY"]);
  assert.equal(code.row.status, "ACTIVE", "the code was not consumed");
  assert.equal(context.db.rows("transaction").length, 0);
});

test("redemptions that failed before reaching the provider are retried automatically, a few times", async () => {
  const context = testDeps();
  const buyer = String(seedUser(context.db).id);
  seedProvisioned(context, buyer);
  const provider = createProviderService(context.deps);
  const cdks = createCdkService(context.deps, createFulfilment(context.deps, provider), createCorrections(context.deps, provider));
  const old = new Date(context.clock().getTime() - FAILED_RETRY_MS);
  const failed = (data: Record<string, unknown>) => {
    const row = context.db.seed("transaction", { userId: buyer, amountGb: 1, method: "CDK", status: "FAILED", fulfilAttempts: 1, updatedAt: old, ...data });
    seedCode(context, { status: "CLAIMED", transactionId: row.id });
    return row;
  };
  const busy = failed({ failureCategory: "PROVIDER_UNAVAILABLE" });
  const recent = failed({ failureCategory: "PROVIDER_UNAVAILABLE", updatedAt: context.clock() });
  // An account setup that was still settling is retried too; the credit sets the account up if it is still missing.
  const settling = failed({ failureCategory: "ACCOUNT_PROVISIONING" });
  const exhausted = failed({ failureCategory: "TRAFFIC_ALLOCATION", fulfilAttempts: MAX_AUTOMATIC_ATTEMPTS });
  const codeless = context.db.seed("transaction", { userId: buyer, amountGb: 1, method: "CDK", status: "FAILED", failureCategory: "PROVIDER_UNAVAILABLE", fulfilAttempts: 1, updatedAt: old });
  const manual = context.db.seed("transaction", { userId: buyer, amountGb: 1, method: "manual", status: "FAILED", failureCategory: "PROVIDER_UNAVAILABLE", fulfilAttempts: 1, updatedAt: old });
  await cdks.resumeQueuedRedemptions();
  assert.deepEqual([busy, recent, settling, exhausted, codeless, manual].map((row) => row.status), ["APPROVED", "FAILED", "APPROVED", "FAILED", "FAILED", "FAILED"]);
  assert.ok(context.db.rows("providerAction").some((action) => action.idempotencyKey === `tx:${busy.id}:2`), "the retry uses its own attempt key");
});

test("a used coupon can always be disabled, even if list prices later fall below its floor", async () => {
  const context = await setup();
  const coupon = context.db.seed("coupon", { code: "OLDFLOOR", discountPercent: 10, minimumRateCents: 160 });
  const order = context.db.seed("transaction", { userId: context.buyerId, amountGb: 5 });
  context.db.seed("couponUsage", { couponId: coupon.id, userId: context.buyerId, transactionId: order.id, status: "CONSUMED", amountGb: 5, listAmountCents: 1, discountAmountCents: 1, payableAmountCents: 1 });
  const disabled = await context.app.request("PATCH", `/api/admin/coupons/${coupon.id}`, { cookie: context.cookie, body: { enabled: false } });
  assert.equal(disabled.status, 200);
  assert.equal(coupon.enabled, false);
});

test("admin dates must be ISO 8601 with a zone and within five years", async () => {
  const context = await setup();
  const now = context.clock().getTime();
  const base = { discountPercent: 20, minimumRateCents: 50, minTrafficGB: 1, maxTrafficGB: 100, perUserLimit: 1 };
  for (const endsAt of ["2030-01-01", "Jan 1 2030", "2030-01-01T00:00", new Date(now + 6 * 366 * 86_400_000).toISOString()]) {
    assert.equal((await context.app.post("/api/admin/coupons", { cookie: context.cookie, body: { ...base, endsAt } })).status, 400, endsAt);
    assert.equal((await context.app.post("/api/admin/cdk-batches", { cookie: context.cookie, body: { quantity: 1, amountGB: 1, expiresAt: endsAt } })).status, 400, endsAt);
  }
  const ok = new Date(now + 86_400_000).toISOString();
  assert.equal((await context.app.post("/api/admin/coupons", { cookie: context.cookie, body: { ...base, endsAt: ok } })).status, 201);
  assert.equal((await context.app.post("/api/admin/cdk-batches", { cookie: context.cookie, body: { quantity: 1, amountGB: 1, expiresAt: ok } })).status, 201);
});

test("sign-in challenges must have been issued for sign-in", async () => {
  let action = "cdk_redeem";
  const fetch = (async () => new Response(JSON.stringify({ success: true, hostname: "localhost", action }), { status: 200 })) as typeof globalThis.fetch;
  const context = await setup({ env: { TURNSTILE_DISABLED: "false", TURNSTILE_SECRET_KEY: "secret", FRONTEND_ORIGIN: "http://localhost:3002" }, fetch });
  const login = () => context.app.post("/api/auth/login", { body: { email: "buyer@example.com", password: "wrong password", turnstileToken: "token-value-123" } });
  assert.equal((await login()).body.code, "TURNSTILE_FAILED");
  for (action of ["login", "admin_login"]) assert.equal((await login()).body.code, "INVALID_CREDENTIALS", action);
  action = "login";
  const register = await context.app.post("/api/auth/register", { body: { email: "new@example.com", password: "long enough pw", fullName: "New", turnstileToken: "token-value-123" } });
  assert.equal(register.body.code, "TURNSTILE_FAILED");
});

test("a claimed code whose transaction is gone shows as redeemed, not processing forever", () => {
  assert.equal(cdkDisplayStatus({ status: "CLAIMED", expiresAt: null }, null, new Date()), "REDEEMED");
  assert.equal(cdkDisplayStatus({ status: "CLAIMED", expiresAt: null }, "PENDING", new Date()), "PROCESSING");
});
