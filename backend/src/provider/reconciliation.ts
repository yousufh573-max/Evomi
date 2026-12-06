import type { Prisma } from "@prisma/client";
import type { AppDeps } from "../deps.ts";
import { mbToGb } from "../http/mappers.ts";
import { logFailure, logNotice } from "../logger.ts";
import { encryptProxyKey } from "../secrets.ts";
import { automaticRetries, willRetry } from "../billing/retry-policy.ts";
import { createProviderService } from "./service.ts";
import { alertCard, alertTime, alertUser, createNotifier } from "../platform/notifications.ts";
import { CHECK_LEASE_MS, KEY_RESET_MAX_CHECKS, nextCheckDelayMs, STALE_PENDING_MS } from "./reconciliation-policy.ts";

// Settles provider writes whose outcome is unknown, using read-only provider calls.
//
// Sub-user creates are settled automatically: we choose the username, so the provider's
// list says exactly whether the account exists. Key resets are settled automatically too:
// the provider's current key is stored either way. Balance writes are never settled
// automatically: Evomi has no addition history, and usage moves the balance, so the
// worker records evidence and leaves the decision to an operator.

type ReconcilerDeps = Pick<AppDeps, "db" | "evomi" | "config" | "now">;

export type ReconcileOutcome = "linked" | "confirmed-absent" | "needs-review" | "retry-later" | "skipped";

const SYSTEM_ACTOR = null;

const WRITE_NAMES: Record<string, string> = { BALANCE_ADD: "Add traffic", BALANCE_REMOVE: "Remove traffic", KEY_RESET: "Proxy key reset" };

export function createReconciler(deps: ReconcilerDeps) {
  const { db, evomi, config } = deps;
  const { notify } = createNotifier(deps);
  const offset = (ms: number) => new Date(deps.now().getTime() + ms);

  /** Uncertain rows whose check time has come, and PENDING rows left behind by a crash. */
  function due() {
    const now = deps.now();
    return {
      OR: [
        { status: "UNKNOWN" as const, nextCheckAt: { lte: now } },
        { status: "PENDING" as const, updatedAt: { lte: new Date(now.getTime() - STALE_PENDING_MS) } },
      ],
    };
  }

  // One run owns a row for the lease; a stale PENDING row becomes UNKNOWN as it is claimed.
  const claimData = () => ({ status: "UNKNOWN" as const, nextCheckAt: offset(CHECK_LEASE_MS), checkAttempts: { increment: 1 } });

  async function reconcileProvision(attempt: { userId: string; username: string; checkAttempts: number; user: { email: string } }): Promise<ReconcileOutcome> {
    const claimed = await db.provisionAttempt.updateMany({ where: { userId: attempt.userId, ...due() }, data: claimData() });
    if (claimed.count !== 1) return "skipped";
    const checkedAt = deps.now().toISOString();

    let customers;
    try {
      customers = (await evomi.listCustomers()).data;
    } catch (error) {
      await db.provisionAttempt.updateMany({ where: { userId: attempt.userId, status: "UNKNOWN" }, data: { nextCheckAt: offset(nextCheckDelayMs(attempt.checkAttempts + 1)) } });
      logFailure(attempt.userId, "PROVISION_CHECK_FAILED", error);
      return "retry-later";
    }

    const matches = customers.filter((customer) => customer.username === attempt.username);
    if (matches.length === 0) {
      // Nothing was created, so the admin can provision again.
      const removed = await db.$transaction(async (tx) => {
        const result = await tx.provisionAttempt.deleteMany({ where: { userId: attempt.userId, status: "UNKNOWN" } });
        if (result.count === 1) {
          await tx.auditLog.create({ data: { userId: SYSTEM_ACTOR, action: "PROVISION_AUTO_CONFIRMED_ABSENT", metadata: { targetUserId: attempt.userId, username: attempt.username, checkedAt } } });
        }
        return result.count;
      });
      if (removed !== 1) return "skipped";
      logNotice("reconciliation", "Provisioning did not reach the provider; the customer can be provisioned again.", attempt.userId);
      return "confirmed-absent";
    }

    const customer = matches[0];
    const product = customer.products.residential;
    const emailMatches = customer.email.toLowerCase() === attempt.user.email.toLowerCase();
    const validAccount = Boolean(product?.proxy_key) && typeof product?.balance === "number" && Number.isFinite(product.balance) && product.balance >= 0;
    const evidence = { checkedAt, found: true, emailMatches, validAccount };

    if (!emailMatches || !validAccount) {
      // nextCheckAt null takes the row out of the automatic queue until an operator resolves it.
      await db.provisionAttempt.updateMany({ where: { userId: attempt.userId, status: "UNKNOWN" }, data: { nextCheckAt: null, evidence } });
      logNotice("reconciliation", "A provider account exists for this customer but does not match; operator review needed.", attempt.userId);
      // Credits for this customer wait until the setup is settled, so the alert names them.
      await notify("PROVIDER_REVIEW", async () => {
        const waiting = await db.transaction.findMany({
          where: {
            userId: attempt.userId,
            OR: [{ method: "CDK", status: "PENDING", cdkCode: { status: "CLAIMED" } }, { status: { in: ["FAILED", "REVIEW_REQUIRED"] }, failureCategory: "ACCOUNT_PROVISIONING" }],
          },
          select: { id: true }, orderBy: { createdAt: "asc" }, take: 5,
        });
        return alertCard("⚠️ Account setup needs review", [
          ["User", alertUser(attempt.user)], ["Provider username", attempt.username],
          ["Reason", emailMatches ? "The provider account has no usable credentials" : "The provider account has a different email"],
          ["Credits waiting", waiting.length ? waiting.map((row) => row.id).join(", ") : null], ["Checked", alertTime(deps.now())],
        ]);
      });
      return "needs-review";
    }

    try {
      await db.$transaction(async (tx) => {
        const updated = await tx.provisionAttempt.updateMany({ where: { userId: attempt.userId, status: "UNKNOWN" }, data: { status: "APPLIED", nextCheckAt: null, evidence } });
        if (updated.count !== 1) throw new Error("Provisioning state changed during the check.");
        await tx.providerAccount.create({ data: {
          userId: attempt.userId, username: attempt.username,
          proxyKey: encryptProxyKey(product!.proxy_key!, config.proxyKeyEncryptionKey),
          residentialMb: Math.round(product!.balance!), lastSyncAt: deps.now(),
        } });
        await tx.auditLog.create({ data: { userId: SYSTEM_ACTOR, action: "PROVISION_AUTO_LINKED", metadata: { targetUserId: attempt.userId, username: attempt.username, checkedAt } } });
      });
    } catch {
      // An operator resolved it first, or the account was linked another way.
      return "skipped";
    }
    logNotice("reconciliation", "Provisioning had reached the provider; the account is now linked.", attempt.userId);
    return "linked";
  }

  async function reconcileAction(action: { id: string; userId: string; kind: string; amountMb: number; balanceBeforeMb: number; checkAttempts: number; evidence?: unknown }): Promise<ReconcileOutcome> {
    const claimed = await db.providerAction.updateMany({ where: { id: action.id, ...due() }, data: claimData() });
    if (claimed.count !== 1) return "skipped";
    const checkedAt = deps.now().toISOString();
    const markForReview = async (findings: Prisma.InputJsonObject) => {
      // Added to what the write recorded (a key reset's fingerprint of the old key), never replacing it.
      const recorded = action.evidence && typeof action.evidence === "object" && !Array.isArray(action.evidence) ? action.evidence as Prisma.InputJsonObject : {};
      const evidence = { ...recorded, ...findings };
      await db.providerAction.updateMany({ where: { id: action.id, status: "UNKNOWN" }, data: { nextCheckAt: null, evidence } });
      logNotice("reconciliation", "A provider write needs operator review.", action.id);
      await notify("PROVIDER_REVIEW", async () => {
        const user = await db.user.findUnique({ where: { id: action.userId }, select: { email: true, fullName: true } });
        const change = action.kind === "KEY_RESET" ? null : `${action.kind === "BALANCE_REMOVE" ? "-" : "+"}${mbToGb(action.amountMb)} GB`;
        return alertCard("⚠️ Provider write needs review", [
          ["Action", WRITE_NAMES[action.kind] ?? action.kind], ["User", user ? alertUser(user) : action.userId], ["Change", change],
          ["Write ID", action.id], ["Checked", alertTime(deps.now())],
        ]);
      });
      return "needs-review" as const;
    };

    if (action.kind === "KEY_RESET") {
      try {
        await createProviderService(deps).settleKeyReset(action.id, SYSTEM_ACTOR);
        return "linked";
      } catch (error) {
        logFailure(action.id, "KEY_RESET_CHECK_FAILED", error);
        if (action.checkAttempts + 1 >= KEY_RESET_MAX_CHECKS) {
          // Out of the automatic queue; the operator can check again or close it from the console.
          return markForReview({ checkedAt, reason: "The provider's key could not be read after several attempts." });
        }
        await db.providerAction.updateMany({ where: { id: action.id, status: "UNKNOWN" }, data: { nextCheckAt: offset(nextCheckDelayMs(action.checkAttempts + 1)) } });
        return "retry-later";
      }
    }
    if (action.kind !== "BALANCE_ADD" && action.kind !== "BALANCE_REMOVE") {
      return markForReview({ checkedAt, reason: "No automatic check exists for this kind of write." });
    }
    const account = await db.providerAccount.findUnique({ where: { userId: action.userId } });
    if (!account) return markForReview({ checkedAt, reason: "The customer has no linked provider account." });

    let current: number | undefined;
    try {
      current = (await evomi.getCustomer(account.username)).data.products.residential?.balance;
    } catch (error) {
      await db.providerAction.updateMany({ where: { id: action.id, status: "UNKNOWN" }, data: { nextCheckAt: offset(nextCheckDelayMs(action.checkAttempts + 1)) } });
      logFailure(action.id, "PROVIDER_ACTION_CHECK_FAILED", error);
      return "retry-later";
    }
    if (typeof current !== "number" || !Number.isFinite(current)) return markForReview({ checkedAt, reason: "The provider returned no readable balance." });

    const currentMb = Math.round(current);
    const sign = action.kind === "BALANCE_REMOVE" ? -1 : 1;
    const expectedIfAppliedMb = action.balanceBeforeMb + sign * action.amountMb;
    return markForReview({
      checkedAt,
      balanceBeforeMb: action.balanceBeforeMb,
      amountMb: action.amountMb,
      expectedIfAppliedMb,
      currentMb,
      matchesApplied: currentMb === expectedIfAppliedMb,
      matchesNotApplied: currentMb === action.balanceBeforeMb,
      note: "Usage since the write lowers the balance, so neither figure may match exactly. Check the provider dashboard before deciding.",
    });
  }

  /** A transaction left in PROCESSING by a crash goes to review; nothing settles it automatically. */
  async function flagStuckTransactions(limit: number) {
    const cutoff = new Date(deps.now().getTime() - STALE_PENDING_MS);
    const stuck = await db.transaction.findMany({ where: { status: "PROCESSING", updatedAt: { lte: cutoff } }, take: limit });
    // Without a provider account no credit can have been sent, whichever step stalled: such a transaction stays
    // retryable, as when a setup fails in the request. Otherwise the credit may have landed and a person decides.
    const accounts = stuck.length ? await db.providerAccount.findMany({ where: { userId: { in: stuck.map((row) => row.userId) } }, select: { userId: true } }) : [];
    const withAccount = new Set(accounts.map((row) => row.userId));
    for (const transaction of stuck) {
      const settingUp = !withAccount.has(transaction.userId);
      const outcome = settingUp ? { status: "FAILED" as const, failureCategory: "ACCOUNT_PROVISIONING" } : { status: "REVIEW_REQUIRED" as const, failureCategory: "TRAFFIC_ALLOCATION" };
      const flagged = await db.transaction.updateMany({ where: { id: transaction.id, status: "PROCESSING", updatedAt: { lte: cutoff } }, data: outcome });
      if (flagged.count !== 1) continue;
      logNotice("reconciliation", "A transaction was left in processing.", transaction.id);
      // A retry its automatic worker will make needs nobody; anything else is an operator's.
      if (willRetry({ ...outcome, fulfilAttempts: transaction.fulfilAttempts }, automaticRetries(transaction.method))) continue;
      await notify("TRANSACTION_REVIEW", alertCard("⚠️ Transaction needs review", [
        ["Reason", settingUp ? "Left in processing before the proxy account existed, so no traffic was sent. Retry it once the account is set up." : "Left in processing; the credit may or may not have landed"],
        ["Change", `+${transaction.amountGb} GB`], ["Transaction ID", transaction.id], ["Flagged", alertTime(deps.now())],
      ]));
    }
    return stuck.length;
  }

  /** Checks up to `limit` due rows of each kind, one at a time. */
  async function runOnce(limit = 10) {
    await flagStuckTransactions(limit);
    const outcomes: ReconcileOutcome[] = [];
    const attempts = await db.provisionAttempt.findMany({ where: due(), include: { user: true }, orderBy: { updatedAt: "asc" }, take: limit });
    for (const attempt of attempts) outcomes.push(await reconcileProvision(attempt));
    const actions = await db.providerAction.findMany({ where: due(), orderBy: { updatedAt: "asc" }, take: limit });
    for (const action of actions) outcomes.push(await reconcileAction(action));
    return outcomes;
  }

  return { runOnce, reconcileProvision, reconcileAction, flagStuckTransactions };
}

/** Runs the reconciler every minute in the background. The returned function stops it. */
export function startReconciliation(deps: ReconcilerDeps, intervalMs = 60_000) {
  const reconciler = createReconciler(deps);
  let running: Promise<unknown> | null = null;
  const run = () => {
    if (running) return;
    running = reconciler.runOnce()
      .catch((error: unknown) => logFailure("reconciliation", "RECONCILIATION_FAILED", error))
      .finally(() => { running = null; });
  };
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await running;
  };
}
