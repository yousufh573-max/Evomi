import assert from "node:assert/strict";
import { after, test } from "node:test";
import {
  CDK_ALPHABET, cdkKeys, cdkLookup, cdkSuffix, decryptCdkCode, encryptCdkCode, generateCdkCode, isValidCdkCode, maskCdkCode, normalizeCdkCode, parseCdkCode,
} from "../src/billing/cdk-codes.ts";
import { createCdkService, QUEUED_REDEMPTION_MS } from "../src/billing/cdks.ts";
import { createCorrections } from "../src/billing/corrections.ts";
import { createFulfilment } from "../src/billing/fulfilment.ts";
import { FAILED_RETRY_MS } from "../src/billing/retry-policy.ts";
import { EvomiError } from "../src/provider/evomi-error.ts";
import { createReconciler } from "../src/provider/reconciliation.ts";
import { STALE_PENDING_MS } from "../src/provider/reconciliation-policy.ts";
import { createProviderService } from "../src/provider/service.ts";
import { decryptProxyKey } from "../src/secrets.ts";
import { customer, envelope, seedProvisioned, seedSession, seedUser, testDeps, testEncryptionKey, type TestContext } from "./helpers/fakes.ts";
import { startApp, type TestApp } from "./helpers/http.ts";

const apps: TestApp[] = [];
after(() => Promise.all(apps.map((app) => app.close())));

const quiet = async <T>(run: () => Promise<T>) => {
  const original = { error: console.error, log: console.log };
  console.error = () => {};
  console.log = () => {};
  try { return await run(); } finally { Object.assign(console, original); }
};

const keys = cdkKeys(testEncryptionKey);
/** A current code: the amount, then seven groups of four unambiguous characters. */
const CODE_FORMAT = /^OP([1-9][0-9]{0,2})-(?:[2-9A-HJ-NP-Z]{4}-){6}[2-9A-HJ-NP-Z]{4}$/u;
type Seeded = { plain: string; id: string; batchId: string };

async function setup(options: Parameters<typeof testDeps>[0] = {}) {
  const context = testDeps(options);
  const app = await startApp(context.deps);
  apps.push(app);
  const admin = seedUser(context.db, { email: "admin@example.com", role: "ADMIN" });
  const buyer = seedUser(context.db, { email: "buyer@example.com" });
  const buyerId = String(buyer.id);
  const seedCdk = (data: { amountGb?: number; expiresAt?: Date | null; status?: string; label?: string | null; batchId?: string; plain?: string } = {}): Seeded => {
    const batchId = data.batchId ?? String(context.db.seed("cdkBatch", { amountGb: data.amountGb ?? 2, label: data.label ?? null, expiresAt: data.expiresAt ?? null }).id);
    const batchGb = Number(context.db.rows("cdkBatch").find((row) => row.id === batchId)!.amountGb);
    const plain = data.plain ?? generateCdkCode(batchGb);
    const normalized = normalizeCdkCode(plain);
    const row = context.db.seed("cdkCode", {
      batchId, codeEncrypted: encryptCdkCode(normalized, keys), codeLookup: cdkLookup(normalized, keys), codeSuffix: cdkSuffix(normalized),
      expiresAt: data.expiresAt ?? null, status: data.status ?? "ACTIVE",
    });
    return { plain, id: String(row.id), batchId };
  };
  return {
    ...context, app, buyerId, adminId: String(admin.id), seedCdk,
    cookie: seedSession(context, String(admin.id)), buyerCookie: seedSession(context, buyerId, "buyer-token"),
    redeem: (code: string, cookie?: string) => app.post("/api/user/cdks/redeem", { cookie: cookie ?? seedSession(context, buyerId, "buyer-token-2"), body: { code, turnstileToken: "token-value-123" } }),
    code: (id: string) => context.db.rows("cdkCode").find((row) => row.id === id)!,
  } as TestContext & {
    app: TestApp; buyerId: string; adminId: string; cookie: string; buyerCookie: string; seedCdk: typeof seedCdk;
    redeem: (code: string, cookie?: string) => ReturnType<TestApp["post"]>; code: (id: string) => Record<string, unknown>;
  };
}

/** A claimed code row for a seeded transaction, as a redemption would leave it. */
function claimedCode(context: TestContext, transactionId: string) {
  const normalized = normalizeCdkCode(generateCdkCode(1));
  const batch = context.db.seed("cdkBatch", { amountGb: 1 });
  return context.db.seed("cdkCode", { batchId: batch.id, codeEncrypted: encryptCdkCode(normalized, keys), codeLookup: cdkLookup(normalized, keys), codeSuffix: cdkSuffix(normalized), status: "CLAIMED", transactionId });
}

function service(context: TestContext) {
  const provider = createProviderService(context.deps);
  return createCdkService(context.deps, createFulfilment(context.deps, provider), createCorrections(context.deps, provider));
}

test("codes carry their amount, are random, typed loosely, stored encrypted under a purpose key, and shown masked", () => {
  assert.equal(CDK_ALPHABET.length, 32);
  assert.equal(new Set(CDK_ALPHABET).size, 32);
  for (const ambiguous of ["0", "1", "I", "O"]) assert.equal(CDK_ALPHABET.includes(ambiguous), false, ambiguous);
  for (const amount of [1, 25, 100]) {
    const code = generateCdkCode(amount);
    assert.match(code, CODE_FORMAT);
    assert.ok(code.startsWith(`OP${amount}-`), code);
    assert.deepEqual(parseCdkCode(normalizeCdkCode(code))?.amountGb, amount);
  }
  for (const amount of [0, -1, 1.5, 1000, Number.NaN]) assert.throws(() => generateCdkCode(amount), RangeError, String(amount));

  const codes = new Set(Array.from({ length: 2000 }, () => generateCdkCode(5)));
  assert.equal(codes.size, 2000, "no collisions");
  const counts = new Map<string, number>();
  for (const code of codes) {
    assert.match(code, CODE_FORMAT);
    for (const char of code.slice("OP5-".length).replaceAll("-", "")) counts.set(char, (counts.get(char) ?? 0) + 1);
  }
  // 56,000 random characters: every symbol appears, each near its expected 1,750.
  assert.equal(counts.size, 32, "every symbol is used");
  for (const [char, count] of counts) assert.ok(count > 1450 && count < 2050, `${char}: ${count}`);

  const plain = [...codes][0];
  const normalized = normalizeCdkCode(plain);
  assert.equal(normalized.length, "OP5".length + 28);
  assert.equal(normalizeCdkCode(`  ${plain.toLowerCase().replaceAll("-", " ")} `), normalized, "case, spaces, and dashes do not matter");
  assert.equal(normalizeCdkCode(plain.replaceAll("-", "")), normalized);
  assert.ok(isValidCdkCode(normalized));
  const random = normalized.slice(3);
  for (const invalid of ["", "OP5-1234", "OP-1234", `${normalized}O`, normalized.slice(0, -1), `OP0${random}`, `OP1000${random}`, `OP${random}`,
    normalized.replace("OP", "CDK"), normalized.replace("OP", "SUP"), `${normalized.slice(0, -1)}O`, `${normalized.slice(0, -1)}1`]) {
    assert.equal(isValidCdkCode(normalizeCdkCode(invalid)), false, invalid);
  }
  assert.equal(normalizeCdkCode(42), "");
  assert.equal(normalizeCdkCode("x".repeat(201)), "");
  // One extra symbol can read as a code for another amount: well formed, but its lookup finds nothing.
  assert.equal(parseCdkCode(`OP5${random}`)?.amountGb, 5);

  const first = encryptCdkCode(normalized, keys), second = encryptCdkCode(normalized, keys);
  assert.notEqual(first, second, "encryption is not deterministic");
  assert.equal(decryptCdkCode(first, keys), plain);
  assert.equal(first.includes(random), false);
  assert.throws(() => decryptProxyKey(first, testEncryptionKey), "the master key itself cannot decrypt a code");
  assert.throws(() => decryptCdkCode(first, cdkKeys("f".repeat(64))));
  const [version, iv, tag, body] = first.split(":");
  assert.throws(() => decryptCdkCode([version, iv, tag, `${body.slice(0, -2)}${body.endsWith("00") ? "11" : "00"}`].join(":"), keys), "tampering is detected");
  assert.throws(() => decryptCdkCode(`${first}:extra`, keys));

  assert.equal(cdkLookup(normalized, keys), cdkLookup(normalizeCdkCode(plain.toLowerCase()), keys));
  assert.notEqual(cdkLookup(normalized, keys), cdkLookup(`OP6${random}`, keys), "the amount is part of the lookup");
  assert.notEqual(cdkLookup(normalized, keys), cdkLookup(normalized, cdkKeys("f".repeat(64))));
  assert.equal(cdkSuffix(normalized), `OP5-${plain.slice(-4)}`);
  const masked = maskCdkCode(cdkSuffix(normalized));
  assert.equal(masked, `OP5-${Array(6).fill("••••").join("-")}-${plain.slice(-4)}`, "only the prefix and last four characters are visible");
  assert.equal(maskCdkCode(cdkSuffix(normalizeCdkCode(generateCdkCode(100)))).startsWith("OP100-••••-"), true);
  assert.throws(() => cdkSuffix("OP5-1234"));
  assert.throws(() => encryptCdkCode("not a code", keys));
});

test("codes in the earlier CDK- format are still accepted, formatted, and masked", () => {
  const legacy = `CDK-${Array.from({ length: 8 }, (_, index) => `${index}A${index}F`).join("-")}`;
  const normalized = normalizeCdkCode(legacy.toLowerCase().replaceAll("-", " "));
  assert.equal(normalized, legacy.replaceAll("-", ""));
  assert.ok(isValidCdkCode(normalized));
  assert.deepEqual(parseCdkCode(normalized), { format: "legacy", amountGb: null, random: normalized.slice(3) });
  assert.equal(decryptCdkCode(encryptCdkCode(normalized, keys), keys), legacy);
  assert.equal(cdkSuffix(normalized), "7A7F");
  assert.equal(maskCdkCode(cdkSuffix(normalized)), `CDK-${Array(7).fill("••••").join("-")}-7A7F`);
  assert.equal(isValidCdkCode(normalizeCdkCode(legacy.slice(0, -1))), false);
});

test("a batch returns its codes once and stores only ciphertext and lookups", async () => {
  const context = await setup({ evomi: { async getAccount() { return envelope({ username: "reseller", created_at: "", updated_at: "", products: { residential: { balance: 3000 } } }); } } });
  const created = await context.app.post("/api/admin/cdk-batches", { cookie: context.cookie, body: { quantity: 3, amountGB: 2, label: "  Launch  ", expiresAt: new Date(context.clock().getTime() + 86_400_000).toISOString() } });
  assert.equal(created.status, 201);
  const codes = created.body.codes as string[];
  assert.equal(codes.length, 3);
  for (const code of codes) assert.ok(CODE_FORMAT.test(code) && code.startsWith("OP2-"), code);
  assert.equal(created.body.capacityWarning, "The reseller balance (3.0 GB) is below this batch's total of 6 GB.");
  const stored = context.db.rows("cdkCode");
  assert.equal(stored.length, 3);
  const dump = JSON.stringify(context.db.tables);
  for (const code of codes) {
    assert.equal(dump.includes(code), false, "the plaintext code is not stored");
    assert.equal(dump.includes(normalizeCdkCode(code)), false);
    assert.ok(stored.some((row) => row.codeLookup === cdkLookup(normalizeCdkCode(code), keys)));
  }
  assert.equal(context.db.rows("cdkBatch")[0].label, "Launch");
  assert.ok(stored.every((row) => (row.expiresAt as Date).getTime() === (context.db.rows("cdkBatch")[0].expiresAt as Date).getTime()));
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "CDK_BATCH_CREATED"));
  assert.equal(created.headers.get("cache-control"), "no-store");

  const enough = await context.app.post("/api/admin/cdk-batches", { cookie: context.cookie, body: { quantity: 1, amountGB: 1 } });
  assert.equal(enough.body.capacityWarning, null);
  assert.ok((enough.body.codes as string[])[0].startsWith("OP1-"));
  const largest = await context.app.post("/api/admin/cdk-batches", { cookie: context.cookie, body: { quantity: 2, amountGB: 100 } });
  assert.equal(largest.status, 201, "100 GB is the largest code");
  for (const code of largest.body.codes as string[]) assert.ok(CODE_FORMAT.test(code) && code.startsWith("OP100-"), code);
  const tooLarge = await context.app.post("/api/admin/cdk-batches", { cookie: context.cookie, body: { quantity: 1, amountGB: 101 } });
  assert.deepEqual([tooLarge.status, tooLarge.body.error], [400, "amountGB must be a whole number from 1 to 100."]);
  context.evomi.getAccount = async () => { throw new EvomiError("down", 503, "EVOMI_UNREACHABLE"); };
  const unread = await context.app.post("/api/admin/cdk-batches", { cookie: context.cookie, body: { quantity: 1, amountGB: 1 } });
  assert.equal(unread.status, 201, "a capacity check failure never blocks creation");
  assert.match(String(unread.body.capacityWarning), /could not be read/u);

  for (const body of [{ quantity: 0, amountGB: 1 }, { quantity: 101, amountGB: 1 }, { quantity: 1, amountGB: 0 }, { quantity: 1, amountGB: 101 }, { quantity: 1, amountGB: 1000 }, { quantity: 1.5, amountGB: 1 },
    { quantity: 1, amountGB: 1, expiresAt: new Date(context.clock().getTime()).toISOString() }, { quantity: 1, amountGB: 1, expiresAt: "soon" }, { quantity: 1, amountGB: 1, label: "x".repeat(121) }]) {
    assert.equal((await context.app.post("/api/admin/cdk-batches", { cookie: context.cookie, body })).status, 400, JSON.stringify(body));
  }
});

test("the code list is masked, filterable by display status, and searchable", async () => {
  const context = await setup();
  const now = context.clock().getTime();
  const active = context.seedCdk({ label: "Partner promo" });
  const expired = context.seedCdk({ expiresAt: new Date(now - 1) });
  const disabled = context.seedCdk({ status: "DISABLED" });
  const redeemed = context.seedCdk();
  const transaction = context.db.seed("transaction", { userId: context.buyerId, amountGb: 2, method: "CDK", status: "APPROVED" });
  Object.assign(context.code(redeemed.id), { status: "CLAIMED", redeemerId: context.buyerId, transactionId: transaction.id, redeemedAt: new Date(now) });

  const list = async (query: string) => (await context.app.get(`/api/admin/cdks?page=1&limit=20${query}`, { cookie: context.cookie })).body.codes as Array<Record<string, unknown>>;
  const all = await list("");
  assert.equal(all.length, 4);
  for (const row of all) assert.match(String(row.code), /^OP2-(••••-){6}[2-9A-HJ-NP-Z]{4}$/u);
  assert.ok(all.some((row) => row.id === active.id && String(row.code).endsWith(active.plain.slice(-4))));
  assert.equal(JSON.stringify(all).includes(normalizeCdkCode(active.plain).slice(3, 20)), false);
  const statusOf = Object.fromEntries(all.map((row) => [row.id, row.status]));
  assert.deepEqual([statusOf[active.id], statusOf[expired.id], statusOf[disabled.id], statusOf[redeemed.id]], ["ACTIVE", "EXPIRED", "DISABLED", "REDEEMED"]);

  for (const [status, id] of [["ACTIVE", active.id], ["EXPIRED", expired.id], ["DISABLED", disabled.id], ["REDEEMED", redeemed.id]]) {
    assert.deepEqual((await list(`&status=${status}`)).map((row) => row.id), [id], status);
  }
  assert.deepEqual(await list("&status=RESOLVING"), []);
  assert.equal((await context.app.get("/api/admin/cdks?status=bogus", { cookie: context.cookie })).status, 400);

  const byCode = await list(`&search=${encodeURIComponent(active.plain.toLowerCase())}`);
  assert.deepEqual(byCode.map((row) => row.id), [active.id], "a full code is found by its lookup hash");
  assert.deepEqual((await list(`&search=${encodeURIComponent(active.plain.replaceAll("-", " "))}`)).map((row) => row.id), [active.id], "typed loosely");
  assert.deepEqual((await list(`&search=${active.plain.slice(-4)}`)).map((row) => row.id), [active.id], "or by its last characters");
  assert.deepEqual((await list(`&search=${active.plain.slice(-3).toLowerCase()}`)).map((row) => row.id), [active.id]);
  const wrongAmount = `OP3-${active.plain.slice("OP2-".length)}`;
  assert.deepEqual(await list(`&search=${encodeURIComponent(wrongAmount)}`), [], "a full code with another amount is not this code");
  assert.deepEqual((await list("&search=partner")).map((row) => row.id), [active.id]);
  assert.deepEqual((await list("&search=buyer@")).map((row) => row.id), [redeemed.id]);
  assert.deepEqual((await list(`&search=${transaction.id}`)).map((row) => row.id), [redeemed.id]);
  const row = (await list(`&search=${transaction.id}`))[0] as { redeemer: { email: string }; transaction: { status: string } };
  assert.equal(row.redeemer.email, "buyer@example.com");
  assert.equal(row.transaction.status, "completed");

  const batches = await context.app.get("/api/admin/cdk-batches?search=partner", { cookie: context.cookie });
  assert.deepEqual((batches.body.batches as Array<{ id: string; activeCodeCount: number }>).map((batch) => [batch.id, batch.activeCodeCount]), [[active.batchId, 1]]);
  const expiredBatch = (await context.app.get(`/api/admin/cdk-batches?search=${expired.batchId}`, { cookie: context.cookie })).body.batches as Array<{ activeCodeCount: number }>;
  assert.equal(expiredBatch[0].activeCodeCount, 0, "codes in an expired batch are not active");
});

test("reveal and export return plaintext and are audited every time; disabling is for unused codes only", async () => {
  const context = await setup();
  const first = context.seedCdk({ label: "Pack" });
  const second = context.seedCdk({ batchId: first.batchId });
  const revealed = await context.app.post(`/api/admin/cdks/${first.id}/reveal`, { cookie: context.cookie });
  assert.equal(revealed.body.code, first.plain);
  const exported = await context.app.post(`/api/admin/cdk-batches/${first.batchId}/export`, { cookie: context.cookie });
  assert.deepEqual(new Set(exported.body.codes as string[]), new Set([first.plain, second.plain]));
  assert.deepEqual(context.db.rows("auditLog").map((entry) => entry.action), ["CDK_REVEALED", "CDK_BATCH_EXPORTED"]);
  assert.equal((await context.app.post("/api/admin/cdks/missing/reveal", { cookie: context.cookie })).status, 404);
  assert.equal((await context.app.post("/api/admin/cdk-batches/missing/export", { cookie: context.cookie })).status, 404);

  assert.deepEqual((await context.app.post(`/api/admin/cdks/${first.id}/disable`, { cookie: context.cookie })).body, { success: true });
  const again = await context.app.post(`/api/admin/cdks/${first.id}/disable`, { cookie: context.cookie });
  assert.deepEqual([again.status, again.body.code], [409, "CDK_NOT_ACTIVE"]);
  assert.equal((await context.app.post("/api/admin/cdks/missing/disable", { cookie: context.cookie })).status, 404);
  context.seedCdk({ batchId: first.batchId, status: "CLAIMED" });
  const batch = await context.app.post(`/api/admin/cdk-batches/${first.batchId}/disable`, { cookie: context.cookie });
  assert.deepEqual(batch.body, { success: true, disabledCount: 1 }, "claimed codes are left alone");
  assert.deepEqual(context.db.rows("cdkCode").map((row) => row.status).sort(), ["CLAIMED", "DISABLED", "DISABLED"]);

  for (const [method, path] of [["GET", "/api/admin/cdks"], ["POST", `/api/admin/cdks/${first.id}/reveal`], ["POST", `/api/admin/cdk-batches/${first.batchId}/export`], ["POST", "/api/admin/cdk-batches"]] as const) {
    assert.equal((await context.app.request(method, path, { cookie: context.buyerCookie, body: method === "POST" ? {} : undefined })).status, 403, path);
  }
});

test("redeeming a code credits it once through fulfilment and replays for its owner", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const code = context.seedCdk({ amountGb: 3 });
  const redeemed = await context.redeem(` ${code.plain.toLowerCase()} `);
  assert.equal(redeemed.status, 200);
  const transactionId = String(redeemed.body.transactionId);
  assert.deepEqual(redeemed.body, { creditedGB: 3, transactionId, provisionedProxyAccount: false });

  const transaction = context.db.rows("transaction").find((row) => row.id === transactionId)!;
  assert.deepEqual([transaction.method, transaction.status, transaction.approvedById, transaction.amountGb], ["CDK", "APPROVED", "CDK", 3]);
  assert.deepEqual([context.code(code.id).status, context.code(code.id).redeemerId, context.code(code.id).transactionId], ["CLAIMED", context.buyerId, transactionId]);
  const writes = context.evomi.calls.filter((call) => call.method === "changeBalance");
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].args.slice(1), ["residential", "add", 3000]);
  assert.equal(context.db.rows("providerAction")[0].idempotencyKey, `tx:${transactionId}:1`);

  const replay = await context.redeem(code.plain);
  assert.deepEqual(replay.body, redeemed.body, "submitting your own code again shows its result");
  const status = await context.app.get(`/api/user/cdks/redemptions/${transactionId}`, { cookie: context.buyerCookie });
  assert.deepEqual(status.body, redeemed.body);
  assert.equal(context.evomi.calls.filter((call) => call.method === "changeBalance").length, 1);

  const other = String(seedUser(context.db).id);
  seedProvisioned(context, other);
  const stolen = await context.redeem(code.plain, seedSession(context, other, "other-token"));
  assert.deepEqual([stolen.status, stolen.body.code], [400, "CDK_UNAVAILABLE"]);
  assert.equal((await context.app.get(`/api/user/cdks/redemptions/${transactionId}`, { cookie: seedSession(context, other, "other-token-2") })).status, 404);
});

test("only one of two customers redeeming the same code at once gets it", async () => {
  const context = await setup();
  const code = context.seedCdk();
  const cookies = [context.buyerId, String(seedUser(context.db).id)].map((userId, index) => {
    seedProvisioned(context, userId);
    return seedSession(context, userId, `racer-${index}`);
  });
  const results = await Promise.all(cookies.map((cookie) => context.redeem(code.plain, cookie)));
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 400]);
  assert.equal(context.db.rows("transaction").length, 1);
  assert.equal(context.evomi.calls.filter((call) => call.method === "changeBalance").length, 1);
});

test("a code is redeemed however it is typed, credits its stored amount, and earlier-format codes still redeem", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const code = context.seedCdk({ amountGb: 25 });
  assert.ok(code.plain.startsWith("OP25-"));
  const redeemed = await context.redeem(`\t${code.plain.toLowerCase().replaceAll("-", "  ")}\n`);
  assert.equal(redeemed.status, 200);
  assert.equal(redeemed.body.creditedGB, 25);
  assert.deepEqual(context.evomi.calls.filter((call) => call.method === "changeBalance")[0].args.slice(1), ["residential", "add", 25000]);
  const other = context.seedCdk({ amountGb: 2 });
  const wrongAmount = await context.redeem(`OP3-${other.plain.slice("OP2-".length)}`);
  assert.deepEqual([wrongAmount.status, wrongAmount.body.code], [400, "CDK_UNAVAILABLE"], "a code typed with another amount is not found");
  assert.equal(context.code(other.id).status, "ACTIVE");

  const legacyPlain = `CDK-${Array.from({ length: 8 }, (_, index) => `B${index}C${index}`).join("-")}`;
  const legacy = context.seedCdk({ amountGb: 4, plain: legacyPlain });
  const listed = ((await context.app.get(`/api/admin/cdks?search=${legacyPlain.slice(-4)}`, { cookie: context.cookie })).body.codes as Array<Record<string, unknown>>);
  assert.deepEqual(listed.map((row) => [row.id, row.code]), [[legacy.id, `CDK-${Array(7).fill("••••").join("-")}-B7C7`]]);
  const old = await context.redeem(legacyPlain.replaceAll("-", "").toLowerCase());
  assert.deepEqual([old.status, old.body.creditedGB], [200, 4], "an earlier-format code credits its batch amount");
});

test("a code whose prefix disagrees with its stored amount is never credited", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  // Cannot be produced by batch creation; guards against a damaged or hand-edited row.
  const code = context.seedCdk({ amountGb: 2, plain: generateCdkCode(50) });
  const refused = await quiet(() => context.redeem(code.plain));
  assert.deepEqual([refused.status, refused.body.code], [409, "CDK_UNREADABLE"]);
  assert.equal(context.code(code.id).status, "ACTIVE");
  assert.equal(context.db.rows("transaction").length, 0);
  assert.equal(context.evomi.calls.filter((call) => call.method === "changeBalance").length, 0);
});

test("unusable codes are refused alike and repeated failures are throttled", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const disabled = context.seedCdk({ status: "DISABLED" });
  const expired = context.seedCdk({ expiresAt: new Date(context.clock().getTime() - 1) });
  const valid = context.seedCdk();
  for (const attempt of ["not a code", generateCdkCode(2), disabled.plain, expired.plain]) {
    const refused = await context.redeem(attempt);
    assert.deepEqual([refused.status, refused.body.code, refused.body.error], [400, "CDK_UNAVAILABLE", "This code is unavailable."], attempt);
  }
  // A success clears the count, so a customer who mistypes and then succeeds is not penalised.
  assert.equal((await context.redeem(valid.plain)).status, 200);
  for (let attempt = 0; attempt < 5; attempt += 1) await context.redeem(generateCdkCode(2));
  const another = context.seedCdk();
  const limited = await context.redeem(another.plain);
  assert.deepEqual([limited.status, limited.body.code], [429, "CDK_RATE_LIMITED"]);
  assert.equal(context.code(another.id).status, "ACTIVE", "a throttled request claims nothing");
  context.clock.advance(60 * 60 * 1000);
  assert.equal((await context.redeem(another.plain)).status, 200);
});

test("a code is not consumed when nothing could be credited", async () => {
  const disabledWrites = await setup({ env: { EVOMI_WRITES_ENABLED: "false", EVOMI_BALANCE_UNIT_CONFIRMED: "false" } });
  seedProvisioned(disabledWrites, disabledWrites.buyerId);
  const code = disabledWrites.seedCdk();
  const paused = await disabledWrites.redeem(code.plain);
  assert.deepEqual([paused.status, paused.body.code], [503, "RECHARGE_UNAVAILABLE"]);
  assert.equal(disabledWrites.code(code.id).status, "ACTIVE");
  assert.equal(disabledWrites.db.rows("transaction").length, 0);
  assert.equal(disabledWrites.evomi.calls.length, 0);

  const maintenance = await setup();
  seedProvisioned(maintenance, maintenance.buyerId);
  maintenance.db.seed("platformSettings", { id: 1, rechargeMaintenance: true });
  const second = maintenance.seedCdk();
  assert.equal((await maintenance.redeem(second.plain)).body.code, "RECHARGE_MAINTENANCE");
  assert.equal(maintenance.code(second.id).status, "ACTIVE");
});

/** Account creation takes a provider round trip, so the account is always newer than the claim that caused it. */
function slowCreate(context: TestContext) {
  context.evomi.createCustomer = async (username, email) => {
    context.clock.advance(1);
    return envelope(customer({ username, email }), 201);
  };
}

test("a customer's first redemption claims the code, then sets up their proxy account while crediting it", async () => {
  const context = await setup();
  slowCreate(context);
  const creates = () => context.evomi.calls.filter((call) => call.method === "createCustomer").length;
  for (const attempt of [generateCdkCode(2), context.seedCdk({ status: "DISABLED" }).plain]) {
    assert.equal((await context.redeem(attempt)).body.code, "CDK_UNAVAILABLE", attempt);
  }
  assert.equal(context.evomi.calls.length, 0, "nothing reaches the provider before a code is claimed");

  const first = context.seedCdk({ amountGb: 3 });
  const redeemed = await context.redeem(first.plain);
  const transactionId = String(context.code(first.id).transactionId);
  assert.equal(redeemed.status, 200);
  assert.deepEqual(redeemed.body, { creditedGB: 3, transactionId, provisionedProxyAccount: true });
  assert.equal(creates(), 1);
  const [account] = context.db.rows("providerAccount");
  assert.equal(account.userId, context.buyerId);
  assert.equal(decryptProxyKey(String(account.proxyKey), testEncryptionKey), "provider-proxy-key");
  const audits = context.db.rows("auditLog").filter((row) => row.action === "CUSTOMER_PROVISIONED");
  assert.deepEqual(audits.map((row) => [row.userId, (row.metadata as Record<string, unknown>).transactionId]), [[context.buyerId, transactionId]], "audited once, with the account");
  const later = await context.app.get(`/api/user/cdks/redemptions/${transactionId}`, { cookie: context.buyerCookie });
  assert.equal(later.body.provisionedProxyAccount, true, "every later look still says the account was set up");

  context.clock.advance(1000);
  const again = await context.redeem(context.seedCdk().plain);
  assert.equal(again.body.provisionedProxyAccount, false, "later codes use the same account");
  assert.equal(creates(), 1);
});

test("two customers racing for one code: only the one who claims it gets an account", async () => {
  const context = await setup();
  slowCreate(context);
  const rival = String(seedUser(context.db, { email: "rival@example.com" }).id);
  const code = context.seedCdk();
  const results = await Promise.all([context.redeem(code.plain), context.redeem(code.plain, seedSession(context, rival, "rival-token"))]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 400]);
  assert.equal(context.evomi.calls.filter((call) => call.method === "createCustomer").length, 1);
  assert.deepEqual(context.db.rows("providerAccount").map((row) => row.userId), [context.code(code.id).redeemerId]);
});

test("an account setup that fails after the claim is retried by the worker, never by resubmitting the code", async () => {
  const context = await setup();
  context.evomi.createCustomer = async () => { throw new EvomiError("Slow down.", 429, "EVOMI_RATE_LIMITED"); };
  const code = context.seedCdk();
  const first = await quiet(() => context.redeem(code.plain));
  const transactionId = String(context.code(code.id).transactionId);
  assert.deepEqual(first.body, { transactionId, status: "processing", stage: "queued", message: "Your recharge is queued. Traffic will be added shortly." });
  assert.equal(context.code(code.id).status, "CLAIMED");
  const row = context.db.rows("transaction").find((item) => item.id === transactionId)!;
  assert.deepEqual([row.status, row.failureCategory], ["FAILED", "PROVIDER_UNAVAILABLE"]);
  for (let attempt = 0; attempt < 3; attempt += 1) assert.equal((await context.redeem(code.plain)).body.transactionId, transactionId);
  assert.equal(context.evomi.calls.filter((call) => call.method === "createCustomer").length, 1, "resubmitting shows progress and sends nothing");

  slowCreate(context);
  context.clock.advance(FAILED_RETRY_MS);
  await service(context).resumeQueuedRedemptions();
  assert.equal(row.status, "APPROVED");
  assert.equal((await context.app.get(`/api/user/cdks/redemptions/${transactionId}`, { cookie: context.buyerCookie })).body.provisionedProxyAccount, true);

  // An uncertain create waits for its own reconciliation; the credit, certainly not sent, stays retryable meanwhile.
  const uncertain = await setup();
  uncertain.evomi.createCustomer = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  const second = uncertain.seedCdk();
  const pending = await quiet(() => uncertain.redeem(second.plain));
  assert.equal(pending.body.stage, "queued");
  const waiting = uncertain.db.rows("transaction")[0];
  assert.deepEqual([waiting.status, waiting.failureCategory], ["FAILED", "ACCOUNT_PROVISIONING"]);
  assert.equal(uncertain.code(second.id).status, "CLAIMED");
  assert.equal(uncertain.db.rows("provisionAttempt")[0].status, "UNKNOWN");
  assert.equal(uncertain.db.rows("providerAction").length, 0, "no credit was sent");
  assert.equal((await uncertain.redeem(second.plain)).body.transactionId, waiting.id, "resubmitting shows progress, even while the setup settles");

  // Once reconciliation links the account, the next retry credits the code.
  uncertain.evomi.listCustomers = async () => envelope([customer({ username: String(uncertain.db.rows("provisionAttempt")[0].username), email: "buyer@example.com" }, { balance: 0, proxy_key: "linked-key" })]);
  uncertain.evomi.changeBalance = async (username, _product, _action, amount) => envelope(customer({ username }, { balance: amount, proxy_key: "linked-key" }));
  uncertain.clock.advance(FAILED_RETRY_MS);
  await quiet(() => createReconciler(uncertain.deps).runOnce());
  assert.equal(uncertain.db.rows("providerAccount").length, 1);
  await quiet(() => service(uncertain).resumeQueuedRedemptions());
  assert.equal(waiting.status, "APPROVED");
});

test("a code is refused unused while the customer's account setup is still settling or waits for an operator", async () => {
  const context = await setup();
  const setupRow = context.db.seed("provisionAttempt", { userId: context.buyerId, username: "op_pending", status: "UNKNOWN", nextCheckAt: context.clock() });
  const unknown = await context.redeem(generateCdkCode(2));
  const code = context.seedCdk();
  const refused = await context.redeem(code.plain);
  assert.deepEqual([refused.status, refused.body.code], [503, "ACCOUNT_SETUP_PENDING"]);
  assert.deepEqual([unknown.status, unknown.body.code], [503, "ACCOUNT_SETUP_PENDING"], "checked before the lookup, so it says nothing about the code");
  Object.assign(setupRow, { nextCheckAt: null });
  const held = await context.redeem(code.plain);
  assert.deepEqual([held.status, held.body.code], [409, "ACCOUNT_SETUP_REVIEW"], "a setup handed to an operator says to contact support");
  assert.equal(context.code(code.id).status, "ACTIVE");
  assert.equal(context.evomi.calls.length, 0);
});

test("a retry held back by an unsettled write is never shown as queued, and the last failed retry alerts operators", async () => {
  const context = await setup({ env: { TELEGRAM_BOT_TOKEN: `123456789:${"A".repeat(35)}`, TELEGRAM_CHAT_ID: "-1001234567890" } });
  seedProvisioned(context, context.buyerId);
  const cdks = service(context);
  const old = new Date(context.clock().getTime() - FAILED_RETRY_MS);
  const held = context.db.seed("transaction", { userId: context.buyerId, amountGb: 1, method: "CDK", status: "FAILED", failureCategory: "PROVIDER_UNAVAILABLE", fulfilAttempts: 1, updatedAt: old });
  claimedCode(context, String(held.id));
  context.db.seed("providerAction", { userId: context.buyerId, transactionId: held.id, idempotencyKey: `tx:${held.id}:1`, amountMb: 1000, status: "UNKNOWN" });
  assert.equal((await cdks.redemptionStatus(context.buyerId, String(held.id)) as { stage: string }).stage, "review");
  await quiet(() => cdks.resumeQueuedRedemptions());
  assert.deepEqual([held.status, held.fulfilAttempts], ["FAILED", 1], "left out of the retry page, so it holds nothing back");

  context.evomi.changeBalance = async () => { throw new EvomiError("Slow down.", 429, "EVOMI_RATE_LIMITED"); };
  const last = context.db.seed("transaction", { userId: context.buyerId, amountGb: 2, method: "CDK", status: "FAILED", failureCategory: "PROVIDER_UNAVAILABLE", fulfilAttempts: 4, updatedAt: old });
  claimedCode(context, String(last.id));
  await quiet(() => cdks.resumeQueuedRedemptions());
  assert.deepEqual([last.status, last.fulfilAttempts], ["FAILED", 5]);
  const alerts = context.db.rows("notificationOutbox").filter((row) => row.kind === "TRANSACTION_REVIEW");
  assert.equal(alerts.length, 1);
  assert.match(String(alerts[0].text), new RegExp(`Transaction ID: ${last.id}`, "u"));
});

test("a redemption waiting on the customer's account setup is not retried until the setup settles", async () => {
  const context = await setup();
  const cdks = service(context);
  const old = new Date(context.clock().getTime() - FAILED_RETRY_MS);
  const waiting = context.db.seed("transaction", { userId: context.buyerId, amountGb: 1, method: "CDK", status: "FAILED", failureCategory: "ACCOUNT_PROVISIONING", fulfilAttempts: 1, updatedAt: old });
  claimedCode(context, String(waiting.id));
  const setupRow = context.db.seed("provisionAttempt", { userId: context.buyerId, username: "op_settling", status: "UNKNOWN", nextCheckAt: context.clock() });
  await cdks.resumeQueuedRedemptions();
  assert.deepEqual([waiting.status, waiting.fulfilAttempts], ["FAILED", 1], "no attempt is used while the setup settles");
  assert.equal((await cdks.redemptionStatus(context.buyerId, String(waiting.id)) as { stage: string }).stage, "queued");
  Object.assign(setupRow, { nextCheckAt: null });
  assert.equal((await cdks.redemptionStatus(context.buyerId, String(waiting.id)) as { stage: string }).stage, "review", "a setup held for an operator is shown as review");
});

test("redemptions held by an unsettled write or setup never fill the retry page ahead of ones that can go", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const blockedUser = String(seedUser(context.db).id);
  context.db.seed("provisionAttempt", { userId: blockedUser, username: "op_held", status: "UNKNOWN", nextCheckAt: null });
  const oldest = new Date(context.clock().getTime() - 3 * FAILED_RETRY_MS);
  const heldByWrite = context.db.seed("transaction", { userId: context.buyerId, amountGb: 1, method: "CDK", status: "FAILED", failureCategory: "PROVIDER_UNAVAILABLE", fulfilAttempts: 1, updatedAt: oldest });
  claimedCode(context, String(heldByWrite.id));
  context.db.seed("providerAction", { userId: context.buyerId, transactionId: heldByWrite.id, idempotencyKey: `tx:${heldByWrite.id}:1`, amountMb: 1000, status: "UNKNOWN" });
  const heldBySetup = context.db.seed("transaction", { userId: blockedUser, amountGb: 1, method: "CDK", status: "FAILED", failureCategory: "ACCOUNT_PROVISIONING", fulfilAttempts: 1, updatedAt: oldest });
  claimedCode(context, String(heldBySetup.id));
  const ready = context.db.seed("transaction", { userId: context.buyerId, amountGb: 1, method: "CDK", status: "FAILED", failureCategory: "PROVIDER_UNAVAILABLE", fulfilAttempts: 1, updatedAt: new Date(context.clock().getTime() - FAILED_RETRY_MS) });
  claimedCode(context, String(ready.id));
  await service(context).resumeQueuedRedemptions(1);
  assert.deepEqual([heldByWrite.status, heldBySetup.status, ready.status], ["FAILED", "FAILED", "APPROVED"]);
});

test("a queued redemption behind an account setup held for an operator is shown as review, not queued", async () => {
  const context = await setup();
  const queued = context.db.seed("transaction", { userId: context.buyerId, amountGb: 1, method: "CDK", status: "PENDING", createdAt: new Date(0) });
  claimedCode(context, String(queued.id));
  context.db.seed("provisionAttempt", { userId: context.buyerId, username: "op_held", status: "UNKNOWN", nextCheckAt: null });
  const cdks = service(context);
  await cdks.resumeQueuedRedemptions();
  assert.equal(queued.status, "PENDING", "the worker leaves it until the setup is settled");
  assert.equal((await cdks.redemptionStatus(context.buyerId, String(queued.id)) as { stage: string }).stage, "review");
});

test("redemption requires a challenge for the code-redemption action when verification is on", async () => {
  const fetch = (async () => new Response(JSON.stringify({ success: true, hostname: "localhost", action: "login" }), { status: 200 })) as typeof globalThis.fetch;
  const context = await setup({ env: { TURNSTILE_DISABLED: "false", TURNSTILE_SECRET_KEY: "secret", FRONTEND_ORIGIN: "http://localhost:3002" }, fetch });
  seedProvisioned(context, context.buyerId);
  const code = context.seedCdk();
  const refused = await context.redeem(code.plain);
  assert.deepEqual([refused.status, refused.body.code], [400, "TURNSTILE_FAILED"], "a token issued for another action is refused");
  assert.equal(context.code(code.id).status, "ACTIVE");
});

test("an uncertain credit goes to review and the operator settles it from the code list", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  context.evomi.changeBalance = async () => { throw new EvomiError("timed out", 504, "EVOMI_TIMEOUT"); };
  const code = context.seedCdk();
  const pending = await quiet(() => context.redeem(code.plain));
  assert.equal(pending.status, 202);
  assert.deepEqual(pending.body, { transactionId: pending.body.transactionId, status: "review_required", stage: "review", failureCategory: "TRAFFIC_ALLOCATION", message: "Your recharge needs administrator review. Please do not submit the code again." });

  const listed = ((await context.app.get("/api/admin/cdks?status=REVIEW_REQUIRED", { cookie: context.cookie })).body.codes as Array<Record<string, unknown>>)[0];
  assert.deepEqual([listed.id, listed.status, listed.providerStatus], [code.id, "REVIEW_REQUIRED", "UNKNOWN"]);
  assert.match(String(listed.reviewReason), /may or may not have landed/u);

  const resolve = (body: Record<string, unknown>) => context.app.post(`/api/admin/cdks/${code.id}/resolve`, { cookie: context.cookie, body });
  assert.equal((await resolve({ resolution: "CONFIRM_NOT_APPLIED" })).status, 400, "a note is required");
  assert.equal((await resolve({ resolution: "REACTIVATE", adminNotes: "checked the dashboard" })).status, 400);
  context.evomi.getCustomer = async (username) => envelope(customer({ username }, { balance: 1000, proxy_key: "k" }));
  const settled = await resolve({ resolution: "CONFIRM_NOT_APPLIED", adminNotes: "provider balance unchanged" });
  assert.deepEqual(settled.body, { success: true });

  const transaction = context.db.rows("transaction")[0];
  assert.equal(transaction.status, "CANCELLED");
  assert.equal(context.db.rows("providerAction")[0].status, "NOT_APPLIED");
  assert.equal(context.code(code.id).status, "CLAIMED", "a cancelled code is never usable again");
  const after = ((await context.app.get(`/api/admin/cdks?search=${code.id}`, { cookie: context.cookie })).body.codes as Array<Record<string, unknown>>)[0];
  assert.equal(after.status, "REDEEMED");
  const status = await context.app.get(`/api/user/cdks/redemptions/${transaction.id}`, { cookie: context.buyerCookie });
  assert.equal(status.body.status, "cancelled");
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "CDK_RESOLVED"));
  assert.equal((await resolve({ resolution: "CONFIRM_APPLIED", adminNotes: "second try at this" })).status, 409, "a settled code cannot be resolved again");
});

test("an operator confirms a credit that did land, and cannot confirm one that never reached the provider", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  context.evomi.changeBalance = async () => { throw new EvomiError("bad gateway", 502, "EVOMI_UPSTREAM_ERROR"); };
  const landed = context.seedCdk({ amountGb: 2 });
  await quiet(() => context.redeem(landed.plain));
  context.evomi.getCustomer = async (username) => envelope(customer({ username }, { balance: 3000, proxy_key: "k" }));
  const confirmed = await context.app.post(`/api/admin/cdks/${landed.id}/resolve`, { cookie: context.cookie, body: { resolution: "CONFIRM_APPLIED", adminNotes: "balance rose by 2 GB" } });
  assert.equal(confirmed.status, 200);
  assert.equal(context.db.rows("transaction")[0].status, "APPROVED");

  const never = await setup({ env: { EVOMI_BALANCE_UNIT_CONFIRMED: "true" } });
  seedProvisioned(never, never.buyerId);
  const code = never.seedCdk();
  // Nothing was sent: the provider refused before processing.
  never.evomi.changeBalance = async () => { throw new EvomiError("rejected", 401, "EVOMI_AUTH_REJECTED", undefined, 401); };
  const failed = await quiet(() => never.redeem(code.plain));
  assert.equal(failed.body.stage, "queued", "the worker retries it, so the customer is not told it waits for review");
  assert.equal(never.db.rows("transaction")[0].failureCategory, "PROVIDER_UNAVAILABLE");
  const refused = await never.app.post(`/api/admin/cdks/${code.id}/resolve`, { cookie: never.cookie, body: { resolution: "CONFIRM_APPLIED", adminNotes: "customer says it worked" } });
  assert.deepEqual([refused.status, refused.body.code], [409, "NO_APPLIED_CREDIT"]);
  assert.equal((await never.app.post(`/api/admin/cdks/${never.seedCdk().id}/resolve`, { cookie: never.cookie, body: { resolution: "CONFIRM_APPLIED", adminNotes: "an unused code here" } })).body.code, "CDK_NOT_IN_REVIEW");
});

test("CDK transactions are settled through the code and never rejected", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  context.evomi.changeBalance = async () => { throw new EvomiError("rejected", 401, "EVOMI_AUTH_REJECTED", undefined, 401); };
  const code = context.seedCdk();
  const redeemed = await quiet(() => context.redeem(code.plain));
  const id = String(redeemed.body.transactionId);
  const listed = await context.app.get(`/api/admin/transactions?transactionId=${id}`, { cookie: context.cookie });
  const [entry] = listed.body.transactions as Array<Record<string, unknown>>;
  assert.deepEqual([entry.paymentMethod, entry.status, entry.cdkRedemptionKey, entry.redeemedCdk], ["CDK", "failed", code.id, { id: code.id, status: "REVIEW_REQUIRED" }]);

  assert.equal((await context.app.post(`/api/admin/transactions/${id}/reject`, { cookie: context.cookie, body: { adminNotes: "no" } })).body.code, "USE_CDK_RESOLVE");
  const failed = await context.app.post(`/api/admin/transactions/${id}/status`, { cookie: context.cookie, body: { status: "failed", providerOutcome: "UNCHANGED", adminNotes: "keep it failed" } });
  assert.equal(failed.status, 200, "nothing was ever sent, so the code may stay failed for a retry");

  // Nothing reached the provider, so the operator may retry the credit; it lands once.
  context.evomi.changeBalance = async (username, _product, _action, amount) => envelope(customer({ username }, { balance: 1000 + amount, proxy_key: "k" }));
  const retried = await context.app.post(`/api/admin/transactions/${id}/provider-retry`, { cookie: context.cookie, body: { adminNotes: "provider key fixed" } });
  assert.equal(retried.status, 200);
  assert.equal(context.db.rows("transaction")[0].status, "APPROVED");
  assert.equal((await context.redeem(code.plain)).body.creditedGB, 2, "the customer now sees the credit");
});

test("a slow credit is reported as processing and finishes in the background", async () => {
  const context = testDeps();
  const buyer = String(seedUser(context.db).id);
  seedProvisioned(context, buyer);
  const batch = context.db.seed("cdkBatch", { amountGb: 1 });
  const plain = generateCdkCode(1);
  const normalized = normalizeCdkCode(plain);
  context.db.seed("cdkCode", { batchId: batch.id, codeEncrypted: encryptCdkCode(normalized, keys), codeLookup: cdkLookup(normalized, keys), codeSuffix: cdkSuffix(normalized) });
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => { finish = resolve; });
  context.evomi.changeBalance = async (username, _product, _action, amount) => { await gate; return envelope(customer({ username }, { balance: 1000 + amount, proxy_key: "k" })); };
  const cdks = service(context);
  const first = await cdks.redeem(buyer, plain, { waitMs: 20 });
  assert.deepEqual(first, { transactionId: (first as { transactionId: string }).transactionId, status: "processing", stage: "processing", message: "Your traffic is being added to your proxy account." });
  finish();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(await cdks.redemptionStatus(buyer, (first as { transactionId: string }).transactionId), { creditedGB: 1, transactionId: (first as { transactionId: string }).transactionId, provisionedProxyAccount: false });
});

test("redemptions a crash left queued are credited later; ones stuck mid-credit go to review", async () => {
  const context = testDeps();
  const buyer = String(seedUser(context.db).id);
  seedProvisioned(context, buyer);
  const old = context.db.seed("transaction", { userId: buyer, amountGb: 1, method: "CDK", status: "PENDING", createdAt: new Date(context.clock().getTime() - QUEUED_REDEMPTION_MS) });
  claimedCode(context, String(old.id));
  const fresh = context.db.seed("transaction", { userId: buyer, amountGb: 1, method: "CDK", status: "PENDING" });
  context.db.seed("transaction", { userId: buyer, amountGb: 1, method: "manual", status: "PENDING", createdAt: new Date(0) });
  assert.equal(await service(context).resumeQueuedRedemptions(), 1);
  assert.equal(old.status, "APPROVED");
  assert.equal(fresh.status, "PENDING", "a fresh redemption may still be starting its own credit");
  assert.equal(context.db.rows("transaction")[2].status, "PENDING", "manual top-ups wait for an operator");

  // The credit may set up an account, so recovery only touches transactions of a claimed code.
  const unprovisioned = String(seedUser(context.db).id);
  const orphan = context.db.seed("transaction", { userId: unprovisioned, amountGb: 1, method: "CDK", status: "PENDING", createdAt: new Date(0) });
  await quiet(() => service(context).resumeQueuedRedemptions());
  assert.equal(orphan.status, "PENDING");
  assert.equal(context.evomi.calls.filter((call) => call.method === "createCustomer").length, 0);

  const stuck = context.db.seed("transaction", { userId: buyer, amountGb: 1, method: "CDK", status: "PROCESSING" });
  context.clock.advance(STALE_PENDING_MS);
  await quiet(() => createReconciler(context.deps).runOnce());
  assert.equal(stuck.status, "REVIEW_REQUIRED");
});

test("customers can only read their own CDK redemptions", async () => {
  const context = await setup();
  const manual = context.db.seed("transaction", { userId: context.buyerId, amountGb: 1, status: "PENDING" });
  assert.equal((await context.app.get(`/api/user/cdks/redemptions/${manual.id}`, { cookie: context.buyerCookie })).status, 404);
  assert.equal((await context.app.get("/api/user/cdks/redemptions/missing", { cookie: context.buyerCookie })).status, 404);
  assert.equal((await context.app.get("/api/user/cdks/redemptions/x")).status, 401);
});
