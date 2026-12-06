import assert from "node:assert/strict";
import { after, test } from "node:test";
import { customer, envelope, seedProvisioned, seedSession, seedUser, testDeps, type TestContext } from "./helpers/fakes.ts";
import { startApp, type TestApp } from "./helpers/http.ts";

const apps: TestApp[] = [];
after(() => Promise.all(apps.map((app) => app.close())));

async function setup(options: Parameters<typeof testDeps>[0] = {}) {
  const context = testDeps(options);
  const app = await startApp(context.deps);
  apps.push(app);
  const admin = seedUser(context.db, { email: "admin@example.com", role: "ADMIN" });
  const buyer = seedUser(context.db, { email: "buyer@example.com", fullName: "Alice Buyer" });
  return { ...context, app, adminId: String(admin.id), buyerId: String(buyer.id), cookie: seedSession(context, String(admin.id)) } as TestContext & { app: TestApp; adminId: string; buyerId: string; cookie: string };
}

const traffic = (overrides: Record<string, unknown> = {}) => ({ amountGB: 5, idempotencyKey: "credit-0001", adminNotes: "paid invoice 1", ...overrides });

test("overview totals count users, accounts, and approved traffic", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  context.db.seed("transaction", { userId: context.buyerId, amountGb: 5, status: "APPROVED" });
  context.db.seed("transaction", { userId: context.buyerId, amountGb: 3, status: "APPROVED" });
  context.db.seed("transaction", { userId: context.buyerId, amountGb: 1, status: "PENDING" });
  const response = await context.app.get("/api/admin/overview", { cookie: context.cookie });
  assert.deepEqual(response.body.totals, { users: 2, provisionedUsers: 1, pendingTopUps: 1, completedTopUps: 2, rejectedTopUps: 0, completedTrafficGB: 8 });
  // The latest payments name who paid, like the payments list does.
  const recent = response.body.recentTransactions as { userId: string; user?: { email?: string } }[];
  assert.ok(recent.length === 3 && recent.every((row) => row.userId === context.buyerId && typeof row.user?.email === "string"));
});

test("overview shows the reseller balance in GB, cached for a minute, and survives a provider failure", async () => {
  const context = await setup();
  context.evomi.getAccount = async () => envelope({ username: "reseller", created_at: "", updated_at: "", products: { residential: { balance: 1_998_976 } } });
  const first = await context.app.get("/api/admin/overview", { cookie: context.cookie });
  assert.deepEqual(first.body.resellerBalance, { balance: 1998.976 });
  assert.equal(JSON.stringify(first.body).includes("raw"), false, "no raw provider data reaches the browser");
  await context.app.get("/api/admin/overview", { cookie: context.cookie });
  assert.equal(context.evomi.calls.filter((call) => call.method === "getAccount").length, 1, "a repeat view within a minute reuses the balance");

  context.clock.advance(60_000);
  context.evomi.getAccount = async () => { throw new Error("provider down"); };
  const failed = await context.app.get("/api/admin/overview", { cookie: context.cookie });
  assert.equal(failed.status, 200, "the rest of the overview still loads");
  assert.equal(failed.body.resellerBalance, null);
  assert.equal((failed.body.totals as { users: number }).users, 2);

  context.evomi.getAccount = async () => envelope({ username: "reseller", created_at: "", updated_at: "", products: { residential: { balance: 5000 } } });
  const before = context.evomi.calls.filter((call) => call.method === "getAccount").length;
  const together = await Promise.all([1, 2, 3].map(() => context.app.get("/api/admin/overview", { cookie: context.cookie })));
  assert.ok(together.every((item) => (item.body.resellerBalance as { balance: number }).balance === 5), "the failure was not kept");
  assert.equal(context.evomi.calls.filter((call) => call.method === "getAccount").length, before + 1, "views arriving together share one call");
});

test("user search is case-insensitive across email and name, and user detail 404s cleanly", async () => {
  const context = await setup();
  const byName = await context.app.get("/api/admin/users?search=ALICE", { cookie: context.cookie });
  assert.deepEqual((byName.body.users as Array<{ email: string }>).map((user) => user.email), ["buyer@example.com"]);
  const byEmail = await context.app.get(`/api/admin/users?search=${encodeURIComponent("  ADMIN@  ")}`, { cookie: context.cookie });
  assert.deepEqual((byEmail.body.users as Array<{ email: string }>).map((user) => user.email), ["admin@example.com"]);
  assert.equal((await context.app.get("/api/admin/users?limit=101", { cookie: context.cookie })).body.code, "INVALID_PAGINATION");
  const missing = await context.app.get("/api/admin/users/nope", { cookie: context.cookie });
  assert.equal(missing.status, 404);

  seedProvisioned(context, context.buyerId, { proxyKey: "admin-must-not-see" });
  const detail = await context.app.get(`/api/admin/users/${context.buyerId}`, { cookie: context.cookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.text.includes("admin-must-not-see"), false);
  assert.equal(/v[12]:[0-9a-f]{24}/u.test(detail.text), false);
});

test("provisioning is explicit, audited, and idempotent", async () => {
  const context = await setup();
  assert.equal((await context.app.post("/api/admin/users/nope/provision", { cookie: context.cookie })).status, 404);
  const response = await context.app.post(`/api/admin/users/${context.buyerId}/provision`, { cookie: context.cookie });
  assert.equal(response.status, 200);
  assert.equal(response.body.username, `op_${context.buyerId.slice(0, 18)}`);
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "CUSTOMER_PROVISIONED" && entry.userId === context.adminId));
  await context.app.post(`/api/admin/users/${context.buyerId}/provision`, { cookie: context.cookie });
  assert.equal(context.evomi.calls.filter((call) => call.method === "createCustomer").length, 1);
});

test("traffic credits validate amount, idempotency key, and note before any provider call", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId);
  const cases: Array<[Record<string, unknown>, string]> = [
    [{ amountGB: 0 }, "INVALID_AMOUNT"], [{ amountGB: 101 }, "INVALID_AMOUNT"], [{ amountGB: 1.5 }, "INVALID_AMOUNT"], [{ amountGB: "5" }, "INVALID_AMOUNT"],
    [{ idempotencyKey: "short" }, "INVALID_IDEMPOTENCY_KEY"], [{ idempotencyKey: "k".repeat(129) }, "INVALID_IDEMPOTENCY_KEY"],
    [{ idempotencyKey: "has spaces!" }, "INVALID_IDEMPOTENCY_KEY"], [{ idempotencyKey: undefined }, "INVALID_IDEMPOTENCY_KEY"],
    [{ adminNotes: "   " }, "INVALID_ADMIN_NOTE"], [{ adminNotes: "n".repeat(1001) }, "INVALID_ADMIN_NOTE"],
  ];
  for (const direction of ["add", "remove"]) {
    for (const [change, code] of cases) {
      const response = await context.app.post(`/api/admin/users/${context.buyerId}/traffic/${direction}`, { cookie: context.cookie, body: traffic(change) });
      assert.equal(response.status, 400, `${direction} ${JSON.stringify(change)}`);
      assert.equal(response.body.code, code);
    }
    assert.equal((await context.app.post(`/api/admin/users/nope/traffic/${direction}`, { cookie: context.cookie, body: traffic() })).status, 404);
  }
  assert.equal(context.evomi.calls.length, 0);
});

test("a traffic credit applies once and a retry with the same key replays it", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId, { residentialMb: 1000 });
  const first = await context.app.post(`/api/admin/users/${context.buyerId}/traffic/add`, { cookie: context.cookie, body: traffic({ amountGB: 1, idempotencyKey: "credit-0001:1", adminNotes: " paid " }) });
  assert.deepEqual(first.body, { success: true, balance: 2 });
  const retry = await context.app.post(`/api/admin/users/${context.buyerId}/traffic/add`, { cookie: context.cookie, body: traffic({ amountGB: 1, idempotencyKey: "credit-0001:1" }) });
  assert.deepEqual(retry.body, { success: true, balance: 2 });
  assert.equal(context.evomi.calls.filter((call) => call.method === "changeBalance").length, 1);
  assert.equal((context.db.rows("auditLog").find((entry) => entry.action === "RESIDENTIAL_TRAFFIC_ADDED")?.metadata as { notes: string }).notes, "paid");
});

test("an operator can remove traffic through the console route", async () => {
  const context = await setup();
  seedProvisioned(context, context.buyerId, { residentialMb: 1000 });
  const removed = await context.app.post(`/api/admin/users/${context.buyerId}/traffic/remove`, { cookie: context.cookie, body: traffic({ amountGB: 1, idempotencyKey: "remove-0001:1" }) });
  assert.deepEqual(removed.body, { success: true, balance: 0 });
  assert.equal(context.evomi.calls.find((call) => call.method === "changeBalance")?.args[2], "remove");
  const tooMuch = await context.app.post(`/api/admin/users/${context.buyerId}/traffic/remove`, { cookie: context.cookie, body: traffic({ amountGB: 2, idempotencyKey: "remove-0002:1" }) });
  assert.deepEqual([tooMuch.status, tooMuch.body.code], [409, "INSUFFICIENT_BALANCE"]);
});

test("provider write review lists actions and validates resolutions", async () => {
  const context = await setup();
  const account = seedProvisioned(context, context.buyerId);
  const action = context.db.seed("providerAction", { userId: context.buyerId, idempotencyKey: "credit-unknown", amountMb: 1000, balanceBeforeMb: 1000, status: "UNKNOWN" });
  context.db.seed("providerWriteLock", { userId: context.buyerId, actionId: action.id });

  context.db.seed("providerAction", { userId: context.buyerId, idempotencyKey: "credit-done", amountMb: 1000, balanceBeforeMb: 0, status: "APPLIED" });
  const list = await context.app.get("/api/admin/provider-actions", { cookie: context.cookie });
  const rows = list.body as unknown as Array<Record<string, unknown>>;
  assert.equal(rows.length, 2);
  assert.equal(list.text.includes("credit-unknown"), false, "idempotency keys are not echoed in the review list");
  assert.equal(list.text.includes("proxyKey") || list.text.includes("provider-proxy-key"), false, "no credentials in the review list");
  const open = await context.app.get("/api/admin/provider-actions?status=UNKNOWN", { cookie: context.cookie });
  const [row] = open.body as unknown as Array<Record<string, unknown>>;
  assert.deepEqual([(open.body as unknown as unknown[]).length, row.id, row.kind, row.username], [1, action.id, "BALANCE_ADD", account.username]);
  assert.match(String(row.email), /@/u, "the customer is named so the operator knows whom to check");
  assert.equal((await context.app.get("/api/admin/provider-actions?status=DONE", { cookie: context.cookie })).body.code, "INVALID_STATUS");

  const path = `/api/admin/provider-actions/${action.id}/resolve`;
  assert.equal((await context.app.post(path, { cookie: context.cookie, body: { outcome: "MAYBE", adminNotes: "checked history" } })).body.code, "INVALID_RESOLUTION");
  assert.equal((await context.app.post(path, { cookie: context.cookie, body: { outcome: "APPLIED", adminNotes: "too short" } })).body.code, "INVALID_ADMIN_NOTE");

  context.evomi.getCustomer = async () => envelope(customer({ username: String(account.username) }, { balance: 2000, proxy_key: "k" }));
  const resolved = await context.app.post(path, { cookie: context.cookie, body: { outcome: "APPLIED", adminNotes: "checked provider history" } });
  assert.deepEqual(resolved.body, { status: "APPLIED", balance: 2 });
});

test("provision resolution validates its outcome and note", async () => {
  const context = await setup();
  const path = `/api/admin/users/${context.buyerId}/provision/resolve`;
  assert.equal((await context.app.post(path, { cookie: context.cookie, body: { resolution: "DELETE", adminNotes: "checked panel" } })).body.code, "INVALID_RESOLUTION");
  assert.equal((await context.app.post(path, { cookie: context.cookie, body: { resolution: "LINK_CREATED", adminNotes: "n".repeat(1001) } })).body.code, "INVALID_ADMIN_NOTE");
  assert.equal((await context.app.post(path, { cookie: context.cookie, body: { resolution: "LINK_CREATED", adminNotes: "checked panel" } })).body.code, "NO_PENDING_PROVISION");

  context.db.seed("provisionAttempt", { userId: context.buyerId, username: "op_pending", status: "UNKNOWN" });
  const absent = await context.app.post(path, { cookie: context.cookie, body: { resolution: "CONFIRM_NOT_CREATED", adminNotes: "checked panel" } });
  assert.deepEqual(absent.body, { success: true, retryAllowed: true, subUser: null });
});

test("maintenance settings require booleans and are audited", async () => {
  const context = await setup();
  assert.equal((await context.app.put("/api/admin/settings/maintenance", { cookie: context.cookie, body: { websiteMaintenance: "yes", rechargeMaintenance: false } })).status, 400);
  const response = await context.app.put("/api/admin/settings/maintenance", { cookie: context.cookie, body: { websiteMaintenance: true, rechargeMaintenance: false } });
  assert.equal(response.body.websiteMaintenance, true);
  assert.equal((await context.app.get("/api/status/maintenance")).body.websiteMaintenance, true);
  assert.equal((await context.app.get("/api/admin/settings/maintenance", { cookie: context.cookie })).body.websiteMaintenance, true);
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "MAINTENANCE_UPDATED"));
});

test("log views validate their filters", async () => {
  const context = await setup();
  assert.equal((await context.app.get("/api/admin/logs/dates", { cookie: context.cookie })).status, 200);
  assert.equal((await context.app.get("/api/admin/logs?date=2026-10-18&level=error", { cookie: context.cookie })).status, 200);
  for (const query of ["", "date=yesterday", "date=2026-10-18&level=info"]) {
    assert.equal((await context.app.get(`/api/admin/logs?${query}`, { cookie: context.cookie })).status, 400, query);
  }
});

test("customers cannot reach any admin route", async () => {
  const context = await setup();
  const customerCookie = seedSession(context, context.buyerId, "customer-token");
  for (const [method, path] of [["GET", "/api/admin/users"], ["POST", `/api/admin/users/${context.buyerId}/provision`], ["POST", `/api/admin/users/${context.buyerId}/traffic/add`], ["PUT", "/api/admin/settings/maintenance"]]) {
    const response = await context.app.request(method, path, { cookie: customerCookie, body: method === "GET" ? undefined : traffic() });
    assert.equal(response.status, 403, path);
  }
  assert.equal(context.evomi.calls.length, 0);
});

test("provider writes that need attention say why, and residential accounts show no thread or sticky placeholders", async () => {
  const { providerActionNote, publicSubUser } = await import("../src/http/mappers.ts");
  assert.match(String(providerActionNote("UNKNOWN", true)), /Review the evidence/u);
  assert.match(String(providerActionNote("UNKNOWN", false)), /checked automatically/u);
  assert.match(String(providerActionNote("NOT_APPLIED", false)), /did not apply/u);
  assert.equal(providerActionNote("APPLIED", false), null);
  assert.equal(providerActionNote("PENDING", true), null, "a write in progress is not an error");
  const subUser = publicSubUser({ id: "a", username: "op_1", residentialMb: 1500, lastSyncAt: null, createdAt: new Date(0), updatedAt: new Date(0) });
  assert.equal("threads" in subUser || "stickyRange" in subUser, false);
  assert.equal(subUser.lastSyncAt, null, "never synced is null, not an empty string");
});
