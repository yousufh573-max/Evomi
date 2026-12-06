import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { maxLoginAttempts, takeLoginAttempt, throttleKey } from "../../src/auth/throttle.ts";
import type { AppDeps } from "../../src/deps.ts";
import { loadConfig } from "../../src/config.ts";
import { createProviderService } from "../../src/provider/service.ts";
import { createFulfilment } from "../../src/billing/fulfilment.ts";
import { reserveCoupon } from "../../src/billing/coupons.ts";
import { createCdkService } from "../../src/billing/cdks.ts";
import { createCorrections } from "../../src/billing/corrections.ts";
import { cdkKeys, cdkLookup, cdkSuffix, encryptCdkCode, generateCdkCode, normalizeCdkCode } from "../../src/billing/cdk-codes.ts";
import { createBinance } from "../../src/billing/binance-payments.ts";
import { encryptWithKey, purposeKey } from "../../src/secrets.ts";
import { fakeEvomi, testEncryptionKey } from "../helpers/fakes.ts";

// Runs only through `pnpm test:db`, which points DATABASE_URL at TEST_DATABASE_URL.
const backend = fileURLToPath(new URL("../../", import.meta.url));
const databaseUrl = process.env.DATABASE_URL ?? "";
const db = new PrismaClient({ datasourceUrl: databaseUrl });
const prisma = (args: string[]) => execFileSync(process.execPath, [fileURLToPath(new URL("../../node_modules/prisma/build/index.js", import.meta.url)), ...args], {
  cwd: backend, env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8", stdio: "pipe",
});

function deps(evomi = fakeEvomi()): AppDeps {
  const env = { PROXY_KEY_ENCRYPTION_KEY: testEncryptionKey, PROXY_HOST: "gw.example.test", EVOMI_WRITES_ENABLED: "true", EVOMI_BALANCE_UNIT_CONFIRMED: "true" };
  return { db, evomi, config: loadConfig(env), env, fetch, now: () => new Date() };
}

before(() => { prisma(["migrate", "deploy"]); });
// Every table name is schema-qualified, so truncation can only ever reach the test schema.
const testSchema = new URL(databaseUrl).searchParams.get("schema") ?? "public";
if (!/^[A-Za-z0-9_]+$/u.test(testSchema)) throw new Error("Unexpected test schema name.");
if (testSchema === "public" && !/test/iu.test(new URL(databaseUrl).pathname)) throw new Error("Refusing to truncate a public schema outside a test database.");
const TABLES = ["User", "ProviderAccount", "ProviderAction", "ProviderWriteLock", "ProvisionAttempt", "Session", "Transaction", "AuditLog", "AuthActivity", "PlatformSettings", "AuthThrottle", "Coupon", "CouponUsage", "CdkBatch", "CdkCode", "BinanceSettings", "BinancePayment", "PaymentProofImage", "NotificationOutbox"];

beforeEach(async () => {
  await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((table) => `"${testSchema}"."${table}"`).join(", ")} CASCADE`);
});
after(() => db.$disconnect());

const createUser = (email = `u${Math.random().toString(16).slice(2)}@example.com`, role: "USER" | "ADMIN" = "USER") =>
  db.user.create({ data: { email, passwordHash: "x", role } });

test("the migrated database matches the Prisma schema exactly", () => {
  const diff = spawnSync(process.execPath, [fileURLToPath(new URL("../../node_modules/prisma/build/index.js", import.meta.url)), "migrate", "diff", "--from-url", databaseUrl, "--to-schema-datamodel", "prisma/schema.prisma", "--exit-code"], { cwd: backend, encoding: "utf8" });
  assert.equal(diff.status, 0, diff.stdout || diff.stderr);
});

test("idempotency keys, write locks, and provision attempts are unique in PostgreSQL", async () => {
  const user = await createUser();
  await db.providerAction.create({ data: { userId: user.id, idempotencyKey: "dup-key", amountMb: 1, balanceBeforeMb: 0 } });
  await assert.rejects(db.providerAction.create({ data: { userId: user.id, idempotencyKey: "dup-key", amountMb: 1, balanceBeforeMb: 0 } }), { code: "P2002" });
  await db.providerWriteLock.create({ data: { userId: user.id, actionId: "a" } });
  await assert.rejects(db.providerWriteLock.create({ data: { userId: user.id, actionId: "b" } }), { code: "P2002" });
  await db.provisionAttempt.create({ data: { userId: user.id, username: "op_x" } });
  await assert.rejects(db.provisionAttempt.create({ data: { userId: user.id, username: "op_y" } }), { code: "P2002" });
});

test("concurrent credits for one customer make exactly one provider write", async () => {
  const user = await createUser();
  await db.providerAccount.create({ data: { userId: user.id, username: "op_race", proxyKey: "v1:a:b:c", residentialMb: 1000 } });
  const evomi = fakeEvomi();
  const service = createProviderService(deps(evomi));
  const results = await Promise.allSettled(Array.from({ length: 5 }, (_, index) => service.addResidentialTraffic(user.id, 1, `race-key-${index}`, user.id, "note")));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(evomi.calls.filter((call) => call.method === "changeBalance").length, 1);
  assert.equal(await db.providerAction.count(), 1, "losing transactions roll back their actions");
  assert.equal(await db.providerWriteLock.count(), 0);
});

test("concurrent provisioning creates one provider account", async () => {
  const user = await createUser("buyer@example.com");
  const evomi = fakeEvomi();
  const service = createProviderService(deps(evomi));
  await Promise.allSettled([service.provisionAccount(user), service.provisionAccount(user), service.provisionAccount(user)]);
  assert.equal(evomi.calls.filter((call) => call.method === "createCustomer").length, 1);
  assert.equal(await db.providerAccount.count(), 1);
});

test("concurrent login attempts are all counted, and only the allowed number pass", async () => {
  const key = throttleKey("203.0.113.9", "buyer@example.com");
  const now = () => new Date();
  const results = await Promise.allSettled(Array.from({ length: 25 }, () => takeLoginAttempt({ db, now }, key)));
  const state = await db.authThrottle.findUniqueOrThrow({ where: { key } });
  assert.equal(state.attempts, 25);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, maxLoginAttempts);
});

test("deleting a user removes their sessions and keeps their audit history", async () => {
  const user = await createUser();
  await db.session.create({ data: { userId: user.id, tokenHash: "h", expiresAt: new Date(Date.now() + 60_000) } });
  const audit = await db.auditLog.create({ data: { userId: user.id, action: "TEST" } });
  await db.user.delete({ where: { id: user.id } });
  assert.equal(await db.session.count(), 0);
  assert.equal((await db.auditLog.findUniqueOrThrow({ where: { id: audit.id } })).userId, null);
});

test("administrator bootstrap creates one admin and refuses unsafe repeats", async () => {
  const script = fileURLToPath(new URL("../../src/scripts/bootstrap-admin.ts", import.meta.url));
  const hash = await bcrypt.hash("bootstrap password", 12);
  const run = (env: Record<string, string>) => spawnSync(process.execPath, [script], {
    cwd: backend, encoding: "utf8",
    env: { PATH: process.env.PATH ?? "", SYSTEMROOT: process.env.SYSTEMROOT ?? "", NODE_ENV: "test", DATABASE_URL: databaseUrl, ...env },
  });
  await createUser("customer@example.com");
  assert.match(run({ ADMIN_BOOTSTRAP_EMAIL: "admin@example.com", ADMIN_BOOTSTRAP_PASSWORD_HASH: await bcrypt.hash("weak", 10) }).stderr, /cost 12 to 15/u);
  assert.match(run({ ADMIN_BOOTSTRAP_EMAIL: "customer@example.com", ADMIN_BOOTSTRAP_PASSWORD_HASH: hash }).stderr, /belongs to a customer/u);
  const created = run({ ADMIN_BOOTSTRAP_EMAIL: " Admin@Example.com ", ADMIN_BOOTSTRAP_PASSWORD_HASH: hash });
  assert.equal(created.status, 0, created.stderr);
  assert.equal((await db.user.findUniqueOrThrow({ where: { email: "admin@example.com" } })).role, "ADMIN");
  assert.match(run({ ADMIN_BOOTSTRAP_EMAIL: "second@example.com", ADMIN_BOOTSTRAP_PASSWORD_HASH: hash }).stderr, /already exists/u);
  assert.equal(await db.user.count({ where: { role: "ADMIN" } }), 1);
});

test("concurrent approvals of one transaction credit it exactly once", async () => {
  const user = await createUser("buyer@example.com");
  await db.providerAccount.create({ data: { userId: user.id, username: "op_tx_race", proxyKey: "v1:a:b:c", residentialMb: 1000 } });
  const transaction = await db.transaction.create({ data: { userId: user.id, amountGb: 2, status: "PENDING", method: "admin" } });
  const evomi = fakeEvomi();
  const appDeps = deps(evomi);
  const fulfilment = createFulfilment(appDeps, createProviderService(appDeps));
  const results = await Promise.allSettled(Array.from({ length: 4 }, () => fulfilment.fulfil(transaction.id, { from: ["PENDING"], provisionIfNeeded: false, actorId: user.id, notes: "" })));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(evomi.calls.filter((call) => call.method === "changeBalance").length, 1);
  assert.equal((await db.transaction.findUniqueOrThrow({ where: { id: transaction.id } })).status, "APPROVED");
});

test("concurrent approvals for one customer never leave a payment wrongly marked", async () => {
  const user = await createUser("buyer@example.com");
  await db.providerAccount.create({ data: { userId: user.id, username: "op_multi", proxyKey: "v1:a:b:c", residentialMb: 0 } });
  const transactions = await Promise.all([1, 2, 3].map((amountGb) => db.transaction.create({ data: { userId: user.id, amountGb, status: "PENDING", method: "admin" } })));
  const evomi = fakeEvomi();
  const appDeps = deps(evomi);
  const fulfilment = createFulfilment(appDeps, createProviderService(appDeps));
  await Promise.allSettled(transactions.map((transaction) => fulfilment.fulfil(transaction.id, { from: ["PENDING"], provisionIfNeeded: false, actorId: user.id, notes: "" })));
  const settled = await db.transaction.findMany({ where: { userId: user.id } });
  const credits = evomi.calls.filter((call) => call.method === "changeBalance").length;
  // Each payment is either credited once or failed with nothing sent; the per-customer lock decides who goes first.
  assert.equal(settled.filter((row) => row.status === "APPROVED").length, credits);
  assert.ok(settled.every((row) => row.status === "APPROVED" || row.status === "FAILED"));
  assert.equal(await db.providerAction.count({ where: { status: "APPLIED" } }), credits);
});

test("the new transaction statuses and sign-in activity store in PostgreSQL", async () => {
  const user = await createUser();
  for (const status of ["PROCESSING", "REVIEW_REQUIRED", "FAILED"] as const) {
    await db.transaction.create({ data: { userId: user.id, amountGb: 1, status } });
  }
  assert.equal(await db.transaction.count({ where: { status: { in: ["PROCESSING", "REVIEW_REQUIRED", "FAILED"] } } }), 3);
  await db.authActivity.create({ data: { userId: user.id, emailFingerprint: "abc", event: "LOGIN", outcome: "ROLE_DENIED", surface: "ADMIN", ipAddress: "127.0.0.1" } });
  await db.user.delete({ where: { id: user.id } });
  assert.equal((await db.authActivity.findFirstOrThrow()).userId, null, "activity history outlives a deleted account");
});

test("concurrent coupon reservations never exceed the total or per-customer limit", async () => {
  const app = deps();
  const coupon = await db.coupon.create({ data: { code: "RACE", discountPercent: 20, minimumRateCents: 50, maxUses: 2, perUserLimit: 2 } });
  const reserveFor = async (userId: string) => {
    const transaction = await db.transaction.create({ data: { userId, amountGb: 10 } });
    return db.$transaction((tx) => reserveCoupon(app, tx, { userId, transactionId: transaction.id, amountGb: 10, code: "race" }));
  };
  const users = await Promise.all(Array.from({ length: 6 }, () => createUser()));
  const results = await Promise.allSettled(users.map((user) => reserveFor(user.id)));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 2);
  assert.equal(await db.couponUsage.count({ where: { couponId: coupon.id } }), 2);

  await db.coupon.create({ data: { code: "ONCE", discountPercent: 20, minimumRateCents: 50, perUserLimit: 1 } });
  const buyer = await createUser();
  const orders = await Promise.all(Array.from({ length: 4 }, () => db.transaction.create({ data: { userId: buyer.id, amountGb: 10 } })));
  const mine = await Promise.allSettled(orders.map((order) => db.$transaction((tx) => reserveCoupon(app, tx, { userId: buyer.id, transactionId: order.id, amountGb: 10, code: "ONCE" }))));
  assert.equal(mine.filter((result) => result.status === "fulfilled").length, 1);
  await assert.rejects(db.coupon.delete({ where: { id: coupon.id } }), "a used coupon cannot be deleted");
});

test("concurrent redemptions of one code credit exactly one customer once", async () => {
  const evomi = fakeEvomi();
  const app = deps(evomi);
  const provider = createProviderService(app);
  const cdks = createCdkService(app, createFulfilment(app, provider), createCorrections(app, provider));
  const keys = cdkKeys(testEncryptionKey);
  const plain = generateCdkCode(2);
  const normalized = normalizeCdkCode(plain);
  const batch = await db.cdkBatch.create({ data: { amountGb: 2 } });
  const code = await db.cdkCode.create({ data: { batchId: batch.id, codeEncrypted: encryptCdkCode(normalized, keys), codeLookup: cdkLookup(normalized, keys), codeSuffix: cdkSuffix(normalized) } });
  const users = await Promise.all(Array.from({ length: 4 }, async (_, index) => {
    const user = await createUser();
    await db.providerAccount.create({ data: { userId: user.id, username: `op_cdk_${index}`, proxyKey: "v1:a:b:c", residentialMb: 1000 } });
    return user;
  }));
  const results = await Promise.allSettled(users.map((user) => cdks.redeem(user.id, plain)));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(await db.transaction.count({ where: { method: "CDK" } }), 1);
  assert.equal(evomi.calls.filter((call) => call.method === "changeBalance").length, 1);
  const claimed = await db.cdkCode.findUniqueOrThrow({ where: { id: code.id }, include: { transaction: true } });
  assert.equal(claimed.status, "CLAIMED");
  assert.equal(claimed.transaction?.status, "APPROVED");
  await assert.rejects(db.cdkCode.create({ data: { batchId: batch.id, codeEncrypted: "x", codeLookup: code.codeLookup, codeSuffix: "0000" } }), { code: "P2002" });
});

test("concurrent checkouts get distinct exact amounts and one open order per customer", async () => {
  const app = deps();
  const key = purposeKey(testEncryptionKey, "binance-credentials");
  await db.binanceSettings.create({ data: { id: 1, enabled: true, payId: "123456789", apiKeyEncrypted: encryptWithKey("k", key), apiSecretEncrypted: encryptWithKey("s", key) } });
  const { payments } = createBinance(app, createFulfilment(app, createProviderService(app)));
  const users = await Promise.all(Array.from({ length: 6 }, () => createUser()));
  const created = await Promise.all(users.map((user) => payments.create(user.id, 10, undefined)));
  assert.equal(new Set(created.map((payment) => payment.exactAmountUsdt)).size, 6, "every open order has its own amount");

  const buyer = await createUser();
  const mine = await Promise.allSettled(Array.from({ length: 4 }, () => payments.create(buyer.id, 5, undefined)));
  assert.equal(mine.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(await db.transaction.count({ where: { userId: buyer.id } }), 1, "refused checkouts leave no transaction");

  // Screenshots round-trip as bytes, and one image cannot prove two orders.
  const [first, second] = await db.binancePayment.findMany({ take: 2 });
  await db.paymentProofImage.create({ data: { paymentId: first.id, mimeType: "image/png", sha256: "same", bytes: new Uint8Array([1, 2, 3]) } });
  assert.deepEqual([...(await db.paymentProofImage.findUniqueOrThrow({ where: { paymentId: first.id } })).bytes], [1, 2, 3]);
  await assert.rejects(db.paymentProofImage.create({ data: { paymentId: second.id, mimeType: "image/png", sha256: "same", bytes: new Uint8Array([1]) } }), { code: "P2002" });
  await assert.rejects(db.user.delete({ where: { id: buyer.id } }), "payment records keep their customer");
});
