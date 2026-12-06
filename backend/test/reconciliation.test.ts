import assert from "node:assert/strict";
import { test } from "node:test";
import { EvomiError } from "../src/provider/evomi-error.ts";
import { createReconciler } from "../src/provider/reconciliation.ts";
import { ACTION_SETTLE_MS, PROVISION_SETTLE_MS, STALE_PENDING_MS } from "../src/provider/reconciliation-policy.ts";
import { createProviderService } from "../src/provider/service.ts";
import { decryptProxyKey } from "../src/secrets.ts";
import { customer, envelope, seedProvisioned, seedUser, testDeps, testEncryptionKey } from "./helpers/fakes.ts";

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
  return { ...context, userId: String(user.id), adminId: String(admin.id), reconciler: createReconciler(context.deps), service: createProviderService(context.deps) };
}

const WRITE_METHODS = new Set(["createCustomer", "changeBalance", "resetResidentialKey"]);
const providerWrites = (context: ReturnType<typeof setup>) => context.evomi.calls.filter((call) => WRITE_METHODS.has(call.method));

test("an uncertain create that reached the provider is linked once the settle time has passed", async () => {
  const context = setup();
  const username = `op_${context.userId.slice(0, 18)}`;
  context.evomi.createCustomer = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  await quiet(() => assert.rejects(context.service.provisionAccount({ id: context.userId, email: "buyer@example.com" }), { code: "PROVISION_REVIEW_REQUIRED" }));
  assert.equal(context.db.rows("provisionAttempt")[0].status, "UNKNOWN");

  // The create landed after all.
  context.evomi.listCustomers = async () => envelope([customer({ username, email: "BUYER@example.com" }, { balance: 0, proxy_key: "landed-key" })]);
  assert.deepEqual(await context.reconciler.runOnce(), [], "nothing is checked before the settle time");

  context.clock.advance(PROVISION_SETTLE_MS);
  assert.deepEqual(await quiet(() => context.reconciler.runOnce()), ["linked"]);
  const [account] = context.db.rows("providerAccount");
  assert.equal(account.username, username);
  assert.equal(decryptProxyKey(String(account.proxyKey), testEncryptionKey), "landed-key");
  assert.equal(context.db.rows("provisionAttempt")[0].status, "APPLIED");
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "PROVISION_AUTO_LINKED" && entry.userId === null));
  assert.deepEqual(await context.reconciler.runOnce(), [], "a settled attempt is not checked again");
});

test("an uncertain create that never reached the provider is cleared so it can be retried", async () => {
  const context = setup();
  context.db.seed("provisionAttempt", { userId: context.userId, username: "op_absent", status: "UNKNOWN", nextCheckAt: context.clock() });
  context.evomi.listCustomers = async () => envelope([customer({ username: "someone_else" })]);
  assert.deepEqual(await quiet(() => context.reconciler.runOnce()), ["confirmed-absent"]);
  assert.equal(context.db.rows("provisionAttempt").length, 0);
  assert.ok(context.db.rows("auditLog").some((entry) => entry.action === "PROVISION_AUTO_CONFIRMED_ABSENT"));

  // The admin can now provision normally.
  const account = await context.service.provisionAccount({ id: context.userId, email: "buyer@example.com" });
  assert.equal(account.username, `op_${context.userId.slice(0, 18)}`);
});

test("a provider account that does not match goes to operator review and leaves the queue", async () => {
  const context = setup();
  context.db.seed("provisionAttempt", { userId: context.userId, username: "op_mismatch", status: "UNKNOWN", nextCheckAt: context.clock() });
  context.evomi.listCustomers = async () => envelope([customer({ username: "op_mismatch", email: "intruder@example.com" })]);
  assert.deepEqual(await quiet(() => context.reconciler.runOnce()), ["needs-review"]);
  const [attempt] = context.db.rows("provisionAttempt");
  assert.equal(attempt.status, "UNKNOWN");
  assert.equal(attempt.nextCheckAt, null);
  assert.deepEqual(attempt.evidence, { checkedAt: context.clock().toISOString(), found: true, emailMatches: false, validAccount: true });
  assert.equal(context.db.rows("providerAccount").length, 0);

  context.clock.advance(7 * 24 * 60 * 60 * 1000);
  assert.deepEqual(await context.reconciler.runOnce(), [], "review rows are never re-checked automatically");
});

test("a failed check backs off and tries again later", async () => {
  const context = setup();
  context.db.seed("provisionAttempt", { userId: context.userId, username: "op_retry", status: "UNKNOWN", nextCheckAt: context.clock() });
  context.evomi.listCustomers = async () => { throw new EvomiError("down", 502, "EVOMI_UPSTREAM_ERROR"); };
  assert.deepEqual(await quiet(() => context.reconciler.runOnce()), ["retry-later"]);
  const [attempt] = context.db.rows("provisionAttempt");
  assert.equal(attempt.checkAttempts, 1);
  assert.equal((attempt.nextCheckAt as Date).getTime() - context.clock().getTime(), 15 * 60 * 1000);
  assert.deepEqual(await context.reconciler.runOnce(), [], "not before the back-off ends");

  context.clock.advance(15 * 60 * 1000);
  context.evomi.listCustomers = async () => envelope([]);
  assert.deepEqual(await quiet(() => context.reconciler.runOnce()), ["confirmed-absent"]);
});

test("a write left PENDING by a crash is picked up only after it is clearly stale", async () => {
  const context = setup();
  context.db.seed("provisionAttempt", { userId: context.userId, username: "op_crashed", status: "PENDING" });
  context.evomi.listCustomers = async () => envelope([]);
  assert.deepEqual(await context.reconciler.runOnce(), [], "a fresh PENDING row may still be in flight");
  context.clock.advance(STALE_PENDING_MS);
  assert.deepEqual(await quiet(() => context.reconciler.runOnce()), ["confirmed-absent"]);
});

test("an uncertain credit gets balance evidence and is never decided automatically", async () => {
  const context = setup();
  seedProvisioned(context, context.userId, { residentialMb: 1000 });
  context.evomi.changeBalance = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  await quiet(() => assert.rejects(context.service.addResidentialTraffic(context.userId, 2, "credit-uncertain", context.adminId, "note"), { code: "PROVIDER_REVIEW_REQUIRED" }));

  context.evomi.getCustomer = async (username) => envelope(customer({ username }, { balance: 3000, proxy_key: "k" }));
  context.clock.advance(ACTION_SETTLE_MS);
  assert.deepEqual(await quiet(() => context.reconciler.runOnce()), ["needs-review"]);

  const [action] = context.db.rows("providerAction");
  assert.equal(action.status, "UNKNOWN", "only an operator decides a balance write");
  assert.equal(action.nextCheckAt, null);
  const evidence = action.evidence as Record<string, unknown>;
  assert.equal(evidence.balanceBeforeMb, 1000);
  assert.equal(evidence.expectedIfAppliedMb, 3000);
  assert.equal(evidence.currentMb, 3000);
  assert.equal(evidence.matchesApplied, true);
  assert.equal(evidence.matchesNotApplied, false);
  assert.equal(context.db.rows("providerWriteLock").length, 1, "the lock stays until the operator resolves it");
  assert.equal(providerWrites(context).length, 1, "only the original credit attempt ever wrote");
});

test("the worker only reads from the provider, even with writes disabled", async () => {
  const context = setup({ env: { EVOMI_WRITES_ENABLED: "false", EVOMI_BALANCE_UNIT_CONFIRMED: "false" } });
  seedProvisioned(context, context.userId);
  context.db.seed("provisionAttempt", { userId: String(context.adminId), username: "op_admin", status: "UNKNOWN", nextCheckAt: context.clock() });
  context.db.seed("providerAction", { userId: context.userId, idempotencyKey: "credit-read-only", amountMb: 1000, balanceBeforeMb: 1000, status: "UNKNOWN", nextCheckAt: context.clock() });
  context.evomi.listCustomers = async () => envelope([customer({ username: "op_admin", email: "nobody@example.com" })]);
  await quiet(() => context.reconciler.runOnce());
  assert.deepEqual(providerWrites(context), []);
  assert.deepEqual([...new Set(context.evomi.calls.map((call) => call.method))].sort(), ["getCustomer", "listCustomers"]);
});

test("two runs at the same time check each row once", async () => {
  const context = setup();
  context.db.seed("provisionAttempt", { userId: context.userId, username: "op_race", status: "UNKNOWN", nextCheckAt: context.clock() });
  context.evomi.listCustomers = async () => envelope([]);
  const results = await quiet(() => Promise.all([context.reconciler.runOnce(), context.reconciler.runOnce()]));
  assert.deepEqual(results.flat().filter((outcome) => outcome !== "skipped"), ["confirmed-absent"]);
  assert.equal(context.evomi.calls.filter((call) => call.method === "listCustomers").length, 1);
});

test("an operator can still resolve a write after the worker recorded evidence", async () => {
  const context = setup();
  const account = seedProvisioned(context, context.userId, { residentialMb: 1000 });
  const action = context.db.seed("providerAction", { userId: context.userId, idempotencyKey: "credit-operator", amountMb: 1000, balanceBeforeMb: 1000, status: "UNKNOWN", nextCheckAt: context.clock() });
  context.db.seed("providerWriteLock", { userId: context.userId, actionId: action.id });
  context.evomi.getCustomer = async () => envelope(customer({ username: String(account.username) }, { balance: 2000, proxy_key: "k" }));
  await quiet(() => context.reconciler.runOnce());
  const result = await context.service.resolveProviderAction(String(action.id), "APPLIED", context.adminId, "checked provider dashboard");
  assert.equal(result.status, "APPLIED");
  assert.equal(context.db.rows("providerWriteLock").length, 0);
});
