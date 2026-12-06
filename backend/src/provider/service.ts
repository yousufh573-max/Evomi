import { Prisma, type ProviderAccount } from "@prisma/client";
import type { AppDeps } from "../deps.ts";
import { HttpError } from "../http/errors.ts";
import { decryptProxyKey, encryptProxyKey, proxyKeyFingerprint } from "../secrets.ts";
import { logFailure, logNotice } from "../logger.ts";
import { providerRejectedBeforeProcessing } from "./errors.ts";
import { ACTION_SETTLE_MS, KEY_RESET_SETTLE_MS, KEY_REVEAL_WINDOW_MS, PROVISION_SETTLE_MS, STALE_PENDING_MS } from "./reconciliation-policy.ts";

type ProviderDeps = Pick<AppDeps, "db" | "evomi" | "config" | "now">;

export type TrafficDirection = "add" | "remove";
type BalanceKind = "BALANCE_ADD" | "BALANCE_REMOVE";

// A replayed idempotency key must describe exactly the same write, including its direction.
export function providerActionMatchesInput(
  existing: { userId: string; amountMb: number; transactionId?: string | null; kind?: string },
  input: { userId: string; amountMb: number; transactionId?: string | null; kind?: BalanceKind },
) {
  return existing.userId === input.userId && existing.amountMb === input.amountMb && (existing.transactionId ?? null) === (input.transactionId ?? null)
    && (existing.kind ?? "BALANCE_ADD") === (input.kind ?? "BALANCE_ADD");
}

export type CreditOptions = {
  transactionId?: string;
  /** The fulfilment attempt sending this credit. Journaling refuses unless the transaction is still in that attempt. */
  attempt?: number;
};

export type SettleOptions = {
  /** Where a linked transaction goes when the write did not land: FAILED (retryable) unless an operator closes it. */
  notAppliedStatus?: "FAILED" | "CANCELLED" | "REJECTED";
};

export function createProviderService(deps: ProviderDeps) {
  const { db, evomi, config } = deps;
  const encryptionKey = config.proxyKeyEncryptionKey;

  // Nothing reaches the provider's write endpoints, and nothing is journaled, while writes are off.
  function assertWritesEnabled() {
    if (!config.evomi.writesEnabled) {
      throw new HttpError(503, "PROVIDER_WRITES_DISABLED", "Provider writes are disabled in the backend configuration.");
    }
  }

  async function findProviderAccount(userId: string) {
    return db.providerAccount.findUnique({ where: { userId } });
  }

  /**
   * Creates the customer's provider account, or returns the one they have. A new account is audited in the same
   * database transaction that stores it, under `audit.actorId` (the administrator, or the customer redeeming a code).
   */
  async function provisionAccount(user: { id: string; email: string }, audit?: { actorId: string; transactionId?: string }) {
    // Every call made for someone is audited: a new account in the transaction that stores it, otherwise here.
    const auditRow = (how?: "existing" | "linked") => ({
      userId: audit!.actorId, action: "CUSTOMER_PROVISIONED",
      metadata: { targetUserId: user.id, ...(how ? { [how]: true } : {}), ...(audit!.transactionId ? { transactionId: audit!.transactionId } : {}) },
    });
    const recordFound = (how: "existing" | "linked") => audit ? db.auditLog.create({ data: auditRow(how) }).catch(() => undefined) : undefined;
    const existing = await findProviderAccount(user.id);
    if (existing) {
      await recordFound("existing");
      return existing;
    }
    assertWritesEnabled();
    const username = `op_${user.id.slice(0, 18)}`;
    try {
      await db.provisionAttempt.create({ data: { userId: user.id, username } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        // Another attempt exists (in progress or awaiting review). This caller sent nothing.
        throw new HttpError(409, "PROVISION_IN_PROGRESS", "Provisioning is already in progress or awaiting review for this customer.");
      }
      throw error;
    }

    try {
      const envelope = await evomi.createCustomer(username, user.email);
      if (envelope.data.username !== username || envelope.data.email.toLowerCase() !== user.email.toLowerCase()) throw new Error("Provider returned a different customer.");
      const product = envelope.data.products.residential;
      if (!product?.proxy_key || typeof product.balance !== "number" || !Number.isFinite(product.balance) || product.balance < 0) throw new Error("Provider did not return valid residential credentials and balance.");
      const encryptedProxyKey = encryptProxyKey(product.proxy_key, encryptionKey);
      const account = await db.$transaction(async (tx) => {
        const created = await tx.providerAccount.create({ data: {
          userId: user.id, username, proxyKey: encryptedProxyKey,
          residentialMb: Math.max(0, Math.round(product.balance ?? 0)), lastSyncAt: deps.now(),
        } });
        await tx.provisionAttempt.update({ where: { userId: user.id }, data: { status: "APPLIED" } });
        if (audit) {
          await tx.auditLog.create({ data: auditRow() });
        }
        return created;
      });
      return account;
    } catch (error) {
      if (providerRejectedBeforeProcessing(error)) {
        // The provider refused before creating anything, so clear the attempt and let the admin retry.
        await db.provisionAttempt.deleteMany({ where: { userId: user.id, status: "PENDING" } });
        throw error;
      }
      const linked = await findProviderAccount(user.id).catch(() => null);
      // Stored meanwhile by reconciliation, which audits its own link; this caller's request is recorded too.
      if (linked) {
        await recordFound("linked");
        return linked;
      }
      // The reconciliation worker checks the provider once a request still in flight has had time to land.
      await db.provisionAttempt.updateMany({ where: { userId: user.id, status: "PENDING" }, data: { status: "UNKNOWN", nextCheckAt: new Date(deps.now().getTime() + PROVISION_SETTLE_MS) } }).catch(() => undefined);
      logFailure(user.id, "PROVISION_REVIEW_REQUIRED", error);
      throw new HttpError(409, "PROVISION_REVIEW_REQUIRED", "Provisioning outcome is uncertain. Review the provider account before retrying.");
    }
  }

  async function refreshResidentialBalance(account: ProviderAccount) {
    const envelope = await evomi.getCustomer(account.username);
    if (envelope.data.username !== account.username) throw new HttpError(502, "PROVIDER_ACCOUNT_MISMATCH", "Provider returned a different customer.");
    const mb = envelope.data.products.residential?.balance;
    if (typeof mb !== "number" || !Number.isFinite(mb) || mb < 0) throw new HttpError(502, "PROVIDER_INVALID_BALANCE", "Provider returned an invalid balance.");
    // A key reset that landed after it was settled leaves the provider with a newer key; store it,
    // unless a write is still unsettled for this customer.
    const key = envelope.data.products.residential?.proxy_key;
    const keyChanged = Boolean(key) && !(await db.providerWriteLock.findUnique({ where: { userId: account.userId } })) && decryptProxyKey(account.proxyKey, encryptionKey) !== key;
    await db.providerAccount.updateMany({
      where: { id: account.id, version: account.version },
      data: { residentialMb: Math.round(mb), lastSyncAt: deps.now(), version: { increment: 1 }, ...(keyChanged ? { proxyKey: encryptProxyKey(key!, encryptionKey) } : {}) },
    });
    return db.providerAccount.findUniqueOrThrow({ where: { id: account.id } });
  }

  function proxyCredentials(account: ProviderAccount) {
    return { host: config.proxyHost, httpsHost: config.proxyHttpsHost || null, portHttp: 1000, portHttps: 1001, portSocks5: 1002, username: account.username, password: decryptProxyKey(account.proxyKey, encryptionKey) };
  }

  /** Paid traffic and operator credits. */
  function addResidentialTraffic(userId: string, amountGb: number, idempotencyKey: string, actorId: string, notes: string, options: CreditOptions = {}) {
    return changeResidentialTraffic("add", userId, amountGb, idempotencyKey, actorId, notes, options);
  }

  /** Operator-only: takes traffic back. Never linked to a payment, and never more than the live balance. */
  function removeResidentialTraffic(userId: string, amountGb: number, idempotencyKey: string, actorId: string, notes: string) {
    return changeResidentialTraffic("remove", userId, amountGb, idempotencyKey, actorId, notes);
  }

  async function changeResidentialTraffic(direction: TrafficDirection, userId: string, amountGb: number, idempotencyKey: string, actorId: string, notes: string, options: CreditOptions = {}) {
    const amountMb = amountGb * 1000;
    const kind: BalanceKind = direction === "add" ? "BALANCE_ADD" : "BALANCE_REMOVE";
    const transactionId = options.transactionId ?? null;
    const existing = await db.providerAction.findUnique({ where: { idempotencyKey } });
    if (existing) {
      if (!providerActionMatchesInput(existing, { userId, amountMb, transactionId, kind })) throw new HttpError(409, "IDEMPOTENCY_CONFLICT", "This request key was used for another operation.");
      if (existing.status === "APPLIED" && existing.balanceMb !== null) {
        return { balance: existing.balanceMb / 1000, balanceBeforeMb: existing.balanceBeforeMb, actionId: existing.id, applied: true, replayed: true };
      }
      throw new HttpError(409, "PROVIDER_REVIEW_REQUIRED", "The earlier provider write needs review before another attempt.");
    }
    assertWritesEnabled();
    if (!config.evomi.balanceUnitConfirmed) {
      throw new HttpError(503, "BALANCE_UNIT_UNCONFIRMED", "Residential balance writes are paused until the provider's MB conversion is confirmed.");
    }
    const account = await findProviderAccount(userId);
    if (!account) throw new HttpError(409, "NOT_PROVISIONED", "Provision the customer before changing their traffic.");

    // A live balance just before the write, so the journal's "before" figure is what the
    // reconciliation evidence and the transaction snapshot are measured against.
    let balanceBeforeMb: number;
    try {
      const live = (await evomi.getCustomer(account.username, { forWrite: true })).data;
      const mb = live.products.residential?.balance;
      if (live.username !== account.username || typeof mb !== "number" || !Number.isFinite(mb) || mb < 0) throw new Error("Unreadable balance.");
      balanceBeforeMb = Math.round(mb);
    } catch (error) {
      logFailure(userId, "PROVIDER_BALANCE_UNAVAILABLE", error);
      throw new HttpError(503, "PROVIDER_BALANCE_UNAVAILABLE", "The current balance could not be read, so no traffic was sent. Try again shortly.");
    }
    // Removing more than is left would leave the outcome to the provider's rules; refuse before anything is journaled.
    if (direction === "remove" && amountMb > balanceBeforeMb) {
      throw new HttpError(409, "INSUFFICIENT_BALANCE", `The customer has ${balanceBeforeMb / 1000} GB left; remove at most that.`);
    }

    let action: { id: string; balanceBeforeMb: number };
    try {
      action = await db.$transaction(async (tx) => {
        if (transactionId && options.attempt !== undefined) {
          // Fences a slow attempt: once its transaction was flagged, settled, or retried, it may not send.
          // The update also locks the row, so the stuck-transaction sweep cannot flag it mid-journal.
          const current = await tx.transaction.updateMany({ where: { id: transactionId, status: "PROCESSING", fulfilAttempts: options.attempt }, data: { updatedAt: deps.now() } });
          if (current.count !== 1) throw new HttpError(409, "TRANSACTION_CHANGED", "The transaction changed before its credit was sent; nothing was sent.");
        }
        const created = await tx.providerAction.create({ data: { userId, kind, amountMb, balanceBeforeMb, idempotencyKey, transactionId } });
        await tx.providerWriteLock.create({ data: { userId, actionId: created.id } });
        return created;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new HttpError(409, "PROVIDER_WRITE_IN_PROGRESS", "A provider write already needs review for this customer.");
      }
      throw error;
    }

    let balance: number;
    try {
      const envelope = await evomi.changeBalance(account.username, "residential", direction, amountMb);
      const reported = envelope.data.products.residential?.balance;
      if (typeof reported !== "number" || !Number.isFinite(reported) || reported < 0) throw new Error("Provider returned an invalid balance.");
      balance = reported;
    } catch (error) {
      if (providerRejectedBeforeProcessing(error)) {
        await releaseRejectedWrite(action.id, userId, actorId, error.code);
        throw error;
      }
      await db.providerAction.updateMany({ where: { id: action.id, status: "PENDING" }, data: { status: "UNKNOWN", nextCheckAt: new Date(deps.now().getTime() + ACTION_SETTLE_MS) } }).catch(() => undefined);
      logFailure(action.id, "PROVIDER_REVIEW_REQUIRED", error);
      throw new HttpError(409, "PROVIDER_REVIEW_REQUIRED", "Provider write outcome is uncertain. Review it before retrying.");
    }

    // The provider confirmed the credit. That is proof, so it wins over any earlier "not applied" verdict.
    const settledEarly = await db.$transaction(async (tx) => {
      const before = await tx.providerAction.findUnique({ where: { id: action.id } });
      await tx.providerAction.updateMany({ where: { id: action.id, status: { in: ["PENDING", "UNKNOWN", "NOT_APPLIED"] } }, data: { status: "APPLIED", balanceMb: Math.round(balance), nextCheckAt: null } });
      await tx.providerAccount.update({ where: { id: account.id }, data: { residentialMb: Math.round(balance), lastSyncAt: deps.now(), version: { increment: 1 } } });
      const audited = direction === "add" ? "RESIDENTIAL_TRAFFIC_ADDED" : "RESIDENTIAL_TRAFFIC_REMOVED";
      await tx.auditLog.create({ data: { userId: actorId, action: audited, metadata: { targetUserId: userId, amountGb, idempotencyKey, notes, transactionId } } });
      // Release only this write's lock; another write may hold the customer's lock by now.
      await tx.providerWriteLock.deleteMany({ where: { userId, actionId: action.id } });
      if (before?.status !== "NOT_APPLIED") return false;
      await tx.auditLog.create({ data: { userId: actorId, action: "PROVIDER_WRITE_LATE_SUCCESS", metadata: { targetUserId: userId, actionId: action.id, transactionId } } });
      if (transactionId) {
        await tx.transaction.updateMany({ where: { id: transactionId, status: { notIn: ["APPROVED"] } }, data: { status: "REVIEW_REQUIRED", failureCategory: "TRAFFIC_ALLOCATION" } });
      }
      return true;
    });
    if (settledEarly) {
      logNotice("provider", "A credit was marked not applied but the provider confirmed it; review the customer's transactions.", action.id);
      throw new HttpError(409, "PROVIDER_REVIEW_REQUIRED", "The provider confirmed this credit after it had been marked not applied. Review it.");
    }
    return { balance: balance / 1000, balanceBeforeMb, actionId: action.id, applied: true, replayed: false };
  }

  // Only for writes the provider refused before processing: the balance is unchanged, so the
  // journal entry and lock are removed and the same idempotency key may be retried.
  async function releaseRejectedWrite(actionId: string, userId: string, actorId: string, reason: string) {
    const released = await db.$transaction(async (tx) => {
      const removed = await tx.providerAction.deleteMany({ where: { id: actionId, status: "PENDING" } });
      if (removed.count !== 1) return false;
      await tx.providerWriteLock.deleteMany({ where: { userId, actionId } });
      await tx.auditLog.create({ data: { userId: actorId, action: "PROVIDER_WRITE_REJECTED", metadata: { targetUserId: userId, actionId, reason } } });
      return true;
    });
    // Someone already settled this write; its state is no longer ours to change.
    if (!released) throw new HttpError(409, "PROVIDER_REVIEW_REQUIRED", "This provider write was settled elsewhere. Review it.");
  }

  async function resolveProvision(userId: string, outcome: "LINK_CREATED" | "CONFIRM_NOT_CREATED", actorId: string, notes: string) {
    const attempt = await db.provisionAttempt.findUnique({ where: { userId }, include: { user: true } });
    if (!attempt || attempt.status === "APPLIED") throw new HttpError(409, "NO_PENDING_PROVISION", "No unresolved provisioning attempt exists.");
    if (outcome === "CONFIRM_NOT_CREATED") {
      const customers = (await evomi.listCustomers()).data;
      if (customers.some((customer) => customer.username === attempt.username)) {
        throw new HttpError(409, "PROVIDER_ACCOUNT_EXISTS", "The provider account exists; link it instead.");
      }
      await db.$transaction(async (tx) => {
        const deleted = await tx.provisionAttempt.deleteMany({ where: { userId, status: { in: ["PENDING", "UNKNOWN"] } } });
        if (deleted.count !== 1) throw new HttpError(409, "PROVISION_CHANGED", "Provisioning state changed. Refresh and retry.");
        await tx.auditLog.create({ data: { userId: actorId, action: "PROVISION_CONFIRMED_ABSENT", metadata: { targetUserId: userId, username: attempt.username, notes } } });
      });
      return { status: "NOT_CREATED" };
    }

    const customer = (await evomi.getCustomer(attempt.username)).data;
    if (customer.username !== attempt.username || customer.email.toLowerCase() !== attempt.user.email.toLowerCase()) {
      throw new HttpError(409, "PROVIDER_ACCOUNT_MISMATCH", "Provider account does not match this customer.");
    }
    const product = customer.products.residential;
    if (!product?.proxy_key || typeof product.balance !== "number" || !Number.isFinite(product.balance) || product.balance < 0) throw new HttpError(502, "PROVIDER_INVALID_ACCOUNT", "Provider account lacks valid residential credentials or balance.");
    const encryptedKey = encryptProxyKey(product.proxy_key, encryptionKey);
    const residentialMb = Math.round(product.balance);
    await db.$transaction(async (tx) => {
      const updated = await tx.provisionAttempt.updateMany({ where: { userId, status: { in: ["PENDING", "UNKNOWN"] } }, data: { status: "APPLIED" } });
      if (updated.count !== 1) throw new HttpError(409, "PROVISION_CHANGED", "Provisioning state changed. Refresh and retry.");
      await tx.providerAccount.create({ data: { userId, username: attempt.username, proxyKey: encryptedKey, residentialMb, lastSyncAt: deps.now() } });
      await tx.auditLog.create({ data: { userId: actorId, action: "PROVISION_LINKED", metadata: { targetUserId: userId, username: attempt.username, notes } } });
    });
    return { status: "APPLIED" };
  }

  async function resolveProviderAction(actionId: string, outcome: "APPLIED" | "NOT_APPLIED", actorId: string, notes: string, settle: SettleOptions = {}) {
    const action = await db.providerAction.findUnique({ where: { id: actionId } });
    if (!action || !["PENDING", "UNKNOWN"].includes(action.status)) throw new HttpError(409, "NO_PENDING_WRITE", "No unresolved provider write exists.");
    if (action.kind === "KEY_RESET") {
      if (outcome === "NOT_APPLIED") return closeKeyReset(action, actorId, notes);
      throw new HttpError(409, "USE_KEY_RESET_CHECK", "Key resets settle from the provider's current key; use the customer's key reset check.");
    }
    // A PENDING write may still be on its way to the provider; settling it now could contradict the real outcome.
    if (action.status === "PENDING" && deps.now().getTime() - action.updatedAt.getTime() < STALE_PENDING_MS) {
      throw new HttpError(409, "WRITE_IN_FLIGHT", "This provider write may still be in progress. Try again in a few minutes.");
    }
    const account = await findProviderAccount(action.userId);
    if (!account) throw new HttpError(409, "NOT_PROVISIONED", "Provider account is missing.");
    const customer = (await evomi.getCustomer(account.username)).data;
    if (customer.username !== account.username) throw new HttpError(502, "PROVIDER_ACCOUNT_MISMATCH", "Provider returned a different customer.");
    const balance = customer.products.residential?.balance;
    if (typeof balance !== "number" || !Number.isFinite(balance) || balance < 0) throw new HttpError(502, "PROVIDER_INVALID_BALANCE", "Provider returned an invalid balance.");
    await db.$transaction(async (tx) => {
      const lock = await tx.providerWriteLock.findUnique({ where: { userId: action.userId } });
      if (lock?.actionId !== action.id) throw new HttpError(409, "WRITE_LOCK_CHANGED", "Provider write lock changed. Refresh and retry.");
      const updated = await tx.providerAction.updateMany({ where: { id: action.id, status: { in: ["PENDING", "UNKNOWN"] } }, data: { status: outcome, balanceMb: Math.round(balance) } });
      if (updated.count !== 1) throw new HttpError(409, "WRITE_CHANGED", "Provider write state changed. Refresh and retry.");
      await tx.providerAccount.update({ where: { id: account.id }, data: { residentialMb: Math.round(balance), lastSyncAt: deps.now(), version: { increment: 1 } } });
      await tx.auditLog.create({ data: { userId: actorId, action: "PROVIDER_WRITE_RECONCILED", metadata: { targetUserId: action.userId, actionId, outcome, amountMb: action.amountMb, balanceBeforeMb: action.balanceBeforeMb, currentBalanceMb: Math.round(balance), notes, transactionId: action.transactionId } } });
      await tx.providerWriteLock.deleteMany({ where: { userId: action.userId, actionId: action.id } });
      // Settling the write settles the payment it fulfils: completed if the credit landed, safe to retry if not.
      // If the payment cannot follow, the whole settlement rolls back rather than leaving them disagreeing.
      if (action.transactionId) {
        const linked = await tx.transaction.findUnique({ where: { id: action.transactionId } });
        if (outcome === "APPLIED") {
          const updated = await tx.transaction.updateMany({
            where: { id: action.transactionId, status: { in: ["PROCESSING", "REVIEW_REQUIRED", "FAILED"] } },
            data: { status: "APPROVED", balanceBeforeMb: action.balanceBeforeMb, balanceAfterMb: Math.round(balance), approvedAt: deps.now(), approvedById: actorId, failureCategory: null },
          });
          if (updated.count !== 1) throw new HttpError(409, "TRANSACTION_STATE_CONFLICT", `The linked transaction is ${linked?.status ?? "missing"} and cannot be marked completed.`);
        } else if (linked) {
          const target = settle.notAppliedStatus ?? "FAILED";
          const movable = target === "FAILED" ? ["PROCESSING", "REVIEW_REQUIRED"] : ["PROCESSING", "REVIEW_REQUIRED", "FAILED"];
          if (movable.includes(linked.status)) {
            const updated = await tx.transaction.updateMany({
              where: { id: action.transactionId, status: linked.status },
              data: { status: target, balanceBeforeMb: action.balanceBeforeMb, failureCategory: "TRAFFIC_ALLOCATION", ...(target === "FAILED" ? {} : { adminNotes: notes }) },
            });
            if (updated.count !== 1) throw new HttpError(409, "TRANSACTION_STATE_CONFLICT", "The linked transaction changed. Refresh and retry.");
          } else if (!["FAILED", "REJECTED", "CANCELLED"].includes(linked.status)) {
            throw new HttpError(409, "TRANSACTION_STATE_CONFLICT", `The linked transaction is ${linked.status} and cannot be marked failed.`);
          }
        }
      }
    });
    return { status: outcome, balance: balance / 1000 };
  }

  // ---- Proxy key reset ---------------------------------------------------------------------
  //
  // A key reset is journaled like a credit, but it needs no operator: the provider's current
  // key is the whole truth. Settling reads it, stores it, and compares it with a fingerprint
  // of the key from before the reset to say whether the reset landed.

  type KeyResetResult =
    | { status: "SUCCESS"; actionId: string; resetAt: Date; username: string; password: string }
    | { status: "UNCERTAIN"; actionId: string; retryAfter: Date };

  const uncertain = (actionId: string, retryAfter: Date | null): KeyResetResult => ({ status: "UNCERTAIN", actionId, retryAfter: retryAfter ?? new Date(deps.now().getTime() + KEY_RESET_SETTLE_MS) });

  /**
   * Shows the key a settled reset produced, and audits it. Only shortly after the reset, and only
   * for the newest one: an old action id must never become a way to read the live key later.
   */
  async function revealAfterReset(action: { id: string; userId: string; createdAt: Date; updatedAt: Date }, actorId: string): Promise<KeyResetResult> {
    const newer = await db.providerAction.count({ where: { userId: action.userId, kind: "KEY_RESET", createdAt: { gt: action.createdAt } } });
    if (newer > 0 || deps.now().getTime() - action.updatedAt.getTime() > KEY_REVEAL_WINDOW_MS) {
      throw new HttpError(409, "KEY_RESET_ALREADY_SETTLED", "This reset is finished. Start a new reset to see a new key.");
    }
    const account = await findProviderAccount(action.userId);
    if (!account) throw new HttpError(409, "NOT_PROVISIONED", "Proxy account is not provisioned.");
    await db.auditLog.create({ data: { userId: actorId, action: "PROXY_KEY_REVEALED", metadata: { targetUserId: action.userId, actionId: action.id } } });
    return { status: "SUCCESS", actionId: action.id, resetAt: action.updatedAt, username: account.username, password: decryptProxyKey(account.proxyKey, encryptionKey) };
  }

  /** Replays an earlier request with the same ID instead of resetting twice. */
  async function replayKeyReset(existing: { id: string; userId: string; kind: string; status: string; nextCheckAt: Date | null; createdAt: Date; updatedAt: Date }, userId: string, actorId: string) {
    if (existing.userId !== userId || existing.kind !== "KEY_RESET") throw new HttpError(409, "IDEMPOTENCY_CONFLICT", "This request key was used for another operation.");
    if (existing.status === "APPLIED") return revealAfterReset(existing, actorId);
    if (existing.status === "NOT_APPLIED") throw new HttpError(409, "KEY_RESET_NOT_APPLIED", "That reset did not change the key. Start a new reset.");
    return uncertain(existing.id, existing.nextCheckAt);
  }

  /** `requestId` makes the request idempotent: a repeated click returns the first result instead of resetting twice. */
  async function resetProxyKey(userId: string, requestId: unknown, actorId: string): Promise<KeyResetResult> {
    if (typeof requestId !== "string" || !/^[A-Za-z0-9-]{8,128}$/u.test(requestId)) throw new HttpError(400, "INVALID_REQUEST_ID", "A request ID of 8 to 128 letters, digits, or dashes is required.");
    const idempotencyKey = `key-reset:${requestId}`;
    const existing = await db.providerAction.findUnique({ where: { idempotencyKey } });
    if (existing) return replayKeyReset(existing, userId, actorId);
    assertWritesEnabled();
    const account = await findProviderAccount(userId);
    if (!account) throw new HttpError(409, "NOT_PROVISIONED", "Provision the customer before resetting the proxy key.");
    const fingerprintBefore = proxyKeyFingerprint(decryptProxyKey(account.proxyKey, encryptionKey), encryptionKey);

    let action: { id: string };
    try {
      action = await db.$transaction(async (tx) => {
        const created = await tx.providerAction.create({ data: {
          userId, kind: "KEY_RESET", amountMb: 0, balanceBeforeMb: account.residentialMb, idempotencyKey,
          evidence: { fingerprintBefore },
        } });
        await tx.providerWriteLock.create({ data: { userId, actionId: created.id } });
        return created;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        // The same request arriving twice at once: answer the second like a replay.
        const same = await db.providerAction.findUnique({ where: { idempotencyKey } });
        if (same) return replayKeyReset(same, userId, actorId);
        throw new HttpError(409, "PROVIDER_WRITE_IN_PROGRESS", "Another provider write for this customer is still being settled. Try again shortly.");
      }
      throw error;
    }

    let newKey: string;
    try {
      const customer = (await evomi.resetResidentialKey(account.username)).data;
      const key = customer.products.residential?.proxy_key;
      if (customer.username !== account.username || !key) throw new Error("Provider returned an unexpected account after the reset.");
      newKey = key;
    } catch (error) {
      if (providerRejectedBeforeProcessing(error)) {
        await releaseRejectedWrite(action.id, userId, actorId, error.code);
        throw error;
      }
      const retryAfter = new Date(deps.now().getTime() + KEY_RESET_SETTLE_MS);
      await db.providerAction.updateMany({ where: { id: action.id, status: "PENDING" }, data: { status: "UNKNOWN", nextCheckAt: retryAfter } }).catch(() => undefined);
      logFailure(action.id, "KEY_RESET_UNCERTAIN", error);
      return uncertain(action.id, retryAfter);
    }

    const resetAt = deps.now();
    await db.$transaction(async (tx) => {
      // The provider's answer proves the reset, even over an earlier "not applied" verdict.
      await tx.providerAction.updateMany({ where: { id: action.id, status: { in: ["PENDING", "UNKNOWN", "NOT_APPLIED"] } }, data: { status: "APPLIED", nextCheckAt: null } });
      await tx.providerAccount.update({ where: { id: account.id }, data: { proxyKey: encryptProxyKey(newKey, encryptionKey), version: { increment: 1 } } });
      await tx.providerWriteLock.deleteMany({ where: { userId, actionId: action.id } });
      await tx.auditLog.create({ data: { userId: actorId, action: "PROXY_KEY_RESET", metadata: { targetUserId: userId, actionId: action.id } } });
    });
    return { status: "SUCCESS", actionId: action.id, resetAt, username: account.username, password: newKey };
  }

  /**
   * Settles an uncertain key reset from the provider's current key. Safe to run any time after
   * the write could still be in flight: whichever key the provider has is stored.
   */
  async function settleKeyReset(actionId: string, actorId: string | null): Promise<"APPLIED" | "NOT_APPLIED"> {
    const action = await db.providerAction.findUnique({ where: { id: actionId } });
    if (!action || action.kind !== "KEY_RESET") throw new HttpError(404, "NOT_FOUND", "Key reset not found.");
    if (action.status === "APPLIED" || action.status === "NOT_APPLIED") return action.status;
    const account = await findProviderAccount(action.userId);
    if (!account) throw new HttpError(409, "NOT_PROVISIONED", "Proxy account is missing.");
    const customer = (await evomi.getCustomer(account.username)).data;
    const key = customer.products.residential?.proxy_key;
    if (customer.username !== account.username || !key) throw new HttpError(502, "PROVIDER_INVALID_ACCOUNT", "Provider returned no readable key.");
    const before = (action.evidence as { fingerprintBefore?: unknown } | null)?.fingerprintBefore;
    const outcome = typeof before === "string" && before !== proxyKeyFingerprint(key, encryptionKey) ? "APPLIED" : "NOT_APPLIED";
    await db.$transaction(async (tx) => {
      const updated = await tx.providerAction.updateMany({ where: { id: action.id, status: { in: ["PENDING", "UNKNOWN"] } }, data: { status: outcome, nextCheckAt: null } });
      if (updated.count !== 1) return;
      await tx.providerAccount.update({ where: { id: account.id }, data: { proxyKey: encryptProxyKey(key, encryptionKey), version: { increment: 1 } } });
      await tx.providerWriteLock.deleteMany({ where: { userId: action.userId, actionId: action.id } });
      await tx.auditLog.create({ data: { userId: actorId, action: "PROXY_KEY_RESET_SETTLED", metadata: { targetUserId: action.userId, actionId: action.id, outcome } } });
    });
    const settled = await db.providerAction.findUniqueOrThrow({ where: { id: action.id } });
    return settled.status === "APPLIED" ? "APPLIED" : "NOT_APPLIED";
  }

  /**
   * The operator's "check again". It waits only while the reset could still be in flight, never
   * for the worker's back-off, so an operator can always settle a reset the worker keeps failing.
   */
  async function reconcileKeyReset(userId: string, actionId: string, actorId: string): Promise<KeyResetResult> {
    const action = await db.providerAction.findUnique({ where: { id: actionId } });
    if (!action || action.userId !== userId || action.kind !== "KEY_RESET") throw new HttpError(404, "NOT_FOUND", "Key reset not found.");
    if (action.status === "APPLIED") return revealAfterReset(action, actorId);
    // A reset that timed out may still land; settling before then could store a key that is about to change.
    const settleAt = new Date(action.createdAt.getTime() + KEY_RESET_SETTLE_MS);
    if ((action.status === "PENDING" || action.status === "UNKNOWN") && settleAt > deps.now()) return uncertain(action.id, settleAt);
    const outcome = await settleKeyReset(action.id, actorId);
    if (outcome === "NOT_APPLIED") throw new HttpError(409, "KEY_RESET_NOT_APPLIED", "The provider kept the old key, so the reset did not happen. Start a new reset.");
    return revealAfterReset(await db.providerAction.findUniqueOrThrow({ where: { id: action.id } }), actorId);
  }

  /**
   * An operator's way out when the provider cannot be read: closes the reset as not applied and
   * frees the customer. The stored key is unchanged; the next balance refresh picks up any new key.
   */
  async function closeKeyReset(action: { id: string; userId: string }, actorId: string, notes: string) {
    await db.$transaction(async (tx) => {
      const updated = await tx.providerAction.updateMany({ where: { id: action.id, status: { in: ["PENDING", "UNKNOWN"] } }, data: { status: "NOT_APPLIED", nextCheckAt: null } });
      if (updated.count !== 1) throw new HttpError(409, "WRITE_CHANGED", "Provider write state changed. Refresh and retry.");
      await tx.providerWriteLock.deleteMany({ where: { userId: action.userId, actionId: action.id } });
      await tx.auditLog.create({ data: { userId: actorId, action: "PROXY_KEY_RESET_CLOSED", metadata: { targetUserId: action.userId, actionId: action.id, notes } } });
    });
    return { status: "NOT_APPLIED" as const };
  }

  return {
    findProviderAccount, provisionAccount, refreshResidentialBalance, proxyCredentials, addResidentialTraffic, removeResidentialTraffic, resolveProvision, resolveProviderAction,
    resetProxyKey, settleKeyReset, reconcileKeyReset,
  };
}

export type ProviderService = ReturnType<typeof createProviderService>;
