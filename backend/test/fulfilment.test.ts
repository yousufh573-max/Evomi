import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyFulfilmentError } from "../src/billing/failures.ts";
import { createFulfilment } from "../src/billing/fulfilment.ts";
import { HttpError } from "../src/http/errors.ts";
import { EvomiError } from "../src/provider/evomi-error.ts";
import { createProviderService } from "../src/provider/service.ts";
import { customer, envelope, seedProvisioned, seedUser, testDeps } from "./helpers/fakes.ts";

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
    order: (amountGb = 5, status = "PENDING") => String(context.db.seed("transaction", { userId, amountGb, status, method: "admin" }).id),
  };
}

const credits = (context: ReturnType<typeof setup>) => context.evomi.calls.filter((call) => call.method === "changeBalance");
const approve = (context: ReturnType<typeof setup>, id: string, from: Array<"PENDING" | "FAILED"> = ["PENDING"]) =>
  context.fulfilment.fulfil(id, { from, provisionIfNeeded: true, actorId: context.adminId, notes: "paid" });

test("approving a transaction credits it once and records the balance snapshots", async () => {
  const context = setup();
  seedProvisioned(context, context.userId, { residentialMb: 1000 });
  const id = context.order(5);
  const result = await approve(context, id);
  assert.equal(result.status, "APPROVED");
  assert.equal(result.balanceBeforeMb, 1000);
  assert.equal(result.balanceAfterMb, 6000);
  assert.equal(result.approvedById, context.adminId);
  assert.equal(result.fulfilAttempts, 1);
  const [action] = context.db.rows("providerAction");
  assert.equal(action.idempotencyKey, `tx:${id}:1`);
  assert.equal(action.transactionId, id);
  assert.deepEqual(credits(context)[0].args, [`op_${context.userId.slice(0, 18)}`, "residential", "add", 5000]);
});

test("two approvals at once credit the transaction only once", async () => {
  const context = setup();
  seedProvisioned(context, context.userId);
  const id = context.order(2);
  const results = await Promise.allSettled([approve(context, id), approve(context, id)]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
  assert.equal(rejected?.reason.code, "TRANSACTION_CHANGED");
  assert.equal(credits(context).length, 1);
});

test("admin approval provisions a missing account; automatic paths may not", async () => {
  const provisioned = setup();
  await approve(provisioned, provisioned.order(1));
  assert.equal(provisioned.db.rows("providerAccount").length, 1);
  assert.equal(credits(provisioned).length, 1);

  const automatic = setup();
  const id = automatic.order(1);
  await assert.rejects(automatic.fulfilment.fulfil(id, { from: ["PENDING"], provisionIfNeeded: false, actorId: automatic.adminId, notes: "" }), { code: "NOT_PROVISIONED" });
  const transaction = automatic.db.rows("transaction").find((row) => row.id === id)!;
  assert.equal(transaction.status, "FAILED");
  assert.equal(transaction.failureCategory, "ACCOUNT_PROVISIONING");
  assert.equal(automatic.evomi.calls.filter((call) => call.method === "createCustomer").length, 0);
});

test("with writes disabled the transaction fails safely and a later retry uses a fresh key", async () => {
  const context = setup({ env: { EVOMI_WRITES_ENABLED: "false", EVOMI_BALANCE_UNIT_CONFIRMED: "false" } });
  seedProvisioned(context, context.userId, { residentialMb: 1000 });
  const id = context.order(3);
  await assert.rejects(approve(context, id), { code: "PROVIDER_WRITES_DISABLED" });
  const failed = context.db.rows("transaction").find((row) => row.id === id)!;
  assert.equal(failed.status, "FAILED");
  assert.equal(context.db.rows("providerAction").length, 0);

  // The operator turns writes on and retries; the second attempt has its own idempotency key.
  const enabledDeps = { ...context.deps, config: { ...context.deps.config, evomi: { ...context.deps.config.evomi, writesEnabled: true, balanceUnitConfirmed: true } } };
  const enabled = createFulfilment(enabledDeps, createProviderService(enabledDeps));
  await assert.rejects(enabled.fulfil(id, { from: ["PENDING"], provisionIfNeeded: true, actorId: context.adminId, notes: "" }), { code: "TRANSACTION_CHANGED" }, "a failed transaction is not a first attempt");
  const retried = await enabled.fulfil(id, { from: ["FAILED"], provisionIfNeeded: true, actorId: context.adminId, notes: "retry after enabling writes" });
  assert.equal(retried.status, "APPROVED");
  assert.equal(context.db.rows("providerAction")[0].idempotencyKey, `tx:${id}:2`);
  assert.equal(credits(context).length, 1);
});

test("an uncertain credit needs review, blocks retries, and settles with its write", async () => {
  const context = setup();
  const account = seedProvisioned(context, context.userId, { residentialMb: 1000 });
  const id = context.order(2);
  context.evomi.changeBalance = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  await quiet(() => assert.rejects(approve(context, id), { code: "PROVIDER_REVIEW_REQUIRED" }));
  const transaction = context.db.rows("transaction").find((row) => row.id === id)!;
  assert.equal(transaction.status, "REVIEW_REQUIRED");
  assert.equal(transaction.failureCategory, "TRAFFIC_ALLOCATION");
  await assert.rejects(approve(context, id, ["FAILED"]), { code: "PROVIDER_REVIEW_REQUIRED" });

  // The operator checks the provider and finds the credit landed.
  context.evomi.getCustomer = async () => envelope(customer({ username: String(account.username) }, { balance: 3000, proxy_key: "k" }));
  const action = context.db.rows("providerAction")[0];
  await context.provider.resolveProviderAction(String(action.id), "APPLIED", context.adminId, "checked provider dashboard");
  const settled = context.db.rows("transaction").find((row) => row.id === id)!;
  assert.equal(settled.status, "APPROVED");
  assert.equal(settled.balanceAfterMb, 3000);
});

test("a write that never landed returns its transaction to a safe retry", async () => {
  const context = setup();
  const account = seedProvisioned(context, context.userId, { residentialMb: 1000 });
  const id = context.order(2);
  context.evomi.changeBalance = async () => { throw new EvomiError("timed out", 502, "EVOMI_TIMEOUT"); };
  await quiet(() => assert.rejects(approve(context, id)));
  context.evomi.getCustomer = async () => envelope(customer({ username: String(account.username) }, { balance: 1000, proxy_key: "k" }));
  await context.provider.resolveProviderAction(String(context.db.rows("providerAction")[0].id), "NOT_APPLIED", context.adminId, "provider balance unchanged");
  assert.equal(context.db.rows("transaction").find((row) => row.id === id)!.status, "FAILED");

  context.evomi.changeBalance = async (username) => envelope(customer({ username: String(username) }, { balance: 3000, proxy_key: "k" }));
  const retried = await approve(context, id, ["FAILED"]);
  assert.equal(retried.status, "APPROVED");
  assert.equal(context.db.rows("providerAction").length, 2);
});

test("only certain non-delivery is classified as safe to retry", () => {
  const table: Array<[unknown, string, string]> = [
    [new EvomiError("rejected", 503, "EVOMI_AUTH_REJECTED"), "FAILED", "PROVIDER_UNAVAILABLE"],
    [new EvomiError("busy", 503, "EVOMI_QUEUE_BUSY"), "FAILED", "PROVIDER_UNAVAILABLE"],
    [new HttpError(503, "PROVIDER_WRITES_DISABLED", "off"), "FAILED", "TRAFFIC_ALLOCATION"],
    [new HttpError(409, "NOT_PROVISIONED", "missing"), "FAILED", "ACCOUNT_PROVISIONING"],
    [new HttpError(409, "PROVISION_REVIEW_REQUIRED", "uncertain"), "FAILED", "ACCOUNT_PROVISIONING"],
    [new HttpError(409, "PROVIDER_REVIEW_REQUIRED", "uncertain"), "REVIEW_REQUIRED", "TRAFFIC_ALLOCATION"],
    [new EvomiError("timed out", 502, "EVOMI_TIMEOUT"), "REVIEW_REQUIRED", "TRAFFIC_ALLOCATION"],
    [new Error("unexpected"), "REVIEW_REQUIRED", "TRAFFIC_ALLOCATION"],
  ];
  for (const [error, status, failureCategory] of table) assert.deepEqual(classifyFulfilmentError(error), { status, failureCategory }, String(error));
});
