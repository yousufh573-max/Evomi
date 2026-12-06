import assert from "node:assert/strict";
import { createCipheriv, randomBytes } from "node:crypto";
import { after, test } from "node:test";
import { csvField, toCsv } from "../src/admin/exports.ts";
import { loadConfig, validateStartupConfig } from "../src/config.ts";
import { maskCdkCode } from "../src/billing/cdk-codes.ts";
import { createFulfilment } from "../src/billing/fulfilment.ts";
import { upgradeLegacyProxyKeys } from "../src/platform/housekeeping.ts";
import { alertCard, alertTime, createNotificationSender, createNotifier, OVERVIEW_KEYBOARD } from "../src/platform/notifications.ts";
import { createTelegramBot, MENU_KEYBOARD } from "../src/platform/telegram-bot.ts";
import { EvomiError } from "../src/provider/evomi-error.ts";
import { createReconciler } from "../src/provider/reconciliation.ts";
import { KEY_RESET_MAX_CHECKS, KEY_RESET_SETTLE_MS, KEY_REVEAL_WINDOW_MS } from "../src/provider/reconciliation-policy.ts";
import { createSession, hashToken } from "../src/auth/session.ts";
import { createProviderService } from "../src/provider/service.ts";
import { decryptProxyKey, encryptProxyKey, isLegacyProxyKey } from "../src/secrets.ts";
import { customer, envelope, seedProvisioned, seedSession, seedUser, testDeps, testEncryptionKey, testPassword } from "./helpers/fakes.ts";
import { startApp, type TestApp } from "./helpers/http.ts";

const apps: TestApp[] = [];
after(() => Promise.all(apps.map((app) => app.close())));

const BOT_TOKEN = `123456789:${"A".repeat(35)}`;
const telegramEnv = { TELEGRAM_BOT_TOKEN: BOT_TOKEN, TELEGRAM_CHAT_ID: "-1001234567890" };

async function setup(options: Parameters<typeof testDeps>[0] = {}) {
  const context = testDeps(options);
  const app = await startApp(context.deps);
  apps.push(app);
  const admin = seedUser(context.db, { email: "admin@example.com", role: "ADMIN" });
  const buyer = seedUser(context.db, { email: "buyer@example.com" });
  return {
    ...context, app, adminId: String(admin.id), buyerId: String(buyer.id),
    adminCookie: seedSession(context, String(admin.id), "admin-token"),
    account: () => context.db.rows("providerAccount").find((row) => row.userId === String(buyer.id))!,
    keyResets: () => context.db.rows("providerAction").filter((row) => row.kind === "KEY_RESET"),
    resetCalls: () => context.evomi.calls.filter((call) => call.method === "resetResidentialKey").length,
  };
}

const resetKey = (context: Awaited<ReturnType<typeof setup>>, requestId = "11111111-2222-3333-4444-555555555555") =>
  context.app.post(`/api/admin/users/${context.buyerId}/credentials/password/reset`, { cookie: context.adminCookie, body: { requestId } });

// ---- Customer web password ----------------------------------------------------------------

test("an administrator resets a customer's password, which ends their sessions", async () => {
  const context = await setup();
  const customerCookie = seedSession(context, context.buyerId, "buyer-token");
  assert.equal((await context.app.get("/api/auth/me", { cookie: customerCookie })).status, 200);
  const short = await context.app.post(`/api/admin/users/${context.buyerId}/password/reset`, { cookie: context.adminCookie, body: { password: "short" } });
  assert.equal(short.body.code, "INVALID_PASSWORD");
  const reset = await context.app.post(`/api/admin/users/${context.buyerId}/password/reset`, { cookie: context.adminCookie, body: { password: "a brand new password" } });
  assert.equal(reset.status, 200);
  assert.equal((await context.app.get("/api/auth/me", { cookie: customerCookie })).status, 401, "the old session no longer works");
  const login = await context.app.post("/api/auth/login", { body: { email: "buyer@example.com", password: "a brand new password" } });
  assert.equal(login.status, 200);
  assert.equal((await context.app.post("/api/auth/login", { body: { email: "buyer@example.com", password: testPassword } })).status, 401);
  const audit = context.db.rows("auditLog").find((row) => row.action === "USER_PASSWORD_RESET")!;
  assert.equal(JSON.stringify(audit).includes("brand new"), false, "the password is never audited");
});

test("administrator passwords cannot be reset from the console, and customers cannot reset anyone", async () => {
  const context = await setup();
  const other = seedUser(context.db, { email: "other-admin@example.com", role: "ADMIN" });
  const refused = await context.app.post(`/api/admin/users/${String(other.id)}/password/reset`, { cookie: context.adminCookie, body: { password: "a brand new password" } });
  assert.equal(refused.body.code, "CUSTOMER_ONLY");
  const customerCookie = seedSession(context, context.buyerId, "buyer-token");
  assert.equal((await context.app.post(`/api/admin/users/${context.buyerId}/password/reset`, { cookie: customerCookie, body: { password: "a brand new password" } })).status, 403);
  assert.equal((await context.app.post(`/api/admin/users/missing/password/reset`, { cookie: context.adminCookie, body: { password: "a brand new password" } })).status, 404);
});

// ---- Proxy key reset ----------------------------------------------------------------------

test("a key reset is journaled, stores the new key encrypted, returns it once, and replays without a second reset", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const first = await resetKey(context);
  assert.equal(first.status, 200);
  assert.equal(first.body.status, "SUCCESS");
  assert.deepEqual((first.body as { credentials: unknown }).credentials, { username: context.account().username, password: "rotated-proxy-key" });
  const stored = String(context.account().proxyKey);
  assert.match(stored, /^v2:/u);
  assert.equal(decryptProxyKey(stored, testEncryptionKey), "rotated-proxy-key");
  assert.equal(context.keyResets()[0].status, "APPLIED");
  assert.equal(context.db.rows("providerWriteLock").length, 0);
  assert.equal(JSON.stringify(context.db.rows("auditLog")).includes("rotated-proxy-key"), false, "the key is never audited");

  const replay = await resetKey(context);
  assert.equal(replay.body.status, "SUCCESS");
  assert.equal(context.resetCalls(), 1, "a repeated click does not reset twice");
  const detail = await context.app.get(`/api/admin/users/${context.buyerId}`, { cookie: context.adminCookie });
  assert.equal((detail.body.proxyPasswordReset as { status: string }).status, "SUCCESS");
  assert.equal(detail.text.includes("rotated-proxy-key"), false, "user detail never shows the key");
});

test("nothing is journaled or sent while provider writes are off, or without an account or request ID", async () => {
  const off = await setup({ env: { EVOMI_WRITES_ENABLED: "false", EVOMI_BALANCE_UNIT_CONFIRMED: "false" } });
  seedProvisioned(off, off.buyerId);
  assert.equal((await resetKey(off)).body.code, "PROVIDER_WRITES_DISABLED");
  assert.equal(off.keyResets().length, 0);
  assert.equal(off.resetCalls(), 0);

  const context = await setup();
  assert.equal((await resetKey(context)).body.code, "NOT_PROVISIONED");
  seedProvisioned(context, context.buyerId);
  assert.equal((await resetKey(context, "bad id!")).body.code, "INVALID_REQUEST_ID");
  assert.equal(context.resetCalls(), 0);
});

test("a refused reset frees the customer at once; an uncertain one holds the lock until it is settled", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  context.evomi.resetResidentialKey = async () => { throw new EvomiError("Slow down.", 429, "EVOMI_RATE_LIMITED", "5"); };
  assert.equal((await resetKey(context)).status, 503);
  assert.equal(context.keyResets().length, 0, "a refused reset leaves no journal entry");
  assert.equal(context.db.rows("providerWriteLock").length, 0);

  context.evomi.resetResidentialKey = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  const uncertain = await resetKey(context, "22222222-2222-3333-4444-555555555555");
  assert.equal(uncertain.status, 202);
  assert.equal(uncertain.body.status, "UNCERTAIN");
  assert.equal(context.keyResets()[0].status, "UNKNOWN");
  assert.equal(context.db.rows("providerWriteLock").length, 1);
  const provider = createProviderService(context.deps);
  await assert.rejects(provider.addResidentialTraffic(context.buyerId, 1, "credit-during-reset", context.adminId, "x"), { code: "PROVIDER_WRITE_IN_PROGRESS" });
  await assert.rejects(provider.resolveProviderAction(String(context.keyResets()[0].id), "APPLIED", context.adminId, "x"), { code: "USE_KEY_RESET_CHECK" });
  const detail = await context.app.get(`/api/admin/users/${context.buyerId}`, { cookie: context.adminCookie });
  assert.equal((detail.body.proxyPasswordReset as { status: string }).status, "UNCERTAIN");
});

test("checking an uncertain reset stores whatever key the provider has", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  context.evomi.resetResidentialKey = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  const applied = await resetKey(context, "33333333-2222-3333-4444-555555555555");
  const actionId = String(applied.body.providerActionId);
  const check = () => context.app.post(`/api/admin/users/${context.buyerId}/credentials/password/reset/${actionId}/reconcile`, { cookie: context.adminCookie });

  // Too early: the timed-out request could still land.
  const early = await check();
  assert.equal(early.status, 202);
  assert.equal(early.body.status, "UNCERTAIN");
  assert.equal(context.keyResets()[0].status, "UNKNOWN");
  context.clock.advance(KEY_RESET_SETTLE_MS);

  // The reset landed: the provider now has a different key.
  context.evomi.getCustomer = async (username) => envelope(customer({ username }, { balance: 1000, proxy_key: "landed-key" }));
  const settled = await check();
  assert.equal(settled.body.status, "SUCCESS");
  assert.equal((settled.body as { credentials: { password: string } }).credentials.password, "landed-key");
  assert.equal(decryptProxyKey(String(context.account().proxyKey), testEncryptionKey), "landed-key");
  assert.equal(context.db.rows("providerWriteLock").length, 0);

  // A second reset that did not land: the provider still has the stored key.
  const notLanded = await resetKey(context, "44444444-2222-3333-4444-555555555555");
  const second = String(notLanded.body.providerActionId);
  context.clock.advance(KEY_RESET_SETTLE_MS);
  const refused = await context.app.post(`/api/admin/users/${context.buyerId}/credentials/password/reset/${second}/reconcile`, { cookie: context.adminCookie });
  assert.equal(refused.body.code, "KEY_RESET_NOT_APPLIED");
  assert.equal(context.keyResets().find((row) => row.id === second)!.status, "NOT_APPLIED");
  assert.equal(context.db.rows("providerWriteLock").length, 0, "a settled reset frees the customer either way");
  const other = String(seedUser(context.db).id);
  assert.equal((await context.app.post(`/api/admin/users/${other}/credentials/password/reset/${second}/reconcile`, { cookie: context.adminCookie })).status, 404);
});

test("the reconciliation worker settles uncertain key resets without an operator", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  context.evomi.resetResidentialKey = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  await resetKey(context, "55555555-2222-3333-4444-555555555555");
  context.evomi.getCustomer = async (username) => envelope(customer({ username }, { balance: 1000, proxy_key: "landed-key" }));
  const reconciler = createReconciler(context.deps);
  await reconciler.runOnce();
  assert.equal(context.keyResets()[0].status, "UNKNOWN", "not before the reset could have finished");
  context.clock.advance(KEY_RESET_SETTLE_MS);
  await reconciler.runOnce();
  assert.equal(context.keyResets()[0].status, "APPLIED");
  assert.equal(decryptProxyKey(String(context.account().proxyKey), testEncryptionKey), "landed-key");
  assert.equal(context.db.rows("providerWriteLock").length, 0);
});

test("legacy proxy keys are re-encrypted under the purpose key", async () => {
  const context = testDeps();
  const userId = String(seedUser(context.db).id);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(testEncryptionKey, "hex"), iv);
  const data = Buffer.concat([cipher.update("legacy-key", "utf8"), cipher.final()]);
  const legacy = `v1:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${data.toString("hex")}`;
  const account = seedProvisioned(context, userId);
  Object.assign(account, { proxyKey: legacy });
  assert.equal(await upgradeLegacyProxyKeys(context.deps), 1);
  const upgraded = String(context.db.rows("providerAccount")[0].proxyKey);
  assert.equal(isLegacyProxyKey(upgraded), false);
  assert.equal(decryptProxyKey(upgraded, testEncryptionKey), "legacy-key");
  assert.equal(await upgradeLegacyProxyKeys(context.deps), 0);

  // A key reset lands between reading the legacy row and re-encrypting it: the newer key wins.
  Object.assign(account, { proxyKey: legacy });
  const stale = structuredClone(context.db.rows("providerAccount")[0]);
  Object.assign(context.db.rows("providerAccount")[0], { proxyKey: encryptProxyKey("newer-key", testEncryptionKey) });
  const db = { providerAccount: { findMany: async () => [stale], updateMany: context.deps.db.providerAccount.updateMany } } as unknown as typeof context.deps.db;
  assert.equal(await upgradeLegacyProxyKeys({ db, config: context.deps.config }), 0);
  assert.equal(decryptProxyKey(String(context.db.rows("providerAccount")[0].proxyKey), testEncryptionKey), "newer-key");
});

// ---- Telegram outbox ----------------------------------------------------------------------

test("Telegram settings must come as a valid pair", () => {
  const base = { DATABASE_URL: "postgresql://localhost/db", EVOMI_RESELLER_KEY: "k", PROXY_KEY_ENCRYPTION_KEY: testEncryptionKey };
  assert.doesNotThrow(() => validateStartupConfig(loadConfig({ ...base, ...telegramEnv }), {}));
  assert.doesNotThrow(() => validateStartupConfig(loadConfig(base), {}));
  assert.throws(() => validateStartupConfig(loadConfig({ ...base, TELEGRAM_BOT_TOKEN: BOT_TOKEN }), {}), /together/u);
  assert.throws(() => validateStartupConfig(loadConfig({ ...base, ...telegramEnv, TELEGRAM_BOT_TOKEN: "nope" }), {}), /bot token/u);
  assert.throws(() => validateStartupConfig(loadConfig({ ...base, ...telegramEnv, TELEGRAM_CHAT_ID: "chat; rm" }), {}), /chat IDs/u);
  assert.throws(() => validateStartupConfig(loadConfig({ ...base, ...telegramEnv, TELEGRAM_CHAT_ID: "1740678167,chat; rm" }), {}), /chat IDs/u);
  assert.throws(() => validateStartupConfig(loadConfig({ ...base, ...telegramEnv, TELEGRAM_CHAT_ID: Array.from({ length: 11 }, (_, i) => 100 + i).join(",") }), {}), /at most 10/u);
  assert.throws(() => validateStartupConfig(loadConfig({ ...base, TELEGRAM_BOT_TOKEN: BOT_TOKEN, TELEGRAM_CHAT_ID: " , " }), {}), /together/u);
  const several = loadConfig({ ...base, ...telegramEnv, TELEGRAM_CHAT_ID: "1740678167, 1203068928,1740678167," });
  assert.deepEqual(several.telegram.chatIds, ["1740678167", "1203068928"]);
  const plural = loadConfig({ ...base, TELEGRAM_BOT_TOKEN: BOT_TOKEN, TELEGRAM_CHAT_IDS: "1740678167,1203068928" });
  assert.deepEqual(plural.telegram.chatIds, ["1740678167", "1203068928"], "the plural spelling is read too");
  assert.equal(plural.telegram.enabled, true);
  assert.doesNotThrow(() => validateStartupConfig(several, {}));
  assert.equal(alertCard("✅ Done", [["Method", "CDK redemption"], ["Code", null], ["Change", "+1 GB"]]), "✅ Done\nMethod: CDK redemption\nChange: +1 GB", "empty fields are left out");
});

function telegramFetch() {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const replies: Array<() => Response> = [];
  const fetch: typeof globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return (replies.shift() ?? (() => Response.json({ ok: true })))();
  }) as typeof globalThis.fetch;
  return { calls, replies, fetch };
}

test("a credit queues an alert after it commits, and the sender delivers it once", async () => {
  const telegram = telegramFetch();
  const context = testDeps({ env: telegramEnv, fetch: telegram.fetch });
  const userId = String(seedUser(context.db, { email: "buyer@example.com", fullName: "Arifin Al Azad" }).id);
  seedProvisioned(context, userId);
  const transaction = context.db.seed("transaction", { userId, amountGb: 3, method: "BINANCE_PAY", status: "PENDING" });
  context.db.seed("binancePayment", { transactionId: transaction.id, userId, listAmountCents: 447, payableAmountCents: 447, expectedAmountMills: 4470, payId: "123", providerTransactionId: "M123456", paidAmount: "4.470" });
  await createFulfilment(context.deps, createProviderService(context.deps)).fulfil(String(transaction.id), { from: ["PENDING"], provisionIfNeeded: false, actorId: userId, notes: "" });
  const [queued] = context.db.rows("notificationOutbox");
  assert.equal(queued.kind, "CREDIT_APPLIED");
  const lines = String(queued.text).split("\n");
  assert.deepEqual(lines.slice(0, -1), [
    "✅ Traffic added successfully", "Method: Binance Pay", "User: “Arifin Al Azad” <buyer@example.com>", "Change: +3 GB",
    "Binance transaction: M123456", "Paid: 4.470 USDT", `Transaction ID: ${transaction.id}`,
  ]);
  assert.match(lines.at(-1)!, /^Completed: Oct 18, 2026, \d{1,2}:\d{2} [AP]M /u);

  const sender = createNotificationSender(context.deps);
  assert.equal(await sender.runOnce(), 1);
  assert.equal(telegram.calls.length, 1);
  assert.equal(telegram.calls[0].url, `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`);
  assert.equal(telegram.calls[0].body.chat_id, "-1001234567890");
  assert.deepEqual(telegram.calls[0].body.reply_markup, OVERVIEW_KEYBOARD, "every alert carries the Overview button");
  assert.equal(context.db.rows("notificationOutbox")[0].status, "SENT");
  assert.equal(context.db.rows("notificationOutbox")[0].text, "", "a delivered alert's copy, which names the customer, is not kept");
  assert.equal(await sender.runOnce(), 0);
  assert.equal(telegram.calls.length, 1, "a sent alert is never sent again");
});

test("the sender waits out Telegram rate limits, backs off on errors, and gives up after eight attempts", async () => {
  const telegram = telegramFetch();
  const context = testDeps({ env: telegramEnv, fetch: telegram.fetch });
  context.db.seed("notificationOutbox", { kind: "PROVIDER_REVIEW", text: "one", nextAttemptAt: context.clock() });
  context.db.seed("notificationOutbox", { kind: "PROVIDER_REVIEW", text: "two", nextAttemptAt: context.clock() });
  const sender = createNotificationSender(context.deps);
  telegram.replies.push(() => Response.json({ ok: false, error_code: 429, parameters: { retry_after: 40 } }, { status: 429 }));
  await sender.runOnce();
  assert.equal(telegram.calls.length, 1, "a rate limit stops the batch");
  const limited = context.db.rows("notificationOutbox")[0];
  assert.equal((limited.nextAttemptAt as Date).getTime(), context.clock().getTime() + 40_000);
  assert.equal(limited.lastError, "HTTP_429");

  const row = context.db.rows("notificationOutbox")[1];
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    Object.assign(context.db.rows("notificationOutbox")[0], { nextAttemptAt: new Date(context.clock().getTime() + 3_600_000) });
    Object.assign(row, { nextAttemptAt: context.clock() });
    telegram.replies.push(() => Response.json({ ok: false, error_code: 400 }, { status: 400 }));
    await sender.runOnce();
  }
  assert.equal(row.status, "FAILED");
  assert.equal(row.attempts, 8);
});

test("every configured chat gets its own copy, and a failing chat never resends to the others", async () => {
  const telegram = telegramFetch();
  const context = testDeps({ env: { ...telegramEnv, TELEGRAM_CHAT_ID: "1740678167,1203068928" }, fetch: telegram.fetch });
  await createNotifier(context.deps).notify("PROVIDER_REVIEW", "check this");
  assert.deepEqual(context.db.rows("notificationOutbox").map((row) => row.chatId), ["1740678167", "1203068928"]);

  const sender = createNotificationSender(context.deps);
  telegram.replies.push(() => Response.json({ ok: true }), () => Response.json({ ok: false, error_code: 500 }, { status: 500 }));
  assert.equal(await sender.runOnce(), 1);
  assert.deepEqual(telegram.calls.map((call) => [call.body.chat_id, call.body.text]), [["1740678167", "check this"], ["1203068928", "check this"]]);
  Object.assign(context.db.rows("notificationOutbox")[1], { nextAttemptAt: context.clock() });
  assert.equal(await sender.runOnce(), 1);
  assert.deepEqual(telegram.calls.map((call) => call.body.chat_id), ["1740678167", "1203068928", "1203068928"], "the retry goes only to the chat that failed");
  assert.deepEqual(context.db.rows("notificationOutbox").map((row) => row.status), ["SENT", "SENT"]);
});

test("a start message is queued for every chat, but not on development watch restarts", async () => {
  const context = testDeps({ env: { ...telegramEnv, TELEGRAM_CHAT_ID: "1740678167,1203068928" }, fetch: telegramFetch().fetch });
  const notifier = createNotifier(context.deps);
  await notifier.notifyStarted(4011, true);
  assert.equal(context.db.rows("notificationOutbox").length, 0);
  await notifier.notifyStarted(4011, false);
  const rows = context.db.rows("notificationOutbox");
  assert.deepEqual(rows.map((row) => [row.kind, row.chatId]), [["SERVER_STARTED", "1740678167"], ["SERVER_STARTED", "1203068928"]]);
  assert.match(String(rows[0].text), /^🟢 Backend started\nMode: development\nPort: 4011\nStarted: .+\nAlerts: will arrive in this chat\nOverview: tap the button below or send \/overview$/u);
  await createNotifier(testDeps({ fetch: telegramFetch().fetch }).deps).notifyStarted(4011, false);
});

test("alerts queued before several chats go to the first one; a removed chat gets nothing", async () => {
  const telegram = telegramFetch();
  const context = testDeps({ env: { ...telegramEnv, TELEGRAM_CHAT_ID: "1740678167,1203068928" }, fetch: telegram.fetch });
  const legacy = context.db.seed("notificationOutbox", { kind: "PROVIDER_REVIEW", text: "old", nextAttemptAt: context.clock() });
  const removed = context.db.seed("notificationOutbox", { kind: "PROVIDER_REVIEW", chatId: "999", text: "gone", nextAttemptAt: context.clock() });
  assert.equal(await createNotificationSender(context.deps).runOnce(), 1);
  assert.deepEqual(telegram.calls.map((call) => call.body.chat_id), ["1740678167"]);
  assert.equal(legacy.status, "SENT");
  assert.equal(removed.status, "FAILED");
  assert.equal(removed.lastError, "CHAT_NOT_CONFIGURED");
});

test("nothing is queued or sent while Telegram is not configured", async () => {
  const telegram = telegramFetch();
  const context = testDeps({ fetch: telegram.fetch });
  const userId = String(seedUser(context.db).id);
  seedProvisioned(context, userId);
  const transaction = context.db.seed("transaction", { userId, amountGb: 1, method: "manual", status: "PENDING" });
  await createFulfilment(context.deps, createProviderService(context.deps)).fulfil(String(transaction.id), { from: ["PENDING"], provisionIfNeeded: false, actorId: userId, notes: "" });
  assert.equal(context.db.rows("notificationOutbox").length, 0);
  assert.equal(await createNotificationSender(context.deps).runOnce(), 0);
  assert.equal(telegram.calls.length, 0);
});

test("a credit that ends in review raises a review alert", async () => {
  const context = testDeps({ env: telegramEnv, fetch: telegramFetch().fetch });
  const userId = String(seedUser(context.db).id);
  seedProvisioned(context, userId);
  context.evomi.changeBalance = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  const transaction = context.db.seed("transaction", { userId, amountGb: 1, method: "manual", status: "PENDING" });
  await assert.rejects(createFulfilment(context.deps, createProviderService(context.deps)).fulfil(String(transaction.id), { from: ["PENDING"], provisionIfNeeded: false, actorId: userId, notes: "" }));
  assert.deepEqual(context.db.rows("notificationOutbox").map((row) => row.kind), ["TRANSACTION_REVIEW"]);
});

// ---- CSV exports --------------------------------------------------------------------------

test("CSV fields are quoted and never run as spreadsheet formulas", () => {
  assert.equal(csvField('say "hi"'), '"say ""hi"""');
  for (const formula of ["=HYPERLINK(1)", "+1", "-1+1", "@SUM(A1)", "\tx"]) assert.match(csvField(formula), /^"'/u);
  assert.equal(csvField(null), "");
  assert.equal(csvField(new Date("2026-10-18T12:00:00.000Z")), '"2026-10-18T12:00:00.000Z"');
  assert.equal(toCsv(["a", "b"], [[1, "x,y"]]), '"a","b"\r\n"1","x,y"\r\n');
});

test("exports are admin-only, audited, bounded, and leave out credentials", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  Object.assign(context.db.rows("user").find((row) => row.id === context.buyerId)!, { fullName: "=cmd|' /C calc'!A0" });
  context.db.seed("transaction", { userId: context.buyerId, amountGb: 5, method: "BINANCE_PAY", status: "APPROVED" });
  const customerCookie = seedSession(context, context.buyerId, "buyer-token");
  assert.equal((await context.app.get("/api/admin/exports/users.csv", { cookie: customerCookie })).status, 403);

  const users = await context.app.get("/api/admin/exports/users.csv", { cookie: context.adminCookie });
  assert.equal(users.status, 200);
  assert.match(users.headers.get("content-type") ?? "", /text\/csv/u);
  assert.match(users.headers.get("content-disposition") ?? "", /attachment; filename="users-2026-10-18\.csv"/u);
  assert.ok(users.text.includes('"buyer@example.com"'));
  assert.ok(users.text.includes(`"'=cmd`), "a formula-looking name is neutralised");
  assert.equal(/v[12]:[0-9a-f]{24}|\$2[aby]\$/u.test(users.text), false, "no stored key or password hash");

  const transactions = await context.app.get("/api/admin/exports/transactions.csv?status=completed", { cookie: context.adminCookie });
  assert.equal(transactions.status, 200);
  assert.equal(transactions.text.trim().split("\r\n").length, 2);
  assert.ok(transactions.text.includes('"completed"'));
  assert.equal((await context.app.get("/api/admin/exports/transactions.csv?from=2020-01-01T00:00:00Z&to=2026-10-18T00:00:00Z", { cookie: context.adminCookie })).body.code, "INVALID_EXPORT_RANGE");
  assert.equal((await context.app.get("/api/admin/exports/transactions.csv?status=nope", { cookie: context.adminCookie })).body.code, "INVALID_STATUS");
  assert.deepEqual(context.db.rows("auditLog").filter((row) => String(row.action).endsWith("_EXPORTED")).map((row) => row.action), ["USERS_EXPORTED", "TRANSACTIONS_EXPORTED"]);
  assert.equal(csvField(-5), '"-5"', "negative numbers stay numbers");
});

// ---- Review fixes -------------------------------------------------------------------------

test("an old reset can never be used to read the live key again", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const first = await resetKey(context);
  const actionId = String(first.body.providerActionId);
  const check = (id: string) => context.app.post(`/api/admin/users/${context.buyerId}/credentials/password/reset/${id}/reconcile`, { cookie: context.adminCookie });
  // A retried click within a few minutes still shows the key, and the showing is audited.
  assert.equal((await check(actionId)).body.status, "SUCCESS");
  assert.equal(context.db.rows("auditLog").filter((row) => row.action === "PROXY_KEY_REVEALED").length, 1);
  context.clock.advance(KEY_REVEAL_WINDOW_MS + 1);
  assert.equal((await check(actionId)).body.code, "KEY_RESET_ALREADY_SETTLED");
  assert.equal((await resetKey(context)).body.code, "KEY_RESET_ALREADY_SETTLED", "replaying the request ID is refused too");

  // Once a newer reset exists, the older one reveals nothing even inside the window.
  const second = await resetKey(context, "66666666-2222-3333-4444-555555555555");
  assert.equal(second.body.status, "SUCCESS");
  context.clock.advance(1);
  const third = await resetKey(context, "77777777-2222-3333-4444-555555555555");
  assert.equal((await check(String(second.body.providerActionId))).body.code, "KEY_RESET_ALREADY_SETTLED");
  assert.equal((await check(String(third.body.providerActionId))).body.status, "SUCCESS");
});

test("an operator can settle or close a reset the worker keeps failing to check", async () => {
  const context = await setup({ env: telegramEnv, fetch: telegramFetch().fetch });
  seedProvisioned(context, context.buyerId);
  context.evomi.resetResidentialKey = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  const pending = await resetKey(context, "88888888-2222-3333-4444-555555555555");
  const actionId = String(pending.body.providerActionId);
  context.evomi.getCustomer = async () => { throw new EvomiError("down", 502, "EVOMI_UPSTREAM_ERROR"); };
  const reconciler = createReconciler(context.deps);
  for (let check = 0; check < KEY_RESET_MAX_CHECKS; check += 1) {
    context.clock.advance(25 * 60 * 60_000);
    await reconciler.runOnce();
  }
  const row = context.keyResets()[0];
  assert.equal(row.nextCheckAt, null, "after repeated failures the worker stops and asks for review");
  assert.ok(context.db.rows("notificationOutbox").some((alert) => alert.kind === "PROVIDER_REVIEW"));

  // The provider is readable again: the operator's check settles at once, whatever the back-off said.
  Object.assign(row, { nextCheckAt: new Date(context.clock().getTime() + 24 * 60 * 60_000) });
  context.evomi.getCustomer = async (username) => envelope(customer({ username }, { balance: 1000, proxy_key: "landed-key" }));
  // Days have passed in this test, so the admin signs in again.
  const adminCookie = seedSession(context, context.adminId, "admin-token-later");
  const settled = await context.app.post(`/api/admin/users/${context.buyerId}/credentials/password/reset/${actionId}/reconcile`, { cookie: adminCookie });
  assert.equal(settled.body.status, "SUCCESS", JSON.stringify(settled.body));

  // Closing as not applied frees the customer without reading the provider.
  const provider = createProviderService(context.deps);
  const stuck = await provider.resetProxyKey(context.buyerId, "99999999-2222-3333-4444-555555555555", context.adminId);
  assert.equal(stuck.status, "UNCERTAIN");
  const stuckId = stuck.actionId;
  context.evomi.getCustomer = async () => { throw new EvomiError("down", 502, "EVOMI_UPSTREAM_ERROR"); };
  await assert.rejects(provider.resolveProviderAction(stuckId, "APPLIED", context.adminId, "Checked provider"), { code: "USE_KEY_RESET_CHECK" });
  context.clock.advance(KEY_RESET_SETTLE_MS * 10);
  assert.deepEqual(await provider.resolveProviderAction(stuckId, "NOT_APPLIED", context.adminId, "Provider unreadable; closing"), { status: "NOT_APPLIED" });
  assert.equal(context.db.rows("providerWriteLock").length, 0);
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "PROXY_KEY_RESET_CLOSED"));
});

test("the same reset request arriving twice at once resets the key once", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const [one, two] = await Promise.all([resetKey(context), resetKey(context)]);
  assert.equal(context.resetCalls(), 1);
  for (const response of [one, two]) assert.ok(["SUCCESS", "UNCERTAIN"].includes(String(response.body.status)), JSON.stringify(response.body));
});

test("a balance refresh picks up a key that changed after a reset settled, but not while a write is open", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const provider = createProviderService(context.deps);
  context.evomi.getCustomer = async (username) => envelope(customer({ username }, { balance: 2000, proxy_key: "late-key" }));
  context.db.seed("providerWriteLock", { userId: context.buyerId, actionId: "open-write" });
  await provider.refreshResidentialBalance(context.account() as never);
  assert.equal(decryptProxyKey(String(context.account().proxyKey), testEncryptionKey), "provider-proxy-key");
  context.db.rows("providerWriteLock").length = 0;
  await provider.refreshResidentialBalance(context.account() as never);
  assert.equal(decryptProxyKey(String(context.account().proxyKey), testEncryptionKey), "late-key");
  assert.equal(context.account().residentialMb, 2000);
});

test("a sign-in that checked the old password before a reset gets no working session", async () => {
  const context = await setup();
  const user = context.db.rows("user").find((row) => row.id === context.buyerId)!;
  const versionAtLogin = Number(user.tokenVersion);
  await context.app.post(`/api/admin/users/${context.buyerId}/password/reset`, { cookie: context.adminCookie, body: { password: "a brand new password" } });
  // The login read the user before the reset and creates its session after it.
  const headers: Record<string, string> = {};
  await createSession(context.deps, context.buyerId, { setHeader: (name: string, value: string) => { headers[name] = value; } } as never, versionAtLogin);
  const token = /opproxy_session=([^;]+)/u.exec(headers["Set-Cookie"])![1];
  assert.ok(context.db.rows("session").some((row) => row.tokenHash === hashToken(token)));
  assert.equal((await context.app.get("/api/auth/me", { cookie: `opproxy_session=${token}` })).status, 401);
});

test("a credit flagged for review by someone else raises no second alert", async () => {
  const context = testDeps({ env: telegramEnv, fetch: telegramFetch().fetch });
  const userId = String(seedUser(context.db).id);
  seedProvisioned(context, userId);
  const transaction = context.db.seed("transaction", { userId, amountGb: 1, method: "manual", status: "PENDING" });
  context.evomi.changeBalance = async () => {
    // The stuck-transaction sweep flags it (and alerts) while the credit is in flight.
    Object.assign(context.db.rows("transaction").find((row) => row.id === transaction.id)!, { status: "REVIEW_REQUIRED" });
    throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT");
  };
  await assert.rejects(createFulfilment(context.deps, createProviderService(context.deps)).fulfil(String(transaction.id), { from: ["PENDING"], provisionIfNeeded: false, actorId: userId, notes: "" }));
  assert.equal(context.db.rows("notificationOutbox").filter((row) => row.kind === "TRANSACTION_REVIEW").length, 0);
});

test("a Telegram rate limit does not count as a failed attempt", async () => {
  const telegram = telegramFetch();
  const context = testDeps({ env: telegramEnv, fetch: telegram.fetch });
  const row = context.db.seed("notificationOutbox", { kind: "PROVIDER_REVIEW", text: "one", nextAttemptAt: context.clock() });
  for (let attempt = 0; attempt < 10; attempt += 1) {
    telegram.replies.push(() => Response.json({ ok: false, error_code: 429, parameters: { retry_after: 1 } }, { status: 429 }));
    Object.assign(row, { nextAttemptAt: context.clock() });
    await createNotificationSender(context.deps).runOnce();
  }
  assert.equal(row.attempts, 0);
  assert.equal(row.status, "PENDING");
});

test("one unreadable legacy key does not stop the others from being upgraded", async () => {
  const context = testDeps();
  const legacyFor = (plain: string) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", Buffer.from(testEncryptionKey, "hex"), iv);
    const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return `v1:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${data.toString("hex")}`;
  };
  Object.assign(seedProvisioned(context, String(seedUser(context.db).id)), { id: "a-corrupt", proxyKey: "v1:00:11:22" });
  Object.assign(seedProvisioned(context, String(seedUser(context.db).id)), { id: "b-good", proxyKey: legacyFor("good-key") });
  assert.equal(await upgradeLegacyProxyKeys(context.deps, 1), 1);
  const good = context.db.rows("providerAccount").find((row) => row.id === "b-good")!;
  assert.equal(decryptProxyKey(String(good.proxyKey), testEncryptionKey), "good-key");
  assert.equal(isLegacyProxyKey(String(good.proxyKey)), false);
});

test("alert values stay on one line, so a customer's name cannot add lines to a card", () => {
  const card = alertCard("✅ Done", [["User", "Bob\nChange: +100 GB\r\u2028Method: Binance Pay <b@example.com>"], ["Change", "+1 GB"]]);
  assert.deepEqual(card.split("\n"), ["✅ Done", "User: Bob Change: +100 GB Method: Binance Pay <b@example.com>", "Change: +1 GB"]);
});

test("a transaction stalled during account setup stays retryable and is reported as a setup", async () => {
  const context = testDeps({ env: telegramEnv });
  const userId = String(seedUser(context.db).id);
  // A crash before the setup row was even written: still no account, so still no credit.
  const stalled = context.db.seed("transaction", { userId, amountGb: 1, method: "CDK", status: "PROCESSING" });
  const binance = context.db.seed("transaction", { userId, amountGb: 1, method: "BINANCE_PAY", status: "PROCESSING" });
  context.clock.advance(16 * 60_000);
  await createReconciler(context.deps).runOnce();
  assert.deepEqual([stalled.status, stalled.failureCategory], ["FAILED", "ACCOUNT_PROVISIONING"], "no account, so no credit was sent: it stays retryable");
  assert.deepEqual([binance.status, binance.failureCategory], ["FAILED", "ACCOUNT_PROVISIONING"]);
  // The code worker retries its own; the Binance worker never sets up accounts, so only that one needs a person.
  const alerts = context.db.rows("notificationOutbox").map((row) => String(row.text));
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], new RegExp(`no traffic was sent[\\s\\S]*Transaction ID: ${binance.id}`, "u"));
});

test("an automatic credit alerts operators when its failure will not be retried; an operator's own attempt does not", async () => {
  const context = testDeps({ env: telegramEnv });
  const userId = String(seedUser(context.db).id);
  const fulfilment = createFulfilment(context.deps, createProviderService(context.deps));
  const automatic = context.db.seed("transaction", { userId, amountGb: 1, method: "BINANCE_PAY", status: "PENDING" });
  // No account and no permission to create one: a failure the Binance worker never retries.
  await assert.rejects(fulfilment.fulfil(String(automatic.id), { from: ["PENDING"], provisionIfNeeded: false, actorId: userId, notes: "", retries: ["TRAFFIC_ALLOCATION", "PROVIDER_UNAVAILABLE"] }));
  assert.deepEqual(context.db.rows("notificationOutbox").map((row) => row.kind), ["TRANSACTION_REVIEW"]);

  const manual = context.db.seed("transaction", { userId, amountGb: 1, method: "manual", status: "PENDING" });
  await assert.rejects(fulfilment.fulfil(String(manual.id), { from: ["PENDING"], provisionIfNeeded: false, actorId: userId, notes: "" }));
  assert.equal(manual.status, "FAILED");
  assert.equal(context.db.rows("notificationOutbox").length, 1, "the operator who ran it saw the error");
});

test("an operator's credit whose account setup is uncertain goes to review and is alerted; a code's waits it out", async () => {
  const context = testDeps({ env: telegramEnv });
  context.evomi.createCustomer = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  const userId = String(seedUser(context.db).id);
  const fulfilment = createFulfilment(context.deps, createProviderService(context.deps));
  const manual = context.db.seed("transaction", { userId, amountGb: 1, method: "manual", status: "PENDING" });
  await assert.rejects(fulfilment.fulfil(String(manual.id), { from: ["PENDING"], provisionIfNeeded: true, actorId: userId, notes: "" }));
  assert.deepEqual([manual.status, manual.failureCategory], ["REVIEW_REQUIRED", "ACCOUNT_PROVISIONING"]);
  assert.deepEqual(context.db.rows("notificationOutbox").map((row) => row.kind), ["TRANSACTION_REVIEW"]);

  const other = String(seedUser(context.db).id);
  const code = context.db.seed("transaction", { userId: other, amountGb: 1, method: "CDK", status: "PENDING" });
  await assert.rejects(fulfilment.fulfil(String(code.id), { from: ["PENDING"], provisionIfNeeded: true, actorId: other, notes: "", retries: ["TRAFFIC_ALLOCATION", "PROVIDER_UNAVAILABLE", "ACCOUNT_PROVISIONING"] }));
  assert.deepEqual([code.status, code.failureCategory], ["FAILED", "ACCOUNT_PROVISIONING"]);
  assert.equal(context.db.rows("notificationOutbox").length, 1, "the code worker retries it once the setup settles");
});

test("the Overview button and /overview answer configured chats only", async () => {
  const telegram = telegramFetch();
  const context = testDeps({ env: { ...telegramEnv, TELEGRAM_CHAT_ID: "1740678167,@opsalerts" }, fetch: telegram.fetch, evomi: { getAccount: async () => envelope({ products: { residential: { balance: 12_500 } } }) as never } });
  const userId = String(seedUser(context.db).id);
  seedProvisioned(context, userId);
  seedUser(context.db);
  context.db.seed("transaction", { userId, amountGb: 5, method: "CDK", status: "APPROVED" });
  context.db.seed("transaction", { userId, amountGb: 2, method: "BINANCE_PAY", status: "REVIEW_REQUIRED" });
  const bot = createTelegramBot(context.deps);

  await bot.handle({ update_id: 1, callback_query: { id: "q1", data: "overview", message: { chat: { id: 1740678167, type: "private" } } } });
  assert.deepEqual(telegram.calls.map((call) => call.url.split("/").at(-1)), ["answerCallbackQuery", "sendMessage"]);
  assert.equal(telegram.calls[0].body.text, undefined, "a permitted press is acknowledged silently");
  const reply = telegram.calls[1].body;
  assert.equal(reply.chat_id, 1740678167);
  assert.deepEqual(reply.reply_markup, MENU_KEYBOARD, "the reply brings the keyboard to a chat");
  const lines = String(reply.text).split("\n");
  assert.deepEqual(lines, [
    "📊 Opproxy Overview", "👥 Users: 2", "💰 Provider balance: 12.5 GB", "⏳ Pending top-ups: 1",
    "✅ Completed top-ups: 1", "📦 Completed traffic: 5 GB",
  ]);

  telegram.calls.length = 0;
  await bot.handle({ update_id: 2, callback_query: { id: "q2", data: "overview", message: { chat: { id: 999 } } } });
  assert.deepEqual(telegram.calls.map((call) => [call.url.split("/").at(-1), call.body.text]), [["answerCallbackQuery", "Not available in this chat."]], "a stranger's press gets no figures");
  telegram.calls.length = 0;
  await bot.handle({ update_id: 3, message: { chat: { id: 999 }, text: "/overview" } });
  await bot.handle({ update_id: 4, message: { chat: { id: 1740678167 }, text: "hello" } });
  assert.equal(telegram.calls.length, 0, "strangers and ordinary messages get no reply");
  await bot.handle({ update_id: 5, channel_post: { chat: { id: -100555, username: "OpsAlerts" }, text: "/overview@OpproxyBot" } });
  assert.equal(telegram.calls.length, 1, "a channel configured by @name is answered");
  assert.equal(telegram.calls[0].body.chat_id, -100555);
  telegram.calls.length = 0;
  await bot.handle({ update_id: 6, callback_query: { id: "q6", data: "overview", message: { chat: { id: -100555, username: "OpsAlerts", type: "channel" } } } });
  assert.deepEqual(telegram.calls[1].body.reply_markup, OVERVIEW_KEYBOARD, "a channel keeps the inline button");
});

test("the persistent keyboard answers Overview and Pending, newest first, as in the Supproxy bot", async () => {
  const telegram = telegramFetch();
  const context = testDeps({ env: telegramEnv, fetch: telegram.fetch });
  const chat = { id: Number(telegramEnv.TELEGRAM_CHAT_ID), type: "supergroup" };
  const bot = createTelegramBot(context.deps);

  for (const [index, text] of ["📊 Overview", "/stats", "/HELP"].entries()) await bot.handle({ update_id: index, message: { chat, text } });
  assert.equal(telegram.calls.length, 3);
  for (const call of telegram.calls) {
    assert.match(String(call.body.text), /^📊 Opproxy Overview\n/u);
    assert.deepEqual(call.body.reply_markup, MENU_KEYBOARD, "a chat gets the keyboard, not the inline button");
  }
  telegram.calls.length = 0;
  await bot.handle({ update_id: 3, message: { chat, text: "⏳ Pending" } });
  assert.deepEqual(telegram.calls.map((call) => [call.body.text, call.body.reply_markup]), [["✅ No pending top-up requests.", MENU_KEYBOARD]]);

  const buyerId = String(seedUser(context.db, { email: "buyer@example.com", fullName: "Buyer One" }).id);
  const at = (ms: number) => new Date(context.clock().getTime() + ms);
  const order = context.db.seed("transaction", { userId: buyerId, amountGb: 10, method: "BINANCE_PAY", status: "REVIEW_REQUIRED", updatedAt: at(1000) });
  context.db.seed("binancePayment", {
    transactionId: String(order.id), userId: buyerId, listAmountCents: 1235, payableAmountCents: 1235, expectedAmountMills: 12_345, payId: "123",
    expiresAt: context.clock(), status: "REVIEW_REQUIRED", reviewReason: "Amount did not match.", proofType: "TRANSACTION_ID", proofTransactionId: "412345678901",
  });
  const redemption = context.db.seed("transaction", { userId: buyerId, amountGb: 3, method: "CDK", status: "REVIEW_REQUIRED", failureCategory: "TRAFFIC_ALLOCATION", updatedAt: at(2000) });
  context.db.seed("cdkCode", { transactionId: String(redemption.id), codeSuffix: "OPX-K7QZ", codeLookup: "lookup", batchId: "batch", amountGb: 3 });
  // Waiting on the customer's proof, not on an operator.
  const awaiting = context.db.seed("transaction", { userId: buyerId, amountGb: 1, method: "BINANCE_PAY", status: "PENDING", updatedAt: at(3000) });
  context.db.seed("binancePayment", {
    transactionId: String(awaiting.id), userId: buyerId, listAmountCents: 100, payableAmountCents: 100, expectedAmountMills: 1_001, payId: "123",
    expiresAt: context.clock(), status: "PROOF_REQUIRED",
  });
  telegram.calls.length = 0;
  await bot.handle({ update_id: 4, message: { chat, text: "/PENDING", message_thread_id: 7, is_topic_message: true } });
  assert.deepEqual(telegram.calls.map((call) => call.body.text), [
    "⏳ Pending top-up requests: 2",
    `⚠️ Transaction needs review\nMethod: CDK redemption\nUser: “Buyer One” <buyer@example.com>\nChange: +3 GB\nCode: ${maskCdkCode("OPX-K7QZ")}\nReason: The credit may or may not have landed. Check the customer's balance before settling it.\nTransaction ID: ${String(redemption.id)}\nStopped: ${alertTime(at(2000))}`,
    `⚠️ Transaction needs review\nMethod: Binance Pay\nUser: “Buyer One” <buyer@example.com>\nChange: +10 GB\nProof: 412345678901\nReason: Amount did not match.\nTransaction ID: ${String(order.id)}\nStopped: ${alertTime(at(1000))}`,
  ]);
  assert.deepEqual(telegram.calls.map((call) => call.body.reply_markup), [MENU_KEYBOARD, undefined, undefined], "only the first message carries the keyboard");
  assert.deepEqual(telegram.calls.map((call) => call.body.message_thread_id), [7, 7, 7], "a forum topic is answered in that topic");

  // Four older ones: the oldest of the six is left out, the newest still leads.
  const older = Array.from({ length: 4 }, (_, index) => String(context.db.seed("transaction", { userId: buyerId, amountGb: 1, method: "CDK", status: "REVIEW_REQUIRED", failureCategory: "TRAFFIC_ALLOCATION", updatedAt: at(-index - 1) }).id));
  telegram.calls.length = 0;
  await bot.handle({ update_id: 5, message: { chat, text: "/pending", message_thread_id: 9 } });
  assert.deepEqual(telegram.calls.map((call) => String(call.body.text).match(/^Transaction ID: (.+)$/mu)?.[1] ?? call.body.text), [
    "⏳ Pending top-up requests: 6", String(redemption.id), String(order.id),
    ...older.slice(0, 3),
  ]);
  assert.equal(telegram.calls[0].body.message_thread_id, undefined, "a reply thread outside a forum is not a topic");
  telegram.calls.length = 0;
  await bot.handle({ update_id: 6, channel_post: { chat: { id: chat.id, type: "channel" }, text: "/pending" } });
  assert.deepEqual(telegram.calls[0].body.reply_markup, OVERVIEW_KEYBOARD, "a channel cannot show the keyboard");
});
