import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, test } from "node:test";
import {
  createBinancePayClient, decimalAtoms, formatUsdtMills, isMatchingPayment, retryAfterMs, type BinancePayTransaction,
} from "../src/billing/binance-pay.ts";
import {
  AMOUNT_QUARANTINE_MS, allocateAmountMills, CLOSE_GIVE_UP_MS, createBinance, detectProofImageType, EXPIRY_GRACE_MS, FIRST_CHECK_DELAY_MS,
  PAID_RECOVERY_MS, parseProofImage, PAYMENT_LIFETIME_MS, PROOF_WINDOW_MS, SECOND_CHECK_DELAY_MS, TRANSIENT_RETRY_MS,
} from "../src/billing/binance-payments.ts";
import { createFulfilment } from "../src/billing/fulfilment.ts";
import { createProviderService } from "../src/provider/service.ts";
import { encryptWithKey, purposeKey } from "../src/secrets.ts";
import { seedProvisioned, seedSession, seedUser, testDeps, testEncryptionKey, type TestContext } from "./helpers/fakes.ts";
import { startApp, type TestApp } from "./helpers/http.ts";

const apps: TestApp[] = [];
after(() => Promise.all(apps.map((app) => app.close())));

const PAY_ID = "123456789";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

type FetchCall = { url: URL; headers: Record<string, string> };
type Fake = { history: BinancePayTransaction[] | (() => BinancePayTransaction[]); restrictions: Record<string, unknown>; status: number; headers: Record<string, string> };

/** A Binance stand-in that answers the two read-only endpoints and records every call. */
function fakeBinance() {
  const calls: FetchCall[] = [];
  const state: Fake = { history: [], restrictions: { enableReading: true, enableWithdrawals: false, enableSpotAndMarginTrading: false }, status: 200, headers: {} };
  const fetch: typeof globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, headers: init?.headers as Record<string, string> });
    if (state.status !== 200) return new Response(JSON.stringify({ code: -1, msg: "nope" }), { status: state.status, headers: state.headers });
    if (url.pathname === "/sapi/v1/account/apiRestrictions") return Response.json(state.restrictions);
    const history = typeof state.history === "function" ? state.history() : state.history;
    return Response.json({ code: "000000", message: "success", success: true, data: history });
  }) as typeof globalThis.fetch;
  return { calls, state, fetch };
}

function payment(amount: string, overrides: Partial<BinancePayTransaction> = {}, time = Date.parse("2026-10-18T12:00:30.000Z")): BinancePayTransaction {
  return { orderType: "PAY", transactionId: `T${Math.random().toString(36).slice(2, 12)}`, transactionTime: time, amount, currency: "USDT", receiverInfo: { binanceId: PAY_ID }, ...overrides };
}

async function setup(options: { env?: NodeJS.ProcessEnv; settings?: boolean } = {}) {
  const binance = fakeBinance();
  const context = testDeps({ env: options.env, fetch: binance.fetch });
  const key = purposeKey(testEncryptionKey, "binance-credentials");
  if (options.settings !== false) {
    context.db.seed("binanceSettings", { id: 1, enabled: true, payId: PAY_ID, apiKeyEncrypted: encryptWithKey("read-key", key), apiSecretEncrypted: encryptWithKey("read-secret", key) });
  }
  const provider = createProviderService(context.deps);
  const service = createBinance(context.deps, createFulfilment(context.deps, provider));
  const admin = seedUser(context.db, { email: "admin@example.com", role: "ADMIN" });
  const buyer = seedUser(context.db, { email: "buyer@example.com" });
  return {
    ...context, binance, service, payments: service.payments,
    adminId: String(admin.id), buyerId: String(buyer.id),
    paymentRow: (id: string) => context.db.rows("binancePayment").find((row) => row.id === id)!,
    transactionRow: (id: string) => context.db.rows("transaction").find((row) => row.id === id)!,
  };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function app(context: TestContext) {
  const started = await startApp(context.deps);
  apps.push(started);
  return started;
}

/** Opens an order and says it was paid; the first check is then due. */
async function openAndClaimPaid(context: Setup, userId = context.buyerId, amountGb = 10) {
  const created = await context.payments.create(userId, amountGb, undefined);
  await context.payments.markPaid(userId, created.id);
  context.clock.advance(FIRST_CHECK_DELAY_MS);
  return created;
}

const changeBalanceCalls = (context: Setup) => context.evomi.calls.filter((call) => call.method === "changeBalance").length;

test("amounts are exact, unique within 99 thousandths, and parsed without floating point", () => {
  assert.equal(allocateAmountMills(1850, []), 18500);
  assert.equal(allocateAmountMills(1850, [18500, 18501]), 18502);
  assert.equal(allocateAmountMills(1850, Array.from({ length: 100 }, (_, index) => 18500 + index)), null);
  assert.equal(formatUsdtMills(18500), "18.5");
  assert.equal(formatUsdtMills(18501), "18.501");
  assert.equal(formatUsdtMills(1000), "1");
  assert.equal(decimalAtoms("18.501"), decimalAtoms("18.50100000"));
  assert.throws(() => decimalAtoms("-1"));
  assert.throws(() => decimalAtoms("1.000000001"));
  assert.equal(retryAfterMs("7", 0), 7000);
  assert.equal(retryAfterMs(null, 0), 60_000);
});

test("only an incoming USDT payment of the exact amount to our Pay ID inside the order window matches", () => {
  const createdAt = new Date("2026-10-18T12:00:00.000Z");
  const expected = { amountUsdt: "18.501", payId: PAY_ID, createdAt, expiresAt: new Date(createdAt.getTime() + 15 * 60_000) };
  assert.ok(isMatchingPayment(payment("18.501"), expected));
  assert.ok(isMatchingPayment(payment("18.50100000", { orderType: "C2C" }), expected));
  assert.ok(isMatchingPayment(payment("18.501", { receiverInfo: { binanceId: "1", accountId: PAY_ID } }), expected), "the Pay ID may be reported as accountId");
  for (const item of [
    payment("18.5"), payment("18.502"), payment("-18.501"), payment("18.501", { currency: "USDC" }),
    payment("18.501", { orderType: "PAY_REFUND" }), payment("18.501", { receiverInfo: { binanceId: "999" } }),
    payment("18.501", { transactionId: undefined }),
    payment("18.501", {}, createdAt.getTime() - 61_000), payment("18.501", {}, expected.expiresAt.getTime() + 61_000),
  ]) assert.equal(isMatchingPayment(item, expected), false, JSON.stringify(item));
});

test("screenshots are recognised by their bytes and must match the declared type", () => {
  assert.equal(detectProofImageType(PNG), "image/png");
  assert.equal(detectProofImageType(Buffer.from([0xff, 0xd8, 0xff, 0])), "image/jpeg");
  assert.equal(detectProofImageType(Buffer.from("RIFF0000WEBPxxxx")), "image/webp");
  assert.equal(detectProofImageType(Buffer.from("<svg></svg>")), null);
  assert.equal(parseProofImage(PNG, "image/png; charset=binary").mimeType, "image/png");
  assert.throws(() => parseProofImage(PNG, "image/jpeg"), { code: "INVALID_PROOF_IMAGE" });
  assert.throws(() => parseProofImage(undefined, "image/png"), { code: "INVALID_PROOF_IMAGE" });
  assert.throws(() => parseProofImage(Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), "image/png"), { code: "PROOF_TOO_LARGE" });
});

test("the Binance client signs read-only GET requests and backs off after a rate limit", async () => {
  const binance = fakeBinance();
  const context = testDeps({ fetch: binance.fetch });
  const client = createBinancePayClient(context.deps);
  await client.payHistory({ apiKey: "k", apiSecret: "s" }, 1, 2);
  const [call] = binance.calls;
  assert.equal(call.url.origin, "https://api.binance.com");
  assert.equal(call.url.pathname, "/sapi/v1/pay/transactions");
  assert.equal(call.headers["X-MBX-APIKEY"], "k");
  const signature = call.url.searchParams.get("signature");
  const unsigned = new URLSearchParams(call.url.search);
  unsigned.delete("signature");
  assert.equal(signature, createHmac("sha256", "s").update(unsigned.toString()).digest("hex"));

  binance.state.status = 429;
  binance.state.headers = { "retry-after": "30" };
  await assert.rejects(client.payHistory({ apiKey: "k", apiSecret: "s" }, 1, 2), { code: "BINANCE_RATE_LIMITED" });
  binance.state.status = 200;
  await assert.rejects(client.payHistory({ apiKey: "k", apiSecret: "s" }, 1, 2), { code: "BINANCE_RATE_LIMITED" });
  assert.equal(binance.calls.length, 2, "no call is made while cooling down");
  context.clock.advance(30_000);
  await client.payHistory({ apiKey: "k", apiSecret: "s" }, 1, 2);
  assert.equal(binance.calls.length, 3);
});

test("settings accept only a read-only key, store it encrypted, and never return it", async () => {
  const context = await setup({ settings: false });
  const { settings } = context.service;
  context.binance.state.restrictions = { enableReading: true, enableWithdrawals: true };
  await assert.rejects(settings.update({ enabled: true, payId: PAY_ID, apiKey: "live-key-1", apiSecret: "live-secret-1" }, context.adminId), { code: "BINANCE_KEY_NOT_READ_ONLY" });
  context.binance.state.restrictions = { enableReading: true, enableSpotAndMarginTrading: true };
  await assert.rejects(settings.update({ enabled: true, payId: PAY_ID, apiKey: "live-key-1", apiSecret: "live-secret-1" }, context.adminId), { code: "BINANCE_KEY_NOT_READ_ONLY" });
  assert.equal(context.db.rows("binanceSettings").length, 0, "nothing is saved for a refused key");

  await assert.rejects(settings.update({ enabled: true, payId: "", apiKey: "live-key-1", apiSecret: "live-secret-1" }, context.adminId), { code: "BINANCE_SETTINGS_INCOMPLETE" });
  await assert.rejects(settings.update({ enabled: false, payId: PAY_ID, apiKey: "live-key-1" }, context.adminId), { code: "INVALID_BINANCE_SETTINGS" });

  context.binance.state.restrictions = { enableReading: true, enableWithdrawals: false, enableFixReadOnly: true };
  const saved = await settings.update({ enabled: true, payId: PAY_ID, apiKey: "live-key-1", apiSecret: "live-secret-1" }, context.adminId);
  assert.deepEqual({ ...saved, updatedAt: null }, { enabled: true, payId: PAY_ID, apiCredentialsConfigured: true, updatedAt: null });
  const row = context.db.rows("binanceSettings")[0];
  assert.equal(JSON.stringify(row).includes("live-key-1") || JSON.stringify(row).includes("live-secret-1"), false);
  assert.deepEqual((await settings.runtime()).credentials, { apiKey: "live-key-1", apiSecret: "live-secret-1" });
  const audit = context.db.rows("auditLog").find((entry) => entry.action === "BINANCE_SETTINGS_UPDATED")!;
  assert.equal(JSON.stringify(audit).includes("live-"), false, "the audit log never holds credentials");

  // Changing only the Pay ID keeps the stored key without calling Binance again.
  const calls = context.binance.calls.length;
  await settings.update({ enabled: true, payId: "987654321" }, context.adminId);
  assert.equal(context.binance.calls.length, calls);
  assert.equal((await settings.runtime()).credentials.apiKey, "live-key-1");

  await context.payments.create(context.buyerId, 5, undefined);
  await assert.rejects(settings.update({ enabled: true, payId: "111111111" }, context.adminId), { code: "BINANCE_PAYMENTS_OPEN" });
  await assert.rejects(settings.update({ enabled: true, payId: "987654321", apiKey: "live-key-2", apiSecret: "live-secret-2" }, context.adminId), { code: "BINANCE_PAYMENTS_OPEN" });
  const off = await settings.update({ enabled: false, payId: "987654321", clearCredentials: true }, context.adminId);
  assert.deepEqual([off.enabled, off.apiCredentialsConfigured], [false, false], "an operator can always switch Binance off and remove the key");
});

test("an order gets a unique exact amount and a PENDING Binance transaction; one open order per customer", async () => {
  const context = await setup();
  const other = String(seedUser(context.db).id);
  const first = await context.payments.create(context.buyerId, 10, undefined);
  assert.equal(first.exactAmountUsdt, "10");
  assert.equal(first.payId, PAY_ID);
  assert.equal(first.status, "AWAITING_PAYMENT");
  assert.equal(first.transactionStatus, "waiting_payment");
  const transaction = context.transactionRow(first.transactionId);
  assert.equal(transaction.method, "BINANCE_PAY");
  assert.equal(transaction.amountGb, 10);
  await assert.rejects(context.payments.create(context.buyerId, 5, undefined), { code: "PAYMENT_ALREADY_OPEN" });
  const second = await context.payments.create(other, 10, undefined);
  assert.equal(second.exactAmountUsdt, "10.001", "the same price gets the next free amount");
  assert.equal(context.db.rows("transaction").length, 2, "the refused order left no transaction behind");
});

test("nothing is opened when credits are switched off or Binance Pay is disabled", async () => {
  const off = await setup({ env: { EVOMI_WRITES_ENABLED: "false", EVOMI_BALANCE_UNIT_CONFIRMED: "false" } });
  await assert.rejects(off.payments.create(off.buyerId, 10, undefined), { code: "RECHARGE_UNAVAILABLE" });
  const disabled = await setup({ settings: false });
  await assert.rejects(disabled.payments.create(disabled.buyerId, 10, undefined), { code: "BINANCE_UNAVAILABLE" });
  for (const context of [off, disabled]) assert.equal(context.db.rows("transaction").length, 0);
});

test("a closed order's amount stays unused for 15 minutes", async () => {
  const context = await setup();
  const other = String(seedUser(context.db).id);
  const first = await context.payments.create(context.buyerId, 10, undefined);
  await context.payments.cancel(context.buyerId, first.id);
  assert.equal((await context.payments.create(other, 10, undefined)).exactAmountUsdt, "10.001");
  await context.payments.cancel(other, context.db.rows("binancePayment").find((row) => row.userId === other)!.id as string);
  // A cancelled order could still be paid until it would have expired, so the quarantine runs from then.
  context.clock.advance(PAYMENT_LIFETIME_MS);
  assert.equal((await context.payments.create(context.buyerId, 10, undefined)).exactAmountUsdt, "10.002");
  await context.payments.cancel(context.buyerId, context.db.rows("binancePayment").find((row) => row.status === "AWAITING_PAYMENT")!.id as string);
  context.clock.advance(AMOUNT_QUARANTINE_MS + 1);
  const reused = await context.payments.create(other, 10, undefined);
  assert.equal(reused.exactAmountUsdt, "10");
});

test("a coupon is reserved with the order, released when it is cancelled, and priced on the server", async () => {
  const context = await setup();
  context.db.seed("coupon", { code: "SAVE10", discountPercent: 10, minimumRateCents: 50, perUserLimit: 1 });
  const created = await context.payments.create(context.buyerId, 10, "save10");
  assert.equal(created.baseAmountUsd, "9.00");
  assert.equal(created.exactAmountUsdt, "9");
  assert.deepEqual(created.coupon, { code: "SAVE10", discountPercent: 10, minimumRateUsd: "0.50" });
  assert.equal(context.db.rows("couponUsage")[0].status, "RESERVED");
  await context.payments.cancel(context.buyerId, created.id);
  assert.equal(context.db.rows("couponUsage")[0].status, "RELEASED");
  await assert.rejects(context.payments.create(context.buyerId, 10, "NOPE"), { code: "COUPON_UNAVAILABLE" });
  assert.equal(context.db.rows("transaction").filter((row) => row.status === "PENDING").length, 0, "a refused coupon leaves no order");
});

test("an exact match settles the order once and credits it through fulfilment", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  context.db.seed("coupon", { code: "SAVE10", discountPercent: 10, minimumRateCents: 50 });
  const created = await context.payments.create(context.buyerId, 10, "SAVE10");
  await context.payments.markPaid(context.buyerId, created.id);
  context.binance.state.history = [payment("9", { transactionId: "BINANCE-TX-1" })];

  assert.equal((await context.payments.runOnce()).checked, 0, "nothing is checked before the first check is due");
  context.clock.advance(FIRST_CHECK_DELAY_MS);
  await context.payments.runOnce();
  const row = context.paymentRow(created.id);
  assert.equal(row.status, "PAID");
  assert.equal(row.providerTransactionId, "BINANCE-TX-1");
  assert.equal(row.activeUserKey, null);
  assert.equal(row.activeAmountKey, null);
  assert.equal(context.db.rows("couponUsage")[0].status, "CONSUMED");
  const transaction = context.transactionRow(created.transactionId);
  assert.equal(transaction.status, "APPROVED");
  assert.equal(transaction.approvedById, "BINANCE_PAY");
  assert.equal(changeBalanceCalls(context), 1);

  context.clock.advance(PAID_RECOVERY_MS * 2);
  await context.payments.runOnce();
  await context.payments.runOnce();
  assert.equal(changeBalanceCalls(context), 1, "a settled order is never credited again");
  assert.equal((await context.payments.get(context.buyerId, created.id)).transactionStatus, "completed");
});

test("two misses ask for proof; proof goes to review; a recheck that misses returns to review", async () => {
  const context = await setup();
  const created = await openAndClaimPaid(context);
  await context.payments.runOnce();
  assert.equal(context.paymentRow(created.id).checkAttempt, 1);
  assert.equal(context.paymentRow(created.id).status, "CHECKING");
  context.clock.advance(SECOND_CHECK_DELAY_MS);
  await context.payments.runOnce();
  assert.equal(context.paymentRow(created.id).status, "PROOF_REQUIRED");

  await assert.rejects(context.payments.submitTransactionProof(context.buyerId, created.id, "bad id!"), { code: "INVALID_PROOF" });
  const reviewed = await context.payments.submitTransactionProof(context.buyerId, created.id, "BINANCE-TX-77");
  assert.equal(reviewed.status, "REVIEW_REQUIRED");
  assert.equal(reviewed.proofTransactionId, "BINANCE-TX-77");
  assert.equal(reviewed.reviewReason, null, "internal notes are not shown to the customer");
  assert.equal(context.transactionRow(created.transactionId).status, "REVIEW_REQUIRED");
  await assert.rejects(context.payments.submitTransactionProof(context.buyerId, created.id, "BINANCE-TX-78"), { code: "PROOF_NOT_REQUESTED" });

  await context.payments.recheck(created.id, context.adminId);
  await context.payments.runOnce();
  assert.equal(context.paymentRow(created.id).status, "REVIEW_REQUIRED", "an operator's recheck never sends the order back to the customer");
  await assert.rejects(context.payments.recheck(created.id + "x", context.adminId), { code: "PAYMENT_NOT_IN_REVIEW" });
});

test("orders expire unpaid or without proof after one final check, cancelling the transaction and freeing the amount", async () => {
  const context = await setup();
  const unpaid = await context.payments.create(context.buyerId, 10, undefined);
  context.clock.advance(PAYMENT_LIFETIME_MS);
  await assert.rejects(context.payments.markPaid(context.buyerId, unpaid.id), { code: "PAYMENT_EXPIRED" });
  assert.equal(context.paymentRow(unpaid.id).status, "AWAITING_PAYMENT", "the final check decides, not the click");
  await assert.rejects(context.payments.cancel(context.buyerId, unpaid.id), { code: "PAYMENT_NOT_CANCELLABLE" });
  await context.payments.runOnce();
  assert.equal(context.paymentRow(unpaid.id).status, "AWAITING_PAYMENT", "the final check waits for Binance's history to catch up");
  context.clock.advance(EXPIRY_GRACE_MS);
  assert.equal((await context.payments.runOnce()).expired, 1);
  assert.equal(context.paymentRow(unpaid.id).status, "EXPIRED");
  assert.equal(context.transactionRow(unpaid.transactionId).status, "CANCELLED");
  assert.equal(context.binance.calls.length, 1, "the order was checked once before it closed");

  const silent = await openAndClaimPaid(context);
  await context.payments.runOnce();
  context.clock.advance(SECOND_CHECK_DELAY_MS);
  await context.payments.runOnce();
  context.clock.advance(PROOF_WINDOW_MS);
  await assert.rejects(context.payments.submitTransactionProof(context.buyerId, silent.id, "BINANCE-TX-1"), { code: "PROOF_WINDOW_CLOSED" });
  assert.equal((await context.payments.runOnce()).expired, 1);
  const row = context.paymentRow(silent.id);
  assert.equal(row.status, "EXPIRED");
  assert.equal(row.activeUserKey, null);
  assert.equal(context.transactionRow(silent.transactionId).status, "CANCELLED");
  assert.equal(await context.payments.active(context.buyerId), null);
});

test("a customer who paid but never said so is found by the final check", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const created = await context.payments.create(context.buyerId, 10, undefined);
  context.binance.state.history = [payment("10", { transactionId: "QUIET-TX-1" }, context.clock().getTime() + 14 * 60_000)];
  context.clock.advance(PAYMENT_LIFETIME_MS + EXPIRY_GRACE_MS);
  await context.payments.runOnce();
  assert.equal(context.paymentRow(created.id).status, "PAID");
  assert.equal(context.transactionRow(created.transactionId).status, "APPROVED");
  assert.equal(changeBalanceCalls(context), 1);
});

test("an outage postpones an order's close instead of expiring it, but not forever", async () => {
  const context = await setup();
  const created = await context.payments.create(context.buyerId, 10, undefined);
  context.binance.state.status = 503;
  context.clock.advance(PAYMENT_LIFETIME_MS + EXPIRY_GRACE_MS);
  await context.payments.runOnce();
  assert.equal(context.paymentRow(created.id).status, "AWAITING_PAYMENT");
  context.clock.advance(CLOSE_GIVE_UP_MS);
  await context.payments.runOnce();
  assert.equal(context.paymentRow(created.id).status, "EXPIRED");
});

test("ambiguous, incomplete, or failed history checks never settle an order", async () => {
  const context = await setup();
  const created = await openAndClaimPaid(context);
  context.binance.state.history = [payment("10"), payment("10")];
  await context.payments.runOnce();
  assert.equal(context.paymentRow(created.id).status, "CHECKING");
  assert.match(String(context.paymentRow(created.id).reviewReason), /More than one/u);

  context.clock.advance(SECOND_CHECK_DELAY_MS);
  context.binance.state.history = Array.from({ length: 100 }, () => payment("1"));
  await context.payments.runOnce();
  assert.equal(context.paymentRow(created.id).status, "PROOF_REQUIRED");
  assert.match(String(context.paymentRow(created.id).reviewReason), /result limit/u);

  // A Binance outage is retried while the order's window is open; it is not a miss.
  const other = String(seedUser(context.db).id);
  const second = await openAndClaimPaid(context, other, 5);
  context.binance.state.status = 500;
  await context.payments.runOnce();
  assert.equal(context.paymentRow(second.id).checkAttempt, 0, "an outage is not a miss");
  assert.equal((context.paymentRow(second.id).nextCheckAt as Date).getTime(), context.clock().getTime() + TRANSIENT_RETRY_MS);
  // A refused key is not an outage.
  context.binance.state.status = 401;
  context.clock.advance(TRANSIENT_RETRY_MS);
  await context.payments.runOnce();
  assert.equal(context.paymentRow(second.id).checkAttempt, 1);
  assert.equal(changeBalanceCalls(context), 0);
});

test("a rate-limited check is not counted as a miss", async () => {
  const context = await setup();
  const created = await openAndClaimPaid(context);
  context.binance.state.status = 429;
  await context.payments.runOnce();
  assert.equal(context.paymentRow(created.id).checkAttempt, 0);
});

test("a Binance transaction already used by another order never settles a second one", async () => {
  const context = await setup();
  const created = await openAndClaimPaid(context);
  context.db.seed("binancePayment", {
    transactionId: String(context.db.seed("transaction", { userId: context.buyerId, amountGb: 1, method: "BINANCE_PAY", status: "APPROVED" }).id),
    userId: context.buyerId, listAmountCents: 189, payableAmountCents: 189, expectedAmountMills: 1890, payId: PAY_ID,
    status: "PAID", providerTransactionId: "USED-TX-1", expiresAt: new Date(0),
  });
  context.binance.state.history = [payment("10", { transactionId: "USED-TX-1" })];
  await context.payments.runOnce();
  const row = context.paymentRow(created.id);
  assert.equal(row.status, "CHECKING");
  assert.equal(row.checkAttempt, 1, "a used transaction counts as no match");
  assert.equal(changeBalanceCalls(context), 0);
});

test("a payment that matches an order closed during the check is kept for review and can be confirmed", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const created = await openAndClaimPaid(context);
  // An operator rejects the order while the worker is reading Binance's history.
  context.binance.state.history = () => {
    Object.assign(context.paymentRow(created.id), { status: "REJECTED", activeUserKey: null, activeAmountKey: null });
    Object.assign(context.transactionRow(created.transactionId), { status: "REJECTED" });
    return [payment("10", { transactionId: "RACE-TX-1" })];
  };
  await context.payments.runOnce();
  const row = context.paymentRow(created.id);
  assert.equal(row.status, "REJECTED");
  assert.equal(row.providerTransactionId, "RACE-TX-1");
  assert.equal(context.transactionRow(created.transactionId).status, "REVIEW_REQUIRED", "the money shows in the review queue");
  assert.equal(changeBalanceCalls(context), 0);
  assert.equal((await context.payments.confirm(created.id, context.adminId, undefined)).fulfilment, "COMPLETED");
  assert.equal(changeBalanceCalls(context), 1);
});

test("an old order's recheck does not widen a new order's history window", async () => {
  const context = await setup();
  const old = await openAndClaimPaid(context);
  Object.assign(context.paymentRow(old.id), { status: "REVIEW_REQUIRED", activeUserKey: null });
  Object.assign(context.transactionRow(old.transactionId), { status: "REVIEW_REQUIRED" });
  context.clock.advance(3 * 24 * 60 * 60_000);
  await context.payments.recheck(old.id, context.adminId);
  const other = String(seedUser(context.db).id);
  const fresh = await openAndClaimPaid(context, other, 5);
  await context.payments.runOnce();
  const starts = context.binance.calls.map((call) => Number(call.url.searchParams.get("startTime"))).sort();
  assert.equal(starts.length, 2, "one request per window");
  assert.equal(starts[1], (context.paymentRow(fresh.id).createdAt as Date).getTime() - 60_000);
});

test("automatic settlement never creates a provider account; an administrator's retry may", async () => {
  const context = await setup();
  const created = await openAndClaimPaid(context);
  context.binance.state.history = [payment("10")];
  await context.payments.runOnce();
  const transaction = context.transactionRow(created.transactionId);
  assert.equal(transaction.status, "FAILED");
  assert.equal(transaction.failureCategory, "ACCOUNT_PROVISIONING");
  assert.equal(context.evomi.calls.some((call) => call.method === "createCustomer"), false);
  assert.equal(await context.payments.active(context.buyerId), null, "a paid order waiting for an operator does not reopen the checkout");
  context.clock.advance(60 * 60_000);
  await context.payments.runOnce();
  assert.equal(context.transactionRow(created.transactionId).status, "FAILED", "provisioning failures wait for an operator");

  await context.payments.retryFulfilment(created.id, context.adminId, "Customer paid; provisioning now.");
  assert.equal(context.transactionRow(created.transactionId).status, "APPROVED");
  assert.equal(context.evomi.calls.filter((call) => call.method === "createCustomer").length, 1);
  assert.equal(changeBalanceCalls(context), 1);
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "BINANCE_PAYMENT_FULFILMENT_RETRIED"));
});

test("a paid order whose credit never started is resumed after two minutes, not before", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const created = await context.payments.create(context.buyerId, 10, undefined);
  // As if the process stopped between settling the payment and starting the credit.
  Object.assign(context.paymentRow(created.id), { status: "PAID", activeUserKey: null, activeAmountKey: null, updatedAt: context.clock() });
  await context.payments.runOnce();
  assert.equal(changeBalanceCalls(context), 0);
  context.clock.advance(PAID_RECOVERY_MS);
  await context.payments.runOnce();
  assert.equal(changeBalanceCalls(context), 1);
  assert.equal(context.transactionRow(created.transactionId).status, "APPROVED");
});

test("an administrator can confirm a late payment, which consumes the released coupon and credits once", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  context.db.seed("coupon", { code: "SAVE10", discountPercent: 10, minimumRateCents: 50 });
  const created = await context.payments.create(context.buyerId, 10, "SAVE10");
  context.clock.advance(PAYMENT_LIFETIME_MS + EXPIRY_GRACE_MS);
  await context.payments.runOnce();
  assert.equal(context.db.rows("couponUsage")[0].status, "RELEASED");

  await assert.rejects(context.payments.confirm(created.id, context.adminId, "bad id!"), { code: "INVALID_PROOF" });
  await assert.rejects(context.payments.confirm(created.id, context.adminId, undefined), { code: "TRANSACTION_ID_REQUIRED" });
  // The late payment is in Binance's history at the order's exact amount.
  const owed = formatUsdtMills(Number(context.paymentRow(created.id).expectedAmountMills));
  context.binance.state.history = [payment(owed, { transactionId: "LATE-TX-1" }, context.clock().getTime())];
  const result = await context.payments.confirm(created.id, context.adminId, "LATE-TX-1");
  assert.equal(result.fulfilment, "COMPLETED");
  assert.equal(context.paymentRow(created.id).status, "PAID");
  assert.equal(context.paymentRow(created.id).reviewedById, context.adminId);
  assert.equal(context.db.rows("couponUsage")[0].status, "CONSUMED");
  assert.equal(context.transactionRow(created.transactionId).status, "APPROVED");
  assert.equal(changeBalanceCalls(context), 1);
  await assert.rejects(context.payments.confirm(created.id, context.adminId, undefined), { code: "PAYMENT_ALREADY_PAID" });
  await assert.rejects(context.payments.reject(created.id, context.adminId, "Not received"), { code: "PAYMENT_ALREADY_PAID" });

  const other = String(seedUser(context.db).id);
  const second = await context.payments.create(other, 5, undefined);
  const reason = { reason: "Customer sent a bank statement; checked by hand." };
  await assert.rejects(context.payments.confirm(second.id, context.adminId, "LATE-TX-1", reason), { code: "BINANCE_TRANSACTION_USED" });
  assert.equal(context.paymentRow(second.id).status, "AWAITING_PAYMENT", "a refused confirmation changes nothing");
});

test("rejecting an order closes it, releases its coupon, and shows the reason to the customer", async () => {
  const context = await setup();
  context.db.seed("coupon", { code: "SAVE10", discountPercent: 10, minimumRateCents: 50 });
  const created = await context.payments.create(context.buyerId, 10, "SAVE10");
  await assert.rejects(context.payments.reject(created.id, context.adminId, "no"), { code: "INVALID_REASON" });
  await context.payments.reject(created.id, context.adminId, "Payment not received");
  await context.payments.reject(created.id, context.adminId, "Payment not received");
  const view = await context.payments.get(context.buyerId, created.id);
  assert.equal(view.status, "REJECTED");
  assert.equal(view.reviewReason, "Payment not received");
  assert.equal(view.transactionStatus, "rejected");
  assert.equal(context.db.rows("couponUsage")[0].status, "RELEASED");
  assert.equal(context.paymentRow(created.id).activeAmountKey, null);
  assert.equal(context.db.rows("auditLog").filter((entry) => entry.action === "BINANCE_PAYMENT_REJECTED").length, 1);
});

test("customers can cancel only an order they have not said they paid, and only their own", async () => {
  const context = await setup();
  const other = String(seedUser(context.db).id);
  const waiting = await context.payments.create(context.buyerId, 10, undefined);
  await assert.rejects(context.payments.cancel(other, waiting.id), { code: "NOT_FOUND" });
  await assert.rejects(context.payments.get(other, waiting.id), { code: "NOT_FOUND" });
  assert.equal((await context.payments.cancel(context.buyerId, waiting.id)).status, "CANCELLED");
  await assert.rejects(context.payments.cancel(context.buyerId, waiting.id), { code: "PAYMENT_NOT_CANCELLABLE" });

  const claimed = await openAndClaimPaid(context);
  await assert.rejects(context.payments.cancel(context.buyerId, claimed.id), { code: "PAYMENT_NOT_CANCELLABLE" }, "the money may already be on its way");
});

// Distinct amounts under concurrency need real row locks; test/db/postgres.test.ts covers them.
test("concurrent checkouts by one customer open exactly one order", async () => {
  const context = await setup();
  const results = await Promise.allSettled(Array.from({ length: 4 }, () => context.payments.create(context.buyerId, 10, undefined)));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  for (const result of results) if (result.status === "rejected") assert.equal(result.reason.code, "PAYMENT_ALREADY_OPEN");
  assert.equal(context.db.rows("transaction").length, 1);
});

test("the HTTP routes: checkout, proof upload, operator review, and the generic routes refuse Binance orders", async () => {
  const context = await setup();
  const server = await app(context);
  const cookie = seedSession(context, context.buyerId);
  const adminCookie = seedSession(context, context.adminId, "admin-token");

  assert.equal((await server.post("/api/user/topups/binance", { body: { amountGB: 10 } })).status, 401);
  const created = await server.post("/api/user/topups/binance", { cookie, body: { amountGB: 10, turnstileToken: "token-value-123" } });
  assert.equal(created.status, 201);
  const id = String(created.body.id);
  assert.equal((await server.get("/api/user/topups/binance/active", { cookie })).body.payment !== null, true);

  const transactionId = String(created.body.transactionId);
  const approve = await server.post(`/api/admin/transactions/${transactionId}/approve`, { cookie: adminCookie, body: {} });
  assert.equal(approve.status, 409);
  assert.equal(approve.body.code, "USE_BINANCE_REVIEW");
  const retry = await server.post(`/api/admin/transactions/${transactionId}/provider-retry`, { cookie: adminCookie, body: { adminNotes: "Trying the generic retry" } });
  assert.equal(retry.body.code, "USE_BINANCE_REVIEW");
  assert.equal(changeBalanceCalls(context), 0);

  assert.equal((await server.post(`/api/user/topups/${id}/paid`, { cookie })).status, 202);
  context.clock.advance(FIRST_CHECK_DELAY_MS);
  await context.payments.runOnce();
  context.clock.advance(SECOND_CHECK_DELAY_MS);
  await context.payments.runOnce();
  const wrongType = await server.post(`/api/user/topups/${id}/proof/screenshot`, { cookie, body: PNG.toString("latin1"), headers: { "Content-Type": "image/jpeg" } });
  assert.equal(wrongType.status, 400);
  const upload = await fetch(`${server.url}/api/user/topups/${id}/proof/screenshot`, { method: "POST", headers: { Cookie: cookie, "x-opproxy-request": "1", "Content-Type": "image/png" }, body: PNG });
  assert.equal(upload.status, 202);
  assert.equal((await upload.json()).hasScreenshotProof, true);

  // Under proof review the transaction is correctable in general, but a Binance order is decided by its payment.
  assert.equal(context.transactionRow(transactionId).status, "REVIEW_REQUIRED");
  const correct = await server.post(`/api/admin/transactions/${transactionId}/status`, { cookie: adminCookie, body: { status: "cancelled", providerOutcome: "UNCHANGED", adminNotes: "Trying to skip the review" } });
  assert.equal(correct.body.code, "USE_BINANCE_REVIEW");
  assert.equal(context.paymentRow(id).activeAmountKey !== null, true, "the order is untouched");

  const detail = await server.get(`/api/admin/transactions?transactionId=${transactionId}`, { cookie: adminCookie });
  const summary = (detail.body.transactions as Array<{ binancePayment: Record<string, unknown> }>)[0].binancePayment;
  assert.equal(summary.status, "REVIEW_REQUIRED");
  assert.equal(summary.proofType, "SCREENSHOT");
  const proof = await fetch(`${server.url}/api/admin/binance-payments/${id}/proof`, { headers: { Cookie: adminCookie } });
  assert.equal(proof.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await proof.arrayBuffer()), PNG);
  assert.equal((await fetch(`${server.url}/api/admin/binance-payments/${id}/proof`, { headers: { Cookie: cookie } })).status, 403);

  const settings = await server.get("/api/admin/settings/binance", { cookie: adminCookie });
  assert.deepEqual(Object.keys(settings.body).sort(), ["apiCredentialsConfigured", "enabled", "payId", "updatedAt"]);
  const rejected = await server.post(`/api/admin/binance-payments/${id}/reject`, { cookie: adminCookie, body: { reason: "Screenshot does not show our Pay ID" } });
  assert.equal(rejected.status, 200);
  assert.equal(context.paymentRow(id).status, "REJECTED");
});

test("one screenshot cannot prove two orders", async () => {
  const context = await setup();
  const other = String(seedUser(context.db).id);
  const toProof = async (userId: string, amountGb: number) => {
    const created = await openAndClaimPaid(context, userId, amountGb);
    await context.payments.runOnce();
    context.clock.advance(SECOND_CHECK_DELAY_MS);
    await context.payments.runOnce();
    return created;
  };
  const first = await toProof(context.buyerId, 10);
  const second = await toProof(other, 5);
  await context.payments.submitScreenshotProof(context.buyerId, first.id, PNG, "image/png");
  await assert.rejects(context.payments.submitScreenshotProof(other, second.id, PNG, "image/png"), { code: "PROOF_ALREADY_USED" });
  assert.equal(context.paymentRow(second.id).status, "PROOF_REQUIRED", "the refused proof changed nothing");
});

test("the worker and the admin routes share one Binance back-off", async () => {
  const context = await setup({ settings: false });
  const fulfilment = createFulfilment(context.deps, createProviderService(context.deps));
  const first = createBinance(context.deps, fulfilment);
  const second = createBinance(context.deps, fulfilment);
  assert.equal(first.client, second.client);
  context.binance.state.status = 429;
  await assert.rejects(first.client.payHistory({ apiKey: "k", apiSecret: "s" }, 1, 2), { code: "BINANCE_RATE_LIMITED" });
  context.binance.state.status = 200;
  await assert.rejects(second.settings.update({ enabled: true, payId: PAY_ID, apiKey: "live-key-1", apiSecret: "live-secret-1" }, context.adminId), { code: "BINANCE_RATE_LIMITED" });
  assert.equal(context.binance.calls.length, 1);
});

test("an administrator's confirm says when the credit did not finish", async () => {
  const context = await setup();
  const server = await app(context);
  const adminCookie = seedSession(context, context.adminId, "admin-token");
  const created = await context.payments.create(context.buyerId, 10, undefined);
  context.binance.state.history = [payment(formatUsdtMills(Number(context.paymentRow(created.id).expectedAmountMills)), { transactionId: "ADMIN-TX-1" }, context.clock().getTime())];
  context.evomi.createCustomer = async () => { throw new Error("provider down"); };
  const confirmed = await server.post(`/api/admin/binance-payments/${created.id}/confirm`, { cookie: adminCookie, body: { providerTransactionId: "ADMIN-TX-1" } });
  assert.equal(confirmed.status, 202);
  assert.notEqual(confirmed.body.fulfilment, "COMPLETED");
  assert.equal(context.paymentRow(created.id).status, "PAID");
});

test("an operator cannot confirm a payment Binance does not show at the order's amount, unless they say why", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const created = await context.payments.create(context.buyerId, 100, undefined);
  // The customer paid 1 USDT and offers that real transaction as proof of the whole order.
  context.binance.state.history = [payment("1", { transactionId: "SMALL-TX-1" }, context.clock().getTime())];
  await assert.rejects(context.payments.confirm(created.id, context.adminId, "SMALL-TX-1"), { code: "BINANCE_UNVERIFIED", message: /Binance shows 1 USDT/u });
  await assert.rejects(context.payments.confirm(created.id, context.adminId, "UNKNOWN-TX-1"), { code: "BINANCE_UNVERIFIED", message: /no payment with this ID/u });
  await assert.rejects(context.payments.confirm(created.id, context.adminId, "SMALL-TX-1", { reason: "ok" }), { code: "INVALID_REASON" });
  assert.equal(context.paymentRow(created.id).status, "AWAITING_PAYMENT");
  assert.equal(changeBalanceCalls(context), 0, "nothing was credited");

  await context.payments.confirm(created.id, context.adminId, "SMALL-TX-1", { reason: "Customer paid the rest by bank transfer; receipt checked." });
  assert.equal(context.paymentRow(created.id).status, "PAID");
  const entry = context.db.rows("auditLog").find((row) => row.action === "BINANCE_PAYMENT_CONFIRMED")!;
  assert.equal((entry.metadata as Record<string, unknown>).verified, false);
  assert.match(String((entry.metadata as Record<string, unknown>).overrideReason), /bank transfer/u);
});

test("cancelling an order whose payment already arrived settles it instead, and a failed check keeps it open", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const created = await context.payments.create(context.buyerId, 10, undefined);
  context.binance.state.status = 503;
  await assert.rejects(context.payments.cancel(context.buyerId, created.id), { code: "PAYMENT_CHECK_UNAVAILABLE" });
  assert.equal(context.paymentRow(created.id).status, "AWAITING_PAYMENT");

  context.binance.state.status = 200;
  context.binance.state.history = [payment(formatUsdtMills(Number(context.paymentRow(created.id).expectedAmountMills)), { transactionId: "EARLY-TX-1" }, context.clock().getTime())];
  await assert.rejects(context.payments.cancel(context.buyerId, created.id), { code: "PAYMENT_ARRIVED" });
  assert.equal(context.paymentRow(created.id).status, "PAID");
});
