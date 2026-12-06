import assert from "node:assert/strict";
import { test } from "node:test";
import { EvomiError } from "../src/provider/evomi-client.ts";
import { createProviderService, providerActionMatchesInput } from "../src/provider/service.ts";
import { decryptProxyKey } from "../src/secrets.ts";
import { customer, envelope, seedProvisioned, seedUser, testDeps, testEncryptionKey, type TestContext } from "./helpers/fakes.ts";

function setup(options: Parameters<typeof testDeps>[0] = {}) {
  const context = testDeps(options);
  const admin = seedUser(context.db, { role: "ADMIN" });
  const user = seedUser(context.db, { email: "buyer@example.com" });
  return { ...context, service: createProviderService(context.deps), adminId: String(admin.id), userId: String(user.id), user };
}

const quiet = async <T>(run: () => Promise<T>) => {
  const original = console.error;
  console.error = () => {};
  try { return await run(); } finally { console.error = original; }
};

const evomiCalls = (context: TestContext, method: string) => context.evomi.calls.filter((call) => call.method === method);

test("idempotency matching rejects any change to the user or amount", () => {
  const existing = { userId: "user-1", amountMb: 5000 };
  assert.equal(providerActionMatchesInput(existing, { userId: "user-1", amountMb: 5000 }), true);
  assert.equal(providerActionMatchesInput(existing, { userId: "user-2", amountMb: 5000 }), false);
  assert.equal(providerActionMatchesInput(existing, { userId: "user-1", amountMb: 6000 }), false);
  assert.equal(providerActionMatchesInput(existing, { userId: "user-1", amountMb: 5000, kind: "BALANCE_REMOVE" }), false, "an add key never replays as a removal");
  assert.equal(providerActionMatchesInput({ ...existing, kind: "BALANCE_REMOVE" }, { userId: "user-1", amountMb: 5000, kind: "BALANCE_REMOVE" }), true);
});

// ---- Removing traffic -----------------------------------------------------------------------

const liveBalance = (context: ReturnType<typeof setup>, mb: number) => {
  context.evomi.getCustomer = async (username) => envelope(customer({ username: String(username) }, { balance: mb, proxy_key: "k" }));
};

test("removing traffic journals a BALANCE_REMOVE, takes it from the provider, and audits it", async () => {
  const context = setup();
  const account = seedProvisioned(context, context.userId, { residentialMb: 5000 });
  liveBalance(context, 5000);
  context.evomi.changeBalance = async (username, _product, _action, amount) => envelope(customer({ username: String(username) }, { balance: 5000 - Number(amount), proxy_key: "k" }));

  const result = await context.service.removeResidentialTraffic(context.userId, 2, "remove-0001", context.adminId, "refund for outage");

  assert.equal(result.balance, 3);
  assert.deepEqual(evomiCalls(context, "changeBalance")[0].args, [account.username, "residential", "remove", 2000]);
  const [action] = context.db.rows("providerAction");
  assert.deepEqual([action.kind, action.status, action.amountMb, action.balanceBeforeMb, action.balanceMb], ["BALANCE_REMOVE", "APPLIED", 2000, 5000, 3000]);
  assert.equal(context.db.rows("providerAccount")[0].residentialMb, 3000);
  assert.equal(context.db.rows("providerWriteLock").length, 0);
  const audit = context.db.rows("auditLog").find((entry) => entry.action === "RESIDENTIAL_TRAFFIC_REMOVED");
  assert.deepEqual(audit?.metadata, { targetUserId: context.userId, amountGb: 2, idempotencyKey: "remove-0001", notes: "refund for outage", transactionId: null });
  assert.equal(context.db.rows("auditLog").some((entry) => entry.action === "RESIDENTIAL_TRAFFIC_ADDED"), false);

  const replay = await context.service.removeResidentialTraffic(context.userId, 2, "remove-0001", context.adminId, "refund for outage");
  assert.equal(replay.replayed, true);
  assert.equal(evomiCalls(context, "changeBalance").length, 1, "a replay never removes twice");
});

test("removing more than the live balance is refused before anything is journaled", async () => {
  const context = setup();
  seedProvisioned(context, context.userId, { residentialMb: 9000 });
  liveBalance(context, 1500);
  await assert.rejects(context.service.removeResidentialTraffic(context.userId, 2, "remove-too-much", context.adminId, "note"), { code: "INSUFFICIENT_BALANCE", status: 409 });
  assert.equal(evomiCalls(context, "changeBalance").length, 0);
  assert.equal(context.db.rows("providerAction").length, 0);
  assert.equal(context.db.rows("providerWriteLock").length, 0);
  liveBalance(context, 2000);
  assert.equal((await context.service.removeResidentialTraffic(context.userId, 2, "remove-all", context.adminId, "note")).applied, true, "the whole balance may be removed");
});

test("a key used for a credit cannot be replayed as a removal, and removals share the credit gates", async () => {
  const context = setup();
  seedProvisioned(context, context.userId);
  liveBalance(context, 5000);
  await context.service.addResidentialTraffic(context.userId, 1, "shared-key-1", context.adminId, "note");
  await assert.rejects(context.service.removeResidentialTraffic(context.userId, 1, "shared-key-1", context.adminId, "note"), { code: "IDEMPOTENCY_CONFLICT" });

  const off = setup({ env: { EVOMI_WRITES_ENABLED: "false" } });
  seedProvisioned(off, off.userId);
  await assert.rejects(off.service.removeResidentialTraffic(off.userId, 1, "remove-off-1", off.adminId, "note"), { code: "PROVIDER_WRITES_DISABLED" });
  const unconfirmed = setup({ env: { EVOMI_BALANCE_UNIT_CONFIRMED: "false" } });
  seedProvisioned(unconfirmed, unconfirmed.userId);
  await assert.rejects(unconfirmed.service.removeResidentialTraffic(unconfirmed.userId, 1, "remove-unc-1", unconfirmed.adminId, "note"), { code: "BALANCE_UNIT_UNCONFIRMED" });
  assert.equal(off.evomi.calls.length + unconfirmed.evomi.calls.length, 0);
});

test("an uncertain removal stays locked for review like a credit", async () => {
  const context = setup();
  seedProvisioned(context, context.userId);
  liveBalance(context, 5000);
  context.evomi.changeBalance = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  await quiet(() => assert.rejects(context.service.removeResidentialTraffic(context.userId, 1, "remove-uncertain", context.adminId, "note"), { code: "PROVIDER_REVIEW_REQUIRED" }));
  const [action] = context.db.rows("providerAction");
  assert.deepEqual([action.kind, action.status], ["BALANCE_REMOVE", "UNKNOWN"]);
  assert.equal(context.db.rows("providerWriteLock").length, 1);
});

test("credits are blocked until the MB conversion is confirmed, without calling the provider", async () => {
  const context = setup({ env: { EVOMI_BALANCE_UNIT_CONFIRMED: "false" } });
  seedProvisioned(context, context.userId);
  await assert.rejects(context.service.addResidentialTraffic(context.userId, 1, "key-00000001", context.adminId, "note"), { code: "BALANCE_UNIT_UNCONFIRMED", status: 503 });
  assert.equal(context.evomi.calls.length, 0);
  assert.equal(context.db.rows("providerAction").length, 0);
});

test("a successful credit journals the action and lock before the provider write, then releases the lock", async () => {
  const context = setup();
  const account = seedProvisioned(context, context.userId, { residentialMb: 1000 });
  let stateDuringWrite: { actions: unknown[]; locks: unknown[] } | undefined;
  context.evomi.changeBalance = async (username) => {
    stateDuringWrite = { actions: structuredClone(context.db.rows("providerAction")), locks: structuredClone(context.db.rows("providerWriteLock")) };
    return envelope(customer({ username: String(username) }, { balance: 6000, proxy_key: "k" }));
  };

  const result = await context.service.addResidentialTraffic(context.userId, 5, "key-00000001", context.adminId, "paid invoice 42");

  assert.deepEqual(result, { balance: 6, balanceBeforeMb: 1000, actionId: context.db.rows("providerAction")[0].id, applied: true, replayed: false });
  assert.deepEqual(context.evomi.calls.map((call) => call.method), ["getCustomer", "changeBalance"], "a live balance read, then the write");
  assert.deepEqual(context.evomi.calls[1].args, [account.username, "residential", "add", 5000]);
  assert.equal(stateDuringWrite?.actions.length, 1);
  assert.equal((stateDuringWrite?.actions[0] as { status: string }).status, "PENDING");
  assert.equal(stateDuringWrite?.locks.length, 1);

  const [action] = context.db.rows("providerAction");
  assert.equal(action.status, "APPLIED");
  assert.equal(action.balanceMb, 6000);
  assert.equal(action.balanceBeforeMb, 1000);
  assert.equal(context.db.rows("providerWriteLock").length, 0);
  assert.equal(context.db.rows("providerAccount")[0].residentialMb, 6000);
  assert.equal(context.db.rows("providerAccount")[0].version, 1);
  const audit = context.db.rows("auditLog").find((entry) => entry.action === "RESIDENTIAL_TRAFFIC_ADDED");
  assert.equal(audit?.userId, context.adminId);
  assert.deepEqual(audit?.metadata, { targetUserId: context.userId, amountGb: 5, idempotencyKey: "key-00000001", notes: "paid invoice 42", transactionId: null });
});

test("replaying an applied key returns the stored balance without a second provider write", async () => {
  const context = setup();
  seedProvisioned(context, context.userId);
  const first = await context.service.addResidentialTraffic(context.userId, 2, "key-replay-1", context.adminId, "note");
  const second = await context.service.addResidentialTraffic(context.userId, 2, "key-replay-1", context.adminId, "note");
  assert.equal(second.balance, first.balance);
  assert.equal(second.replayed, true);
  assert.equal(evomiCalls(context, "changeBalance").length, 1);
});

test("replay checks run before the unit-confirmation gate so earlier writes stay visible", async () => {
  const context = setup({ env: { EVOMI_BALANCE_UNIT_CONFIRMED: "false" } });
  context.db.seed("providerAction", { userId: context.userId, idempotencyKey: "key-earlier", amountMb: 1000, balanceBeforeMb: 0, status: "APPLIED", balanceMb: 3000 });
  const replay = await context.service.addResidentialTraffic(context.userId, 1, "key-earlier", context.adminId, "note");
  assert.equal(replay.balance, 3);
});

test("a reused key for a different user or amount is an idempotency conflict", async () => {
  const context = setup();
  seedProvisioned(context, context.userId);
  await context.service.addResidentialTraffic(context.userId, 1, "key-conflict", context.adminId, "note");
  await assert.rejects(context.service.addResidentialTraffic(context.userId, 2, "key-conflict", context.adminId, "note"), { code: "IDEMPOTENCY_CONFLICT" });
  await assert.rejects(context.service.addResidentialTraffic(context.adminId, 1, "key-conflict", context.adminId, "note"), { code: "IDEMPOTENCY_CONFLICT" });
  assert.equal(evomiCalls(context, "changeBalance").length, 1);
});

test("a reused key whose outcome is pending or unknown requires review", async () => {
  for (const status of ["PENDING", "UNKNOWN", "NOT_APPLIED"]) {
    const context = setup();
    seedProvisioned(context, context.userId);
    context.db.seed("providerAction", { userId: context.userId, idempotencyKey: "key-review", amountMb: 1000, balanceBeforeMb: 0, status });
    await assert.rejects(context.service.addResidentialTraffic(context.userId, 1, "key-review", context.adminId, "note"), { code: "PROVIDER_REVIEW_REQUIRED" }, status);
    assert.equal(context.evomi.calls.length, 0);
  }
});

test("credits require a provisioned account", async () => {
  const context = setup();
  await assert.rejects(context.service.addResidentialTraffic(context.userId, 1, "key-nouser", context.adminId, "note"), { code: "NOT_PROVISIONED" });
  assert.equal(context.db.rows("providerAction").length, 0);
});

for (const [label, failure] of [
  ["timeout", () => { throw new EvomiError("timed out", 504, "EVOMI_TIMEOUT"); }],
  ["upstream 5xx", () => { throw new EvomiError("bad gateway", 502, "EVOMI_UPSTREAM_ERROR"); }],
  ["invalid balance", async () => envelope(customer({}, { balance: -1, proxy_key: "k" }))],
] as const) {
  test(`an uncertain provider outcome (${label}) marks the action UNKNOWN and keeps the lock`, async () => {
    const context = setup();
    seedProvisioned(context, context.userId, { residentialMb: 1000 });
    context.evomi.changeBalance = failure as never;
    await quiet(() => assert.rejects(context.service.addResidentialTraffic(context.userId, 1, "key-uncertain", context.adminId, "note"), { code: "PROVIDER_REVIEW_REQUIRED", status: 409 }));
    assert.equal(context.db.rows("providerAction")[0].status, "UNKNOWN");
    assert.equal(context.db.rows("providerWriteLock").length, 1);
    assert.equal(context.db.rows("providerAccount")[0].residentialMb, 1000);

    // The held lock blocks every further credit for this customer until an operator resolves it.
    context.evomi.changeBalance = async () => { throw new Error("must not be called"); };
    await assert.rejects(context.service.addResidentialTraffic(context.userId, 1, "key-after-uncertain", context.adminId, "note"), { code: "PROVIDER_WRITE_IN_PROGRESS" });
    assert.equal(context.db.rows("providerAction").length, 1, "the rejected action must be rolled back");
  });
}

test("two concurrent credits for one customer produce exactly one provider write", async () => {
  const context = setup();
  seedProvisioned(context, context.userId);
  const results = await Promise.allSettled([
    context.service.addResidentialTraffic(context.userId, 1, "key-race-a", context.adminId, "note"),
    context.service.addResidentialTraffic(context.userId, 1, "key-race-b", context.adminId, "note"),
  ]);
  const fulfilled = results.filter((result) => result.status === "fulfilled");
  const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, "PROVIDER_WRITE_IN_PROGRESS");
  assert.equal(evomiCalls(context, "changeBalance").length, 1);
  assert.equal(context.db.rows("providerAction").length, 1);
  assert.equal(context.db.rows("providerWriteLock").length, 0);
});

test("provisioning creates the provider account once and stores the key encrypted", async () => {
  const context = setup();
  const account = await context.service.provisionAccount({ id: context.userId, email: "buyer@example.com" });
  assert.equal(account.username, `op_${context.userId.slice(0, 18)}`);
  assert.notEqual(account.proxyKey, "provider-proxy-key");
  assert.equal(decryptProxyKey(account.proxyKey, testEncryptionKey), "provider-proxy-key");
  assert.equal(context.db.rows("provisionAttempt")[0].status, "APPLIED");
  const again = await context.service.provisionAccount({ id: context.userId, email: "buyer@example.com" });
  assert.equal(again.id, account.id);
  assert.equal(evomiCalls(context, "createCustomer").length, 1);
});

test("concurrent provisioning calls the provider once", async () => {
  const context = setup();
  const results = await Promise.allSettled([
    context.service.provisionAccount({ id: context.userId, email: "buyer@example.com" }),
    context.service.provisionAccount({ id: context.userId, email: "buyer@example.com" }),
  ]);
  assert.equal(evomiCalls(context, "createCustomer").length, 1);
  const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, "PROVISION_IN_PROGRESS");
});

for (const [label, response] of [
  ["a different username", (username: string, email: string) => envelope(customer({ username: `${username}x`, email }))],
  ["a different email", (username: string) => envelope(customer({ username, email: "other@example.com" }))],
  ["no proxy key", (username: string, email: string) => envelope(customer({ username, email }, { balance: 0 }))],
  ["a negative balance", (username: string, email: string) => envelope(customer({ username, email }, { balance: -5, proxy_key: "k" }))],
] as const) {
  test(`provisioning with ${label} leaves the attempt UNKNOWN for review`, async () => {
    const context = setup();
    context.evomi.createCustomer = (async (username: string, email: string) => response(username, email)) as never;
    await quiet(() => assert.rejects(context.service.provisionAccount({ id: context.userId, email: "buyer@example.com" }), { code: "PROVISION_REVIEW_REQUIRED" }));
    assert.equal(context.db.rows("provisionAttempt")[0].status, "UNKNOWN");
    assert.equal(context.db.rows("providerAccount").length, 0);
    await assert.rejects(context.service.provisionAccount({ id: context.userId, email: "buyer@example.com" }), { code: "PROVISION_IN_PROGRESS" });
  });
}

test("resolving a provision requires an unresolved attempt", async () => {
  const context = setup();
  await assert.rejects(context.service.resolveProvision(context.userId, "LINK_CREATED", context.adminId, "checked panel"), { code: "NO_PENDING_PROVISION" });
  context.db.seed("provisionAttempt", { userId: context.userId, username: "op_applied", status: "APPLIED" });
  await assert.rejects(context.service.resolveProvision(context.userId, "LINK_CREATED", context.adminId, "checked panel"), { code: "NO_PENDING_PROVISION" });
});

test("confirming a provision absent refuses when the provider account exists, otherwise clears the attempt", async () => {
  const context = setup();
  context.db.seed("provisionAttempt", { userId: context.userId, username: "op_pending", status: "UNKNOWN" });
  context.evomi.listCustomers = async () => envelope([customer({ username: "op_pending" })]);
  await assert.rejects(context.service.resolveProvision(context.userId, "CONFIRM_NOT_CREATED", context.adminId, "checked panel"), { code: "PROVIDER_ACCOUNT_EXISTS" });
  assert.equal(context.db.rows("provisionAttempt").length, 1);

  context.evomi.listCustomers = async () => envelope([customer({ username: "someone_else" })]);
  assert.deepEqual(await context.service.resolveProvision(context.userId, "CONFIRM_NOT_CREATED", context.adminId, "checked panel"), { status: "NOT_CREATED" });
  assert.equal(context.db.rows("provisionAttempt").length, 0);
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "PROVISION_CONFIRMED_ABSENT"));
});

test("linking a created provider account verifies identity and stores encrypted credentials", async () => {
  const context = setup();
  context.db.seed("provisionAttempt", { userId: context.userId, username: "op_pending", status: "UNKNOWN" });
  context.evomi.getCustomer = async () => envelope(customer({ username: "op_pending", email: "intruder@example.com" }));
  await assert.rejects(context.service.resolveProvision(context.userId, "LINK_CREATED", context.adminId, "checked panel"), { code: "PROVIDER_ACCOUNT_MISMATCH" });

  context.evomi.getCustomer = async () => envelope(customer({ username: "op_pending", email: "BUYER@example.com" }, { balance: 2500, proxy_key: "linked-key" }));
  assert.deepEqual(await context.service.resolveProvision(context.userId, "LINK_CREATED", context.adminId, "checked panel"), { status: "APPLIED" });
  const [account] = context.db.rows("providerAccount");
  assert.equal(account.residentialMb, 2500);
  assert.equal(decryptProxyKey(String(account.proxyKey), testEncryptionKey), "linked-key");
  assert.equal(context.db.rows("provisionAttempt")[0].status, "APPLIED");
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "PROVISION_LINKED"));
});

test("resolving a provider write releases the lock and allows the next credit", async () => {
  for (const outcome of ["APPLIED", "NOT_APPLIED"] as const) {
    const context = setup();
    const account = seedProvisioned(context, context.userId, { residentialMb: 1000 });
    const action = context.db.seed("providerAction", { userId: context.userId, idempotencyKey: `key-${outcome}`, amountMb: 1000, balanceBeforeMb: 1000, status: "UNKNOWN" });
    context.db.seed("providerWriteLock", { userId: context.userId, actionId: action.id });
    context.evomi.getCustomer = async () => envelope(customer({ username: String(account.username) }, { balance: outcome === "APPLIED" ? 2000 : 1000, proxy_key: "k" }));

    const result = await context.service.resolveProviderAction(String(action.id), outcome, context.adminId, "checked provider history");
    assert.equal(result.status, outcome);
    assert.equal(context.db.rows("providerAction")[0].status, outcome);
    assert.equal(context.db.rows("providerWriteLock").length, 0);
    assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "PROVIDER_WRITE_RECONCILED"));
    await assert.rejects(context.service.resolveProviderAction(String(action.id), outcome, context.adminId, "checked provider history"), { code: "NO_PENDING_WRITE" });

    await context.service.addResidentialTraffic(context.userId, 1, `key-next-${outcome}`, context.adminId, "note");
    assert.equal(evomiCalls(context, "changeBalance").length, 1);
  }
});

test("resolving a provider write refuses when the lock belongs to another action", async () => {
  const context = setup();
  seedProvisioned(context, context.userId);
  const action = context.db.seed("providerAction", { userId: context.userId, idempotencyKey: "key-stale", amountMb: 1000, balanceBeforeMb: 0, status: "UNKNOWN" });
  context.db.seed("providerWriteLock", { userId: context.userId, actionId: "some-other-action" });
  await assert.rejects(context.service.resolveProviderAction(String(action.id), "APPLIED", context.adminId, "checked provider history"), { code: "WRITE_LOCK_CHANGED" });
  assert.equal(context.db.rows("providerAction")[0].status, "UNKNOWN");
  assert.equal(context.db.rows("providerWriteLock").length, 1);
});

test("balance refresh validates the provider account and uses the optimistic version", async () => {
  const context = setup();
  const account = seedProvisioned(context, context.userId, { residentialMb: 1000 });
  const [row] = await context.deps.db.providerAccount.findMany();

  context.evomi.getCustomer = async () => envelope(customer({ username: "someone_else" }));
  await assert.rejects(context.service.refreshResidentialBalance(row), { code: "PROVIDER_ACCOUNT_MISMATCH", status: 502 });
  context.evomi.getCustomer = async () => envelope(customer({ username: String(account.username) }, { balance: Number.NaN, proxy_key: "k" }));
  await assert.rejects(context.service.refreshResidentialBalance(row), { code: "PROVIDER_INVALID_BALANCE", status: 502 });

  context.evomi.getCustomer = async () => envelope(customer({ username: String(account.username) }, { balance: 4321.4, proxy_key: "k" }));
  const updated = await context.service.refreshResidentialBalance(row);
  assert.equal(updated.residentialMb, 4321);
  assert.equal(updated.version, 1);

  // A stale snapshot does not overwrite a newer balance.
  context.evomi.getCustomer = async () => envelope(customer({ username: String(account.username) }, { balance: 1, proxy_key: "k" }));
  const stale = await context.service.refreshResidentialBalance(row);
  assert.equal(stale.residentialMb, 4321);
});

test("proxy credentials decrypt the stored key and fall back to the provider gateway without PROXY_HOST", async () => {
  const context = setup();
  const account = seedProvisioned(context, context.userId, { proxyKey: "secret-proxy-key" });
  const [row] = await context.deps.db.providerAccount.findMany();
  assert.deepEqual(context.service.proxyCredentials(row), { host: "gw.example.test", httpsHost: null, portHttp: 1000, portHttps: 1001, portSocks5: 1002, username: account.username, password: "secret-proxy-key" });
  const noHost = createProviderService(testDeps({ env: { PROXY_HOST: "" } }).deps);
  assert.equal(noHost.proxyCredentials(row).host, "rp.evomi.com");
});

test("a credit the provider refused before processing is released so the same key can retry", async () => {
  const context = setup();
  seedProvisioned(context, context.userId, { residentialMb: 1000 });
  context.evomi.changeBalance = async () => { throw new EvomiError("Evomi rejected the reseller API key.", 503, "EVOMI_AUTH_REJECTED", undefined, 401); };
  await assert.rejects(context.service.addResidentialTraffic(context.userId, 1, "key-rejected", context.adminId, "note"), { code: "EVOMI_AUTH_REJECTED" });
  assert.equal(context.db.rows("providerAction").length, 0);
  assert.equal(context.db.rows("providerWriteLock").length, 0);
  assert.equal(context.db.rows("providerAccount")[0].residentialMb, 1000);
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "PROVIDER_WRITE_REJECTED"));

  context.evomi.changeBalance = async (username) => envelope(customer({ username: String(username) }, { balance: 2000, proxy_key: "k" }));
  const retried = await context.service.addResidentialTraffic(context.userId, 1, "key-rejected", context.adminId, "note");
  assert.equal(retried.balance, 2);
});

test("a rate-limited credit is also released, but a timeout still requires review", async () => {
  const limited = setup();
  seedProvisioned(limited, limited.userId);
  limited.evomi.changeBalance = async () => { throw new EvomiError("busy", 429, "EVOMI_RATE_LIMITED", "5", 429); };
  await assert.rejects(limited.service.addResidentialTraffic(limited.userId, 1, "key-busy", limited.adminId, "note"), { code: "EVOMI_RATE_LIMITED" });
  assert.equal(limited.db.rows("providerWriteLock").length, 0);

  const timedOut = setup();
  seedProvisioned(timedOut, timedOut.userId);
  timedOut.evomi.changeBalance = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  await quiet(() => assert.rejects(timedOut.service.addResidentialTraffic(timedOut.userId, 1, "key-timeout", timedOut.adminId, "note"), { code: "PROVIDER_REVIEW_REQUIRED" }));
  assert.equal(timedOut.db.rows("providerWriteLock").length, 1);
});

test("provisioning refused before processing clears the attempt so the admin can retry", async () => {
  const context = setup();
  context.evomi.createCustomer = async () => { throw new EvomiError("Evomi rejected the reseller API key.", 503, "EVOMI_AUTH_REJECTED", undefined, 401); };
  await assert.rejects(context.service.provisionAccount({ id: context.userId, email: "buyer@example.com" }), { code: "EVOMI_AUTH_REJECTED" });
  assert.equal(context.db.rows("provisionAttempt").length, 0);

  context.evomi.createCustomer = async (username, email) => envelope(customer({ username, email }), 201);
  const account = await context.service.provisionAccount({ id: context.userId, email: "buyer@example.com" });
  assert.equal(account.username, `op_${context.userId.slice(0, 18)}`);
});

test("with provider writes disabled, nothing is journaled and the provider is never called", async () => {
  const context = setup({ env: { EVOMI_WRITES_ENABLED: "false", EVOMI_BALANCE_UNIT_CONFIRMED: "false" } });
  await assert.rejects(context.service.provisionAccount({ id: context.userId, email: "buyer@example.com" }), { code: "PROVIDER_WRITES_DISABLED", status: 503 });
  assert.equal(context.db.rows("provisionAttempt").length, 0);

  seedProvisioned(context, context.userId);
  await assert.rejects(context.service.addResidentialTraffic(context.userId, 1, "key-writes-off", context.adminId, "note"), { code: "PROVIDER_WRITES_DISABLED" });
  assert.equal(context.db.rows("providerAction").length, 0);
  assert.equal(context.db.rows("providerWriteLock").length, 0);
  assert.equal(context.evomi.calls.length, 0);
});

test("an already applied credit still replays while writes are disabled", async () => {
  const context = setup({ env: { EVOMI_WRITES_ENABLED: "false", EVOMI_BALANCE_UNIT_CONFIRMED: "false" } });
  context.db.seed("providerAction", { userId: context.userId, idempotencyKey: "key-applied-earlier", amountMb: 1000, balanceBeforeMb: 0, status: "APPLIED", balanceMb: 5000 });
  assert.equal((await context.service.addResidentialTraffic(context.userId, 1, "key-applied-earlier", context.adminId, "note")).balance, 5);
  assert.equal(context.evomi.calls.length, 0);
});

test("an existing provider account is returned even while writes are disabled", async () => {
  const context = setup({ env: { EVOMI_WRITES_ENABLED: "false", EVOMI_BALANCE_UNIT_CONFIRMED: "false" } });
  const account = seedProvisioned(context, context.userId);
  assert.equal((await context.service.provisionAccount({ id: context.userId, email: "buyer@example.com" })).id, account.id);
});

test("a credit that never left the provider queue is released for a safe retry", async () => {
  const context = setup();
  seedProvisioned(context, context.userId, { residentialMb: 1000 });
  context.evomi.changeBalance = async () => { throw new EvomiError("The provider request queue is busy.", 503, "EVOMI_QUEUE_BUSY"); };
  await assert.rejects(context.service.addResidentialTraffic(context.userId, 1, "key-queue-busy", context.adminId, "note"), { code: "EVOMI_QUEUE_BUSY" });
  assert.equal(context.db.rows("providerAction").length, 0);
  assert.equal(context.db.rows("providerWriteLock").length, 0);
});
