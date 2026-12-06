import type { AppDeps } from "../deps.ts";
import { HttpError } from "../http/errors.ts";
import { logFailure } from "../logger.ts";
import { assertUnderLimit, clearAttempts, countAttempt, type RateLimit } from "../platform/rate-limit.ts";
import { cdkKeys, cdkLookup, decryptCdkCode, isValidCdkCode, normalizeCdkCode, parseCdkCode } from "./cdk-codes.ts";
import type { Fulfilment } from "./fulfilment.ts";
import { AUTOMATIC_RETRIES, retryableWhere, willRetry } from "./retry-policy.ts";

// Recharge-code redemption. Redeeming a code claims it and creates a CDK transaction in one database transaction;
// the credit then goes through the shared fulfilment path, so a code is credited at most once. Nothing reaches the
// provider before the claim: fulfilment then sets up the customer's proxy account if they have none, so only the
// customer who claimed a code can cause an account to be created. A claimed code is never returned to use: it ends
// completed, or cancelled after review.

const HOUR_MS = 60 * 60 * 1000;
/** A redemption left queued this long was interrupted before its credit started. */
export const QUEUED_REDEMPTION_MS = 2 * 60 * 1000;
const RETRYABLE_CATEGORIES = AUTOMATIC_RETRIES.CDK;

const MESSAGES = {
  queued: "Your recharge is queued. Traffic will be added shortly.",
  processing: "Your traffic is being added to your proxy account.",
  review: "Your recharge needs administrator review. Please do not submit the code again.",
  cancelled: "This recharge was cancelled after review. No traffic was added, and the code cannot be used again.",
};

export type CdkRedemptionView =
  | { creditedGB: number; transactionId: string; provisionedProxyAccount: boolean }
  | { transactionId: string; status: "processing"; stage: "queued" | "processing"; message: string }
  | { transactionId: string; status: "review_required"; stage: "review"; failureCategory: string; message: string }
  | { transactionId: string; status: "cancelled"; stage: "cancelled"; message: string };

/** An account setup only an operator can settle: its outcome is unknown and reconciliation has handed it over. */
const setupHeld = (setup: { status: string; nextCheckAt: Date | null } | null) => Boolean(setup && setup.status === "UNKNOWN" && setup.nextCheckAt === null);

type RedemptionRow = { id: string; status: string; amountGb: number; failureCategory: string | null; fulfilAttempts: number };

/** A failed redemption the recovery worker will still retry by itself: retries left, and no earlier write unsettled. */
const retriesItself = (transaction: RedemptionRow, waitingOnWrite: boolean) => !waitingOnWrite
  && willRetry(transaction, RETRYABLE_CATEGORIES);

/**
 * `provisionedProxyAccount`: this redemption set up the customer's proxy account. `waitingOnWrite`: an earlier
 * provider write for it is unsettled, so no retry can start until an operator or reconciliation settles that.
 */
export function redemptionView(transaction: RedemptionRow, { provisionedProxyAccount = false, waitingOnWrite = false } = {}): CdkRedemptionView {
  if (retriesItself(transaction, waitingOnWrite)) return { transactionId: transaction.id, status: "processing", stage: "queued", message: MESSAGES.queued };
  if (transaction.status === "PENDING" && waitingOnWrite) {
    return { transactionId: transaction.id, status: "review_required", stage: "review", failureCategory: "ACCOUNT_PROVISIONING", message: MESSAGES.review };
  }
  switch (transaction.status) {
    case "APPROVED": return { creditedGB: transaction.amountGb, transactionId: transaction.id, provisionedProxyAccount };
    case "CANCELLED": case "REJECTED": return { transactionId: transaction.id, status: "cancelled", stage: "cancelled", message: MESSAGES.cancelled };
    case "REVIEW_REQUIRED": case "FAILED":
      return { transactionId: transaction.id, status: "review_required", stage: "review", failureCategory: transaction.failureCategory ?? "RECOVERY", message: MESSAGES.review };
    case "PROCESSING": return { transactionId: transaction.id, status: "processing", stage: "processing", message: MESSAGES.processing };
    default: return { transactionId: transaction.id, status: "processing", stage: "queued", message: MESSAGES.queued };
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms).unref());

export function createCdkRedemption(deps: AppDeps, fulfilment: Fulfilment, keys: () => ReturnType<typeof cdkKeys>) {
  const { db, config } = deps;

  async function redemptionStatus(userId: string, transactionId: string) {
    // One read: the transaction, any unsettled write for it, and the customer's account and account setup.
    const transaction = await db.transaction.findFirst({
      where: { id: transactionId, userId, method: "CDK" },
      include: {
        providerActions: { where: { status: { in: ["PENDING", "UNKNOWN"] } }, select: { id: true }, take: 1 },
        user: { select: { provider: { select: { createdAt: true } }, provisionAttempt: { select: { status: true, nextCheckAt: true } } } },
      },
    });
    if (!transaction) throw new HttpError(404, "NOT_FOUND", "Recharge transaction not found.");
    const { provider: account, provisionAttempt: setup } = transaction.user;
    // "Proxies ready" means the customer's login was set up after they claimed this code, by whichever path (this
    // credit, a later retry, reconciliation linking it, an operator): it did not exist then and does now.
    const provisionedProxyAccount = transaction.status === "APPROVED" && Boolean(account && account.createdAt > transaction.createdAt);
    // A FAILED redemption is held when only reconciliation or an operator can move it: an unsettled write for it, or
    // the customer's account setup waiting for an operator.
    // A queued one waits for the same setup, since the worker leaves it until the setup is settled.
    const waitingOnWrite = (transaction.status === "FAILED" && (transaction.providerActions.length > 0
      || (transaction.failureCategory === "ACCOUNT_PROVISIONING" && setupHeld(setup))))
      || (transaction.status === "PENDING" && setupHeld(setup));
    return redemptionView(transaction, { provisionedProxyAccount, waitingOnWrite });
  }

  function startCredit(transactionId: string, userId: string, from: Array<"PENDING" | "FAILED"> = ["PENDING"]) {
    // A claimed code entitles its customer to a proxy account, so the credit sets one up when it is missing.
    return fulfilment.fulfil(transactionId, { from, provisionIfNeeded: true, actorId: userId, approvedBy: "CDK", notes: "Recharge code redemption", retries: RETRYABLE_CATEGORIES })
      .catch((error: unknown) => {
        // Fulfilment has already recorded the outcome on the transaction.
        if (!(error instanceof HttpError)) logFailure(transactionId, "CDK_FULFILMENT_FAILED", error);
      });
  }

  /**
   * Waits up to `waitMs` for the credit so most customers see the result at once; a slower
   * credit carries on in the background and the customer's page polls for it.
   */
  async function redeem(userId: string, rawCode: unknown, options: { waitMs?: number } = {}) {
    const limit: RateLimit = { key: `cdk-redeem:${userId}`, max: 5, windowMs: HOUR_MS, code: "CDK_RATE_LIMITED", message: "Too many unsuccessful codes. Try again in an hour." };
    await assertUnderLimit(deps, limit);
    const refuse = async () => {
      await countAttempt(deps, limit.key, limit.windowMs);
      return new HttpError(400, "CDK_UNAVAILABLE", "This code is unavailable.");
    };
    const normalized = normalizeCdkCode(rawCode);
    if (!isValidCdkCode(normalized)) throw await refuse();
    const code = await db.cdkCode.findUnique({ where: { codeLookup: cdkLookup(normalized, keys()) }, include: { batch: true } });
    // Submitting your own code again shows its progress, whatever else is going on.
    if (code?.status === "CLAIMED" && code.redeemerId === userId && code.transactionId) return redemptionStatus(userId, code.transactionId);
    // Checked before anything is said about the code: a code is never consumed when nothing could be
    // credited, and these answers are the same whether or not the code exists.
    if (!config.evomi.writesEnabled || !config.evomi.balanceUnitConfirmed) {
      throw new HttpError(503, "RECHARGE_UNAVAILABLE", "Code redemption is temporarily unavailable. Your code has not been used; try again later.");
    }
    if (await db.providerWriteLock.findUnique({ where: { userId } })) {
      throw new HttpError(503, "RECHARGE_BUSY", "An earlier recharge is still being processed. Your code has not been used; try again in a few minutes.");
    }
    // An account setup still settling, or waiting for an operator, would hold the credit back; keep the code unused.
    const setup = await db.provisionAttempt.findUnique({ where: { userId } });
    if (setupHeld(setup)) {
      throw new HttpError(409, "ACCOUNT_SETUP_REVIEW", "Your proxy account needs a check by our team before codes can be added. Your code has not been used; contact support.");
    }
    if (setup && setup.status !== "APPLIED") {
      throw new HttpError(503, "ACCOUNT_SETUP_PENDING", "Your proxy account is still being set up. Your code has not been used; try again in a few minutes.");
    }
    if (!code) throw await refuse();
    const now = deps.now();
    if (code.status !== "ACTIVE" || (code.expiresAt && code.expiresAt <= now)) throw await refuse();

    let stored = "";
    try { stored = normalizeCdkCode(decryptCdkCode(code.codeEncrypted, keys())); } catch { /* compared below */ }
    // The amount in a code's prefix always equals its batch; the credit itself uses the batch amount.
    const typedGb = parseCdkCode(normalized)?.amountGb ?? null;
    if (stored !== normalized || (typedGb !== null && typedGb !== code.batch.amountGb)) {
      logFailure(code.id, "CDK_INTEGRITY_MISMATCH", new Error("Stored code does not match its lookup or batch amount."));
      throw new HttpError(409, "CDK_UNREADABLE", "This code cannot be redeemed right now. Contact support; it has not been used.");
    }

    let transactionId: string | null = null;
    try {
      transactionId = await db.$transaction(async (tx) => {
        const claimed = await tx.cdkCode.updateMany({
          where: { id: code.id, status: "ACTIVE", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          data: { status: "CLAIMED", redeemerId: userId, redeemedAt: now },
        });
        if (claimed.count !== 1) return null;
        const transaction = await tx.transaction.create({ data: { userId, amountGb: code.batch.amountGb, method: "CDK", status: "PENDING", proofReference: `cdk:${code.id}` } });
        await tx.cdkCode.update({ where: { id: code.id }, data: { transactionId: transaction.id } });
        await tx.auditLog.create({ data: { userId, action: "CDK_REDEEMED", metadata: { codeId: code.id, batchId: code.batchId, amountGb: code.batch.amountGb, transactionId: transaction.id } } });
        return transaction.id;
      });
    } catch (error) {
      logFailure(code.id, "CDK_CLAIM_FAILED", error);
      throw error;
    }
    if (!transactionId) {
      // Someone claimed it first: this customer, in a parallel request, or someone else.
      const current = await db.cdkCode.findUnique({ where: { id: code.id } });
      if (current?.redeemerId === userId && current.transactionId) return redemptionStatus(userId, current.transactionId);
      throw await refuse();
    }
    await clearAttempts(deps, limit.key);
    await Promise.race([startCredit(transactionId, userId), sleep(options.waitMs ?? 8_000)]);
    return redemptionStatus(userId, transactionId);
  }

  /**
   * Starts the credit for redemptions a crash left queued, and retries ones that failed before
   * reaching the provider for a reason that may clear by itself (a busy provider, a write or an
   * account setup still being settled). Fulfilment refuses while an earlier write for the payment
   * is unresolved. Only transactions of a claimed code are touched, since the credit may set up
   * the customer's proxy account.
   */
  async function resumeQueuedRedemptions(limit = 10) {
    const now = deps.now().getTime();
    // A credit while the customer's account setup is still settling would only use up an attempt, so those wait.
    const setupOpen = { user: { provisionAttempt: { status: { not: "APPLIED" as const } } } };
    const queued = await db.transaction.findMany({
      where: { method: "CDK", status: "PENDING", createdAt: { lte: new Date(now - QUEUED_REDEMPTION_MS) }, cdkCode: { status: "CLAIMED" }, NOT: setupOpen },
      orderBy: { createdAt: "asc" }, take: limit,
    });
    for (const transaction of queued) await startCredit(transaction.id, transaction.userId);
    const failed = await db.transaction.findMany({
      where: {
        ...retryableWhere("CDK", deps.now()), cdkCode: { status: "CLAIMED" },
        NOT: { failureCategory: "ACCOUNT_PROVISIONING", ...setupOpen },
      },
      orderBy: { updatedAt: "asc" }, take: limit,
    });
    for (const transaction of failed) await startCredit(transaction.id, transaction.userId, ["FAILED"]);
    return queued.length + failed.length;
  }

  return { redeem, redemptionStatus, resumeQueuedRedemptions };
}

export type CdkRedemption = ReturnType<typeof createCdkRedemption>;

/** Runs `resumeQueuedRedemptions` every minute. The returned function stops it. */
export function startCdkRecovery(service: Pick<CdkRedemption, "resumeQueuedRedemptions">, intervalMs = 60_000) {
  let running: Promise<unknown> | null = null;
  const timer = setInterval(() => {
    if (running) return;
    running = service.resumeQueuedRedemptions()
      .catch((error: unknown) => logFailure("cdk", "CDK_RECOVERY_FAILED", error))
      .finally(() => { running = null; });
  }, intervalMs);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await running;
  };
}
