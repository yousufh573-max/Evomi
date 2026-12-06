import type { AppDeps } from "../deps.ts";
import { HttpError } from "../http/errors.ts";
import { logFailure, logNotice } from "../logger.ts";
import type { ProviderService } from "../provider/service.ts";
import { createNotifier } from "../platform/notifications.ts";
import { classifyFulfilmentError, type FailureCategory } from "./failures.ts";
import { willRetry } from "./retry-policy.ts";
import { transactionAlert } from "./transaction-alert.ts";

// The one path that turns a paid transaction into provider traffic: admin approval, CDK
// redemption, and Binance Pay all use it. A transaction is credited at most once: it is
// claimed by a conditional status change, each attempt has its own idempotency key, and every
// later write is tied to the attempt that made it.

type FulfilmentDeps = Pick<AppDeps, "db" | "config" | "now">;

export type FulfilOptions = {
  /** Statuses this caller may fulfil from: PENDING for a first attempt, FAILED for a retry. */
  from: Array<"PENDING" | "FAILED">;
  /** Admin approval and recharge codes may create the provider account; automatic Binance credits may not. */
  provisionIfNeeded: boolean;
  /** Who caused the credit; recorded in the audit log. For a code redemption, the customer. */
  actorId: string;
  /** Recorded as the approver when it differs from the actor, such as "CDK" for automatic redemptions. */
  approvedBy?: string;
  notes: string;
  /**
   * Set by automatic paths: the failure categories their worker retries by itself, up to MAX_AUTOMATIC_ATTEMPTS.
   * Operators are alerted when such a credit fails in a way that will not be retried. Without it an operator ran
   * this attempt and saw the outcome, so only a move to review is alerted.
   */
  retries?: readonly string[];
};

export function createFulfilment(deps: FulfilmentDeps, provider: ProviderService) {
  const { db } = deps;
  const { notify } = createNotifier(deps);
  async function fulfil(transactionId: string, options: FulfilOptions) {
    if (options.from.includes("FAILED")) {
      // A retry is only safe when no earlier write for this payment is still unresolved.
      const unresolved = await db.providerAction.count({ where: { transactionId, status: { in: ["PENDING", "UNKNOWN"] } } });
      if (unresolved > 0) throw new HttpError(409, "PROVIDER_REVIEW_REQUIRED", "An earlier provider write for this transaction needs review first.");
    }
    const claimed = await db.transaction.updateMany({
      where: { id: transactionId, status: { in: options.from } },
      data: { status: "PROCESSING", fulfilAttempts: { increment: 1 }, adminNotes: options.notes || undefined },
    });
    if (claimed.count !== 1) throw new HttpError(409, "TRANSACTION_CHANGED", "This transaction is not waiting for fulfilment.");

    let attempt: number | null = null;
    let stage: "provisioning" | "credit" = "provisioning";
    let credited = false;
    try {
      const transaction = await db.transaction.findUniqueOrThrow({ where: { id: transactionId }, include: { user: true } });
      attempt = transaction.fulfilAttempts;
      if (options.provisionIfNeeded && !(await provider.findProviderAccount(transaction.userId))) {
        await provider.provisionAccount(transaction.user, { actorId: options.actorId, transactionId: transaction.id });
      }
      stage = "credit";
      const result = await provider.addResidentialTraffic(
        transaction.userId, transaction.amountGb, `tx:${transaction.id}:${attempt}`,
        options.actorId, options.notes || `Transaction ${transaction.id}`, { transactionId: transaction.id, attempt },
      );
      credited = true;
      const completed = await db.transaction.updateMany({
        where: { id: transactionId, status: "PROCESSING", fulfilAttempts: attempt },
        data: {
          status: "APPROVED", approvedAt: deps.now(), approvedById: options.approvedBy ?? options.actorId, failureCategory: null,
          balanceBeforeMb: result.balanceBeforeMb, balanceAfterMb: Math.round(result.balance * 1000),
        },
      });
      if (completed.count !== 1) {
        // Someone settled this payment while the credit was in flight; it landed anyway, so an operator must look.
        await db.transaction.updateMany({ where: { id: transactionId, fulfilAttempts: attempt, status: { not: "APPROVED" } }, data: { status: "REVIEW_REQUIRED", failureCategory: "TRAFFIC_ALLOCATION" } });
        logNotice("fulfilment", "A credit landed after its transaction had been settled elsewhere; review it.", transactionId);
        throw new HttpError(409, "PROVIDER_REVIEW_REQUIRED", "The credit landed after this transaction was settled elsewhere. Review it.");
      }
      await notify("CREDIT_APPLIED", transactionAlert(deps, transactionId, "credited"));
      return await db.transaction.findUniqueOrThrow({ where: { id: transactionId } });
    } catch (error) {
      // An operator is told when this attempt sent the transaction to review, or when an automatic path will not retry it.
      const settled = await settleFailure(error);
      // Without the attempt number (the transaction could not be read back) a retry is not assumed.
      const retried = settled !== null && attempt !== null && options.retries !== undefined && willRetry({ ...settled, fulfilAttempts: attempt }, options.retries);
      if (settled?.status === "REVIEW_REQUIRED" || (settled?.status === "FAILED" && options.retries && !retried)) await notify("TRANSACTION_REVIEW", transactionAlert(deps, transactionId, "review"));
      throw error;
    }

    /** Records the outcome; returns what this attempt left the transaction in, or null if it was not saved. */
    async function settleFailure(error: unknown) {
      const guard = attempt === null ? { id: transactionId, status: "PROCESSING" as const } : { id: transactionId, status: "PROCESSING" as const, fulfilAttempts: attempt };
      if (credited) {
        // The traffic is on the account; only our bookkeeping failed. Never mark it retryable.
        const flagged = await db.transaction.updateMany({ where: guard, data: { status: "REVIEW_REQUIRED", failureCategory: "TRAFFIC_ALLOCATION" } }).catch(() => ({ count: 0 }));
        if (!(error instanceof HttpError)) logFailure(transactionId, "FULFILMENT_BOOKKEEPING_FAILED", error);
        return flagged.count === 1 ? { status: "REVIEW_REQUIRED" as const, failureCategory: "TRAFFIC_ALLOCATION" as FailureCategory } : null;
      }
      let outcome = classifyFulfilmentError(error, stage);
      // An uncertain account setup leaves the credit certainly unsent, but only a caller that retries setups waits
      // it out; for anyone else it goes to review, so it is alerted and listed for an operator.
      if (error instanceof HttpError && error.code === "PROVISION_REVIEW_REQUIRED" && !options.retries?.includes("ACCOUNT_PROVISIONING")) {
        outcome = { status: "REVIEW_REQUIRED", failureCategory: "ACCOUNT_PROVISIONING" };
      }
      const saved = await db.transaction.updateMany({ where: guard, data: outcome }).catch((updateError: unknown) => {
        // The reconciliation worker flags transactions left in PROCESSING.
        logFailure(transactionId, "FULFILMENT_STATE_NOT_SAVED", updateError);
        return { count: 0 };
      });
      return saved.count === 1 ? outcome : null;
    }
  }

  return { fulfil };
}

export type Fulfilment = ReturnType<typeof createFulfilment>;
