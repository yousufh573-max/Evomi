import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Prisma } from "@prisma/client";
import { consumeCoupon, generateCouponCode, normalizeCouponCode, releaseCoupon, reserveCoupon } from "../src/billing/coupons.ts";
import { seedSession, seedUser, testDeps, type TestContext } from "./helpers/fakes.ts";
import { startApp, type TestApp } from "./helpers/http.ts";

const apps: TestApp[] = [];
after(() => Promise.all(apps.map((app) => app.close())));

const DAY_MS = 24 * 60 * 60 * 1000;
const validBody = { discountPercent: 20, minimumRateCents: 50, minTrafficGB: 1, maxTrafficGB: 100, perUserLimit: 1, maxUses: 10 };

async function setup() {
  const context = testDeps();
  const app = await startApp(context.deps);
  apps.push(app);
  const admin = seedUser(context.db, { email: "admin@example.com", role: "ADMIN" });
  const buyer = seedUser(context.db, { email: "buyer@example.com" });
  const buyerId = String(buyer.id);
  const seedCoupon = (data: Record<string, unknown> = {}) => context.db.seed("coupon", { code: `C${Math.random().toString(16).slice(2, 10).toUpperCase()}`, discountPercent: 20, minimumRateCents: 50, ...data });
  const seedUsage = (couponId: unknown, status: string, userId = buyerId) => {
    const transaction = context.db.seed("transaction", { userId, amountGb: 5, status: "PENDING" });
    return context.db.seed("couponUsage", { couponId, userId, transactionId: transaction.id, status, amountGb: 5, listAmountCents: 935, discountAmountCents: 187, payableAmountCents: 748 });
  };
  return {
    ...context, app, buyerId, adminId: String(admin.id), seedCoupon, seedUsage,
    cookie: seedSession(context, String(admin.id)), buyerCookie: seedSession(context, buyerId, "buyer-token"),
  } as TestContext & { app: TestApp; buyerId: string; adminId: string; cookie: string; buyerCookie: string; seedCoupon: typeof seedCoupon; seedUsage: typeof seedUsage };
}

const coupon = (response: { body: Record<string, unknown> }) => response.body.coupon as Record<string, unknown> & { usage: Record<string, unknown> };

test("coupon codes are generated unambiguously or normalized from the admin's text", async () => {
  for (let index = 0; index < 50; index += 1) assert.match(generateCouponCode(), /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/u);
  assert.equal(normalizeCouponCode("  sup-summer_26  "), "SUP-SUMMER_26");
  assert.equal(normalizeCouponCode(42), "");

  const context = await setup();
  const generated = await context.app.post("/api/admin/coupons", { cookie: context.cookie, body: validBody });
  assert.equal(generated.status, 201);
  assert.match(String(coupon(generated).code), /^[A-Z2-9]{4}-/u);
  assert.equal(coupon(generated).status, "ACTIVE");
  assert.deepEqual(coupon(generated).usage, { reserved: 0, consumed: 0, released: 0, counted: 0, remaining: 10 });

  const custom = await context.app.post("/api/admin/coupons", { cookie: context.cookie, body: { ...validBody, code: " summer_26 ", label: "  Summer  " } });
  assert.equal(coupon(custom).code, "SUMMER_26");
  assert.equal(coupon(custom).label, "Summer");
  const duplicate = await context.app.post("/api/admin/coupons", { cookie: context.cookie, body: { ...validBody, code: "Summer_26" } });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, "COUPON_CODE_EXISTS");
  assert.equal(context.db.rows("auditLog").filter((entry) => entry.action === "COUPON_CREATED").length, 2);
});

test("coupon terms are validated at their boundaries", async () => {
  const context = await setup();
  const create = (body: Record<string, unknown>) => context.app.post("/api/admin/coupons", { cookie: context.cookie, body: { ...validBody, ...body } });
  const now = context.clock().getTime();
  const rejected: Array<Record<string, unknown>> = [
    { discountPercent: 0 }, { discountPercent: 101 }, { discountPercent: 12.5 }, { discountPercent: "20" },
    { minimumRateCents: 0 }, { minimumRateCents: 100 }, // the list rate is 100 cents
    { minTrafficGB: 0 }, { maxTrafficGB: 101 }, { minTrafficGB: 50, maxTrafficGB: 10 },
    { maxUses: 0 }, { maxUses: 1_000_001 }, { perUserLimit: 0 }, { perUserLimit: 101 }, { maxUses: 2, perUserLimit: 3 },
    { endsAt: new Date(now - 1000).toISOString() }, { startsAt: new Date(now + 2 * DAY_MS).toISOString(), endsAt: new Date(now + DAY_MS).toISOString() },
    { startsAt: "not a date" }, { code: "ab" }, { code: "has space" }, { code: "x".repeat(33) }, { label: "x".repeat(101) },
    { discountPercent: undefined }, { enabled: "yes" },
  ];
  for (const body of rejected) {
    const response = await create(body);
    assert.equal(response.status, 400, JSON.stringify(body));
  }
  for (const body of [{ minimumRateCents: 99 }, { maxUses: null }, { maxUses: "" }, { minTrafficGB: 100, maxTrafficGB: 100, minimumRateCents: 1 }, { enabled: false }]) {
    assert.equal((await create(body)).status, 201, JSON.stringify(body));
  }
  assert.equal(context.db.rows("coupon").length, 5);
});

test("the coupon list derives each status and counts uses", async () => {
  const context = await setup();
  const now = context.clock().getTime();
  context.seedCoupon({ code: "DISABLED", enabled: false });
  context.seedCoupon({ code: "SCHEDULED", startsAt: new Date(now + DAY_MS) });
  context.seedCoupon({ code: "EXPIRED", endsAt: new Date(now) });
  const exhausted = context.seedCoupon({ code: "EXHAUSTED", maxUses: 2 });
  context.seedUsage(exhausted.id, "RESERVED");
  context.seedUsage(exhausted.id, "CONSUMED");
  context.seedUsage(exhausted.id, "RELEASED");
  context.seedCoupon({ code: "ACTIVE", label: "Spring sale" });

  const list = await context.app.get("/api/admin/coupons?page=1&limit=20", { cookie: context.cookie });
  const byCode = Object.fromEntries((list.body.coupons as Array<{ code: string; status: string; usage: unknown }>).map((item) => [item.code, item]));
  for (const status of ["DISABLED", "SCHEDULED", "EXPIRED", "EXHAUSTED", "ACTIVE"]) assert.equal(byCode[status].status, status);
  assert.deepEqual(byCode.EXHAUSTED.usage, { reserved: 1, consumed: 1, released: 1, counted: 2, remaining: 0 });
  assert.equal((list.body.pagination as { total: number }).total, 5);

  const searched = await context.app.get("/api/admin/coupons?page=1&limit=20&search=spring", { cookie: context.cookie });
  assert.deepEqual((searched.body.coupons as Array<{ code: string }>).map((item) => item.code), ["ACTIVE"]);
  assert.deepEqual(((await context.app.get("/api/admin/coupons?search=exha", { cookie: context.cookie })).body.coupons as Array<{ code: string }>).map((item) => item.code), ["EXHAUSTED"]);
});

test("a used coupon keeps its terms; only enabled and the end date can change", async () => {
  const context = await setup();
  const id = String(context.seedCoupon({ code: "USED", maxUses: 5 }).id);
  const patch = (body: Record<string, unknown>) => context.app.request("PATCH", `/api/admin/coupons/${id}`, { cookie: context.cookie, body });

  assert.equal((await patch({ discountPercent: 30 })).status, 200, "terms are editable before any use");
  context.seedUsage(id, "RELEASED");
  const locked = await patch({ discountPercent: 40 });
  assert.equal(locked.status, 409);
  assert.equal(locked.body.code, "COUPON_LOCKED");
  assert.equal(context.db.rows("coupon")[0].discountPercent, 30, "a refused change leaves the coupon as it was");

  // The console resends unchanged values with a safe edit; those are fine.
  const pastEnd = new Date(context.clock().getTime() - 60_000).toISOString();
  const expired = await patch({ discountPercent: 30, enabled: true, endsAt: pastEnd });
  assert.equal(expired.status, 200);
  assert.equal(coupon(expired).status, "EXPIRED", "moving the end date into the past expires it now");

  const disabled = await patch({ enabled: false });
  assert.equal(coupon(disabled).status, "DISABLED");
  assert.equal(context.db.rows("coupon")[0].disabledById, context.adminId);
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "COUPON_DISABLED"));
  assert.equal(context.db.rows("coupon")[0].disabledAt instanceof Date, true);
  await patch({ enabled: true });
  assert.equal(context.db.rows("coupon")[0].disabledAt, null);

  assert.equal((await patch({})).status, 400);
  assert.equal((await context.app.request("PATCH", "/api/admin/coupons/missing", { cookie: context.cookie, body: { enabled: false } })).status, 404);
});

test("coupon usages show who used it and what they paid", async () => {
  const context = await setup();
  const id = String(context.seedCoupon().id);
  const usage = context.seedUsage(id, "CONSUMED");
  const response = await context.app.get(`/api/admin/coupons/${id}/usages?page=1&limit=20`, { cookie: context.cookie });
  assert.equal(response.status, 200);
  const [entry] = response.body.usages as Array<Record<string, unknown> & { user: { email: string }; binancePayment: Record<string, unknown> }>;
  assert.equal(entry.status, "CONSUMED");
  assert.equal(entry.user.email, "buyer@example.com");
  assert.equal(entry.binancePayment.transactionId, usage.transactionId);
  assert.equal(entry.binancePayment.baseAmountCents, 748);
  assert.equal(entry.binancePayment.status, "WAITING_PAYMENT");
  assert.equal((await context.app.get("/api/admin/coupons/missing/usages", { cookie: context.cookie })).status, 404);
});

test("customers cannot manage coupons", async () => {
  const context = await setup();
  for (const [method, path] of [["GET", "/api/admin/coupons"], ["POST", "/api/admin/coupons"], ["PATCH", "/api/admin/coupons/x"], ["GET", "/api/admin/coupons/x/usages"]] as const) {
    assert.equal((await context.app.request(method, path, { cookie: context.buyerCookie, body: method === "GET" ? undefined : validBody })).status, 403, path);
  }
  const noCsrf = await context.app.post("/api/admin/coupons", { cookie: context.cookie, csrf: false, body: validBody });
  assert.equal(noCsrf.body.code, "CSRF_REQUIRED");
  assert.equal(context.db.rows("coupon").length, 0);
});

test("a quote prices the coupon server-side and refuses every ineligible use the same way", async () => {
  const context = await setup();
  const now = context.clock().getTime();
  context.seedCoupon({ code: "HALF", discountPercent: 50, minimumRateCents: 95, maxTrafficGb: 50 });
  const quote = (body: Record<string, unknown>) => context.app.post("/api/user/topups/binance/quote", { cookie: context.buyerCookie, body });

  const priced = await quote({ amountGB: 1, couponCode: " half ", payableAmountUsd: "0.01" });
  assert.equal(priced.status, 200);
  assert.deepEqual(priced.body, {
    amountGB: 1, listRateUsd: "1.00", listAmountUsd: "1.00", discountAmountUsd: "0.05", payableAmountUsd: "0.95", effectiveRateUsd: "0.95",
    coupon: { code: "HALF", discountPercent: 50, minimumRateUsd: "0.95" },
  });

  const exhausted = context.seedCoupon({ code: "FULL", maxUses: 1 });
  context.seedUsage(exhausted.id, "RESERVED", String(seedUser(context.db).id));
  const mine = context.seedCoupon({ code: "MINE" });
  context.seedUsage(mine.id, "CONSUMED");
  context.seedCoupon({ code: "OFF", enabled: false });
  context.seedCoupon({ code: "SOON", startsAt: new Date(now + DAY_MS) });
  context.seedCoupon({ code: "GONE", endsAt: new Date(now - 1) });
  context.seedCoupon({ code: "NOSAVE", minimumRateCents: 149, maxTrafficGb: 1 });
  for (const [couponCode, amountGB] of [["FULL", 5], ["MINE", 5], ["OFF", 5], ["SOON", 5], ["GONE", 5], ["HALF", 51], ["NOSAVE", 1], ["NOPE", 5], ["x", 5]] as const) {
    const refused = await quote({ amountGB, couponCode });
    assert.equal(refused.status, 409, couponCode);
    assert.deepEqual([refused.body.code, refused.body.error], ["COUPON_UNAVAILABLE", "This coupon cannot be used for this purchase."], couponCode);
  }
  for (const amountGB of [0, 101, 1.5, "5"]) assert.equal((await quote({ amountGB, couponCode: "HALF" })).status, 400);
  assert.equal(context.db.rows("couponUsage").length, 2, "a quote reserves nothing");
});

test("coupon quotes are limited per customer", async () => {
  const context = await setup();
  context.seedCoupon({ code: "HALF", discountPercent: 50, minimumRateCents: 95 });
  for (let attempt = 0; attempt < 30; attempt += 1) {
    assert.equal((await context.app.post("/api/user/topups/binance/quote", { cookie: context.buyerCookie, body: { amountGB: 1, couponCode: "HALF" } })).status, 200);
  }
  const limited = await context.app.post("/api/user/topups/binance/quote", { cookie: context.buyerCookie, body: { amountGB: 1, couponCode: "HALF" } });
  assert.equal(limited.status, 429);
  assert.equal(limited.body.code, "QUOTE_RATE_LIMITED");
  context.clock.advance(15 * 60 * 1000);
  assert.equal((await context.app.post("/api/user/topups/binance/quote", { cookie: context.buyerCookie, body: { amountGB: 1, couponCode: "HALF" } })).status, 200);
});

test("reserving, consuming, and releasing uses keeps the limits", async () => {
  const context = await setup();
  context.seedCoupon({ code: "TWOS", maxUses: 2, perUserLimit: 2 });
  const tx = context.deps.db as unknown as Prisma.TransactionClient;
  const order = (userId = context.buyerId) => String(context.db.seed("transaction", { userId, amountGb: 10, status: "PENDING" }).id);
  const reserve = (transactionId: string, userId = context.buyerId, code: unknown = "twos") => reserveCoupon(context.deps, tx, { userId, transactionId, amountGb: 10, code });

  const first = order();
  const reserved = await reserve(first);
  assert.equal(reserved.usage.status, "RESERVED");
  assert.deepEqual([reserved.usage.listAmountCents, reserved.usage.payableAmountCents, reserved.usage.discountAmountCents], [1000, 800, 200]);
  const second = order();
  await reserve(second);
  await assert.rejects(reserve(order()), { code: "COUPON_UNAVAILABLE" }, "the global limit counts reserved uses");

  assert.equal(await releaseCoupon(context.deps, context.deps.db, second), 1);
  assert.equal(await releaseCoupon(context.deps, context.deps.db, second), 0, "release is idempotent");
  const third = order();
  await reserve(third);

  assert.equal(await consumeCoupon(context.deps, context.deps.db, first), 1);
  assert.equal(await consumeCoupon(context.deps, context.deps.db, first), 0, "consume is idempotent");
  // A payment that arrives after its reservation was released still gets the discount it was quoted.
  assert.equal(await consumeCoupon(context.deps, context.deps.db, second), 1);
  const statuses = context.db.rows("couponUsage").map((usage) => usage.status).sort();
  assert.deepEqual(statuses, ["CONSUMED", "CONSUMED", "RESERVED"]);

  const perUser = context.seedCoupon({ code: "ONCE" });
  await reserveCoupon(context.deps, tx, { userId: context.buyerId, transactionId: order(), amountGb: 10, code: "ONCE" });
  await assert.rejects(reserveCoupon(context.deps, tx, { userId: context.buyerId, transactionId: order(), amountGb: 10, code: "ONCE" }), { code: "COUPON_UNAVAILABLE" });
  const otherUser = String(seedUser(context.db).id);
  await reserveCoupon(context.deps, tx, { userId: otherUser, transactionId: order(otherUser), amountGb: 10, code: "ONCE" });
  assert.equal(context.db.rows("couponUsage").filter((usage) => usage.couponId === perUser.id).length, 2);
});
