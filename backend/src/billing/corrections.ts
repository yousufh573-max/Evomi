import type { AppDeps } from "../deps.ts";
import { badRequest, HttpError } from "../http/errors.ts";
import type { ProviderService } from "../provider/service.ts";

// An operator's correction of a transaction that needs review. It must agree with what happened
// at the provider: it can settle an unresolved write, but it can never mark a credited payment
// as unpaid or an uncredited one as completed. Code redemptions use the same rules.

export const STALE_PROCESSING_MS = 15 * 60 * 1000;
export const CORRECTION_TARGETS = new Set(["completed", "failed", "rejected", "cancelled"]);
export const PROVIDER_OUTCOMES = new Set(["UNCHANGED", "APPLIED", "NOT_APPLIED"]);
/** A consumed code ends delivered or cancelled. It may go back to failed (retryable) only if no write was ever sent. */
const CDK_TARGETS = new Set(["completed", "cancelled"]);

export type CorrectionInput = {
  id: string;
  target: string;
  providerOutcome: string;
  actorId: string;
  notes: string;
};

export function createCorrections(deps: Pick<AppDeps, "db" | "now">, provider: ProviderService) {
  const { db } = deps;

  async function correctTransaction(input: CorrectionInput) {
    const { id, target, providerOutcome, actorId, notes } = input;
    if (!CORRECTION_TARGETS.has(target)) throw badRequest("Status must be completed, failed, rejected, or cancelled.", "INVALID_STATUS");
    if (!PROVIDER_OUTCOMES.has(providerOutcome)) throw badRequest("Provider outcome must be UNCHANGED, APPLIED, or NOT_APPLIED.", "INVALID_PROVIDER_OUTCOME");

    const transaction = await db.transaction.findUnique({ where: { id }, include: { providerActions: { orderBy: { createdAt: "desc" } }, binancePayment: { select: { status: true } } } });
    if (!transaction) throw new HttpError(404, "NOT_FOUND", "Transaction not found.");
    // Until its payment is confirmed, a Binance order belongs to the payment review, which also frees its amount and coupon.
    if (transaction.method === "BINANCE_PAY" && transaction.binancePayment?.status !== "PAID") {
      throw new HttpError(409, "USE_BINANCE_REVIEW", "Confirm or reject this order from its Binance payment first.");
    }
    const neverSent = transaction.providerActions.length === 0;
    if (transaction.method === "CDK" && !CDK_TARGETS.has(target) && !(target === "failed" && neverSent)) {
      throw badRequest("A redeemed code can only be completed or cancelled, or failed for a retry when nothing was sent.", "INVALID_STATUS");
    }
    const staleProcessing = transaction.status === "PROCESSING" && deps.now().getTime() - transaction.updatedAt.getTime() > STALE_PROCESSING_MS;
    if (transaction.status !== "REVIEW_REQUIRED" && transaction.status !== "FAILED" && !staleProcessing) {
      throw new HttpError(409, "TRANSACTION_NOT_CORRECTABLE", "Only transactions needing review, failed, or stuck in processing can be corrected.");
    }

    const unresolved = transaction.providerActions.find((action) => action.status === "PENDING" || action.status === "UNKNOWN");
    const applied = transaction.providerActions.some((action) => action.status === "APPLIED");
    if (unresolved) {
      if (providerOutcome === "UNCHANGED") throw badRequest("Say whether the provider applied the pending write.", "PROVIDER_OUTCOME_REQUIRED");
      if (providerOutcome === "APPLIED" && target !== "completed") throw badRequest("An applied credit can only complete the transaction.", "INVALID_STATUS");
      if (providerOutcome === "NOT_APPLIED" && target === "completed") throw badRequest("A credit that was not applied cannot complete the transaction.", "INVALID_STATUS");
      // Settles the write and moves the transaction to its final status in one database transaction.
      const notAppliedStatus = ({ failed: "FAILED", rejected: "REJECTED", cancelled: "CANCELLED" } as const)[target as "failed"];
      await provider.resolveProviderAction(unresolved.id, providerOutcome as "APPLIED" | "NOT_APPLIED", actorId, notes, { notAppliedStatus });
    } else {
      if (providerOutcome !== "UNCHANGED") throw badRequest("There is no pending provider write to settle.", "INVALID_PROVIDER_OUTCOME");
      if (target === "completed" && !applied) throw new HttpError(409, "NO_APPLIED_CREDIT", "No credit reached the provider for this transaction.");
      if (target !== "completed" && applied) throw new HttpError(409, "CREDIT_ALREADY_APPLIED", "Traffic was already credited for this transaction.");
      const status = ({ completed: "APPROVED", failed: "FAILED", rejected: "REJECTED", cancelled: "CANCELLED" } as const)[target as "completed"];
      const updated = await db.transaction.updateMany({
        where: { id, status: transaction.status },
        data: { status, adminNotes: notes, ...(status === "APPROVED" ? { approvedAt: deps.now(), approvedById: actorId, failureCategory: null } : {}) },
      });
      if (updated.count !== 1) throw new HttpError(409, "TRANSACTION_CHANGED", "The transaction changed. Refresh and retry.");
    }
    return { from: transaction.status, method: transaction.method, hadUnresolvedWrite: Boolean(unresolved) };
  }

  return { correctTransaction };
}

export type Corrections = ReturnType<typeof createCorrections>;
