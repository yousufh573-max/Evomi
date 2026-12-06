import { cdkDisplayStatus } from "../billing/cdk-codes.ts";

// Response shapes shared by customer and admin routes. They never include a provider key.

type UserRow = { id: string; email: string; fullName: string | null; role: "USER" | "ADMIN"; createdAt: Date };
type TransactionRow = { id: string; amountGb: number; method: string; status: string; createdAt: Date; updatedAt: Date };
type AccountRow = { id: string; username: string; residentialMb: number; lastSyncAt: Date | null; createdAt: Date; updatedAt: Date };

export function publicUser(user: UserRow) {
  return { id: user.id, email: user.email, fullName: user.fullName ?? "", role: user.role, createdAt: user.createdAt.toISOString() };
}

/** The frontend speaks lowercase payment states; the database uses the Prisma enum. */
export function transactionStatus(status: string) {
  if (status === "APPROVED") return "completed";
  if (status === "PENDING") return "waiting_payment";
  return status.toLowerCase();
}

export function publicTransaction(transaction: TransactionRow) {
  return {
    id: transaction.id, amountGB: transaction.amountGb, paymentMethod: transaction.method, status: transactionStatus(transaction.status),
    createdAt: transaction.createdAt.toISOString(), updatedAt: transaction.updatedAt.toISOString(),
  };
}

/** Residential balance is stored in MB, as the provider reports it, and shown in GB. */
export const mbToGb = (mb: number) => mb / 1000;

/** Every provider-account column an admin or export view may load: never the stored key. */
export const PUBLIC_ACCOUNT_SELECT = { id: true, userId: true, username: true, residentialMb: true, lastSyncAt: true, createdAt: true, updatedAt: true } as const;

export function publicSubUser(account: AccountRow) {
  return {
    id: account.id, providerId: account.username, username: account.username,
    trafficBalanceGB: mbToGb(account.residentialMb),
    lastSyncAt: account.lastSyncAt?.toISOString() ?? null, createdAt: account.createdAt.toISOString(), updatedAt: account.updatedAt.toISOString(),
  };
}

const PUBLIC_TO_DB_STATUS = {
  waiting_payment: "PENDING", processing: "PROCESSING", review_required: "REVIEW_REQUIRED",
  completed: "APPROVED", rejected: "REJECTED", cancelled: "CANCELLED", failed: "FAILED",
} as const;

export type PublicTransactionStatus = keyof typeof PUBLIC_TO_DB_STATUS;

export function transactionStatusFromPublic(status: unknown) {
  return typeof status === "string" && Object.hasOwn(PUBLIC_TO_DB_STATUS, status) ? PUBLIC_TO_DB_STATUS[status as PublicTransactionStatus] : null;
}

type ActionRow = { id: string; kind: string; status: string; amountMb: number; checkAttempts: number; nextCheckAt: Date | null; evidence: unknown; createdAt: Date; updatedAt: Date };

/** Why a provider write needs attention, in words an operator can act on; null when nothing is wrong. */
export function providerActionNote(status: string, waitingForOperator: boolean) {
  if (status === "UNKNOWN") {
    return waitingForOperator
      ? "The provider did not confirm this write. Review the evidence and decide whether it was applied."
      : "The provider did not confirm this write yet; it is being checked automatically.";
  }
  if (status === "NOT_APPLIED") return "The provider did not apply this write.";
  // PENDING is a write still in progress (a stalled one is moved to UNKNOWN by the reconciliation sweep).
  return null;
}

/** A provider write as the admin console shows it, including the reconciliation worker's progress. */
export function publicProviderAction(action: ActionRow) {
  const unresolved = action.status === "PENDING" || action.status === "UNKNOWN";
  return {
    id: action.id, action: action.kind, status: action.status, amountGB: mbToGb(action.amountMb),
    errorMessage: providerActionNote(action.status, unresolved && !action.nextCheckAt),
    createdAt: action.createdAt.toISOString(), updatedAt: action.updatedAt.toISOString(),
    reconciliationJob: unresolved ? {
      status: action.nextCheckAt ? "PENDING" : "NEEDS_REVIEW",
      attemptCount: action.checkAttempts,
      nextRunAt: action.nextCheckAt?.toISOString() ?? null,
      lastOutcome: action.evidence ? "EVIDENCE_RECORDED" : null,
    } : null,
  };
}

type AdminTransactionRow = TransactionRow & {
  userId: string; proofReference: string | null; adminNotes: string | null; failureCategory: string | null;
  approvedById: string | null; approvedAt: Date | null;
  user?: { id: string; email: string; fullName: string | null } | null;
  providerActions?: ActionRow[];
  cdkCode?: { id: string; status: string; expiresAt: Date | null } | null;
  binancePayment?: BinancePaymentRow | null;
};

type BinancePaymentRow = {
  id: string; status: string; listAmountCents: number; payableAmountCents: number; discountAmountCents: number; expectedAmountMills: number;
  couponCodeSnapshot: string | null; couponDiscountPercent: number | null; couponMinimumRateCents: number | null;
  paidAmount: string | null; providerTransactionId: string | null; expiresAt: Date; checkAttempt: number;
  nextCheckAt: Date | null; proofDeadline: Date | null; proofType: string | null; proofTransactionId: string | null;
  proofSubmittedAt: Date | null; reviewReason: string | null; reviewedById: string | null; reviewedAt: Date | null;
};

/** The payment review panel's view of a Binance order. Credentials and screenshots are fetched separately. */
export function publicAdminBinancePayment(payment: BinancePaymentRow) {
  const iso = (value: Date | null) => value?.toISOString() ?? null;
  return {
    id: payment.id, status: payment.status,
    listAmountCents: payment.listAmountCents, baseAmountCents: payment.payableAmountCents, discountAmountCents: payment.discountAmountCents,
    expectedAmountMills: payment.expectedAmountMills,
    couponCodeSnapshot: payment.couponCodeSnapshot, couponDiscountPercent: payment.couponDiscountPercent, couponMinimumRateCents: payment.couponMinimumRateCents,
    paidAmount: payment.paidAmount, providerTransactionId: payment.providerTransactionId,
    expiresAt: payment.expiresAt.toISOString(), checkAttempt: payment.checkAttempt, nextCheckAt: iso(payment.nextCheckAt), proofDeadline: iso(payment.proofDeadline),
    proofType: payment.proofType, proofTransactionId: payment.proofTransactionId, proofSubmittedAt: iso(payment.proofSubmittedAt),
    reviewReason: payment.reviewReason, reviewedBy: payment.reviewedById, reviewedAt: iso(payment.reviewedAt),
  };
}

export function publicAdminTransaction(transaction: AdminTransactionRow) {
  return {
    ...publicTransaction(transaction),
    userId: transaction.userId,
    proofReference: transaction.proofReference, adminNotes: transaction.adminNotes, failureCategory: transaction.failureCategory,
    approvedBy: transaction.approvedById, approvedAt: transaction.approvedAt?.toISOString() ?? null,
    user: transaction.user ? { id: transaction.user.id, email: transaction.user.email, fullName: transaction.user.fullName ?? "" } : undefined,
    providerActions: transaction.providerActions?.map(publicProviderAction),
    cdkRedemptionKey: transaction.cdkCode?.id ?? null,
    // A claimed code's state follows its transaction, so the clock does not matter here.
    redeemedCdk: transaction.cdkCode ? { id: transaction.cdkCode.id, status: cdkDisplayStatus(transaction.cdkCode, transaction.status, new Date(0)) } : null,
    binancePayment: transaction.binancePayment ? publicAdminBinancePayment(transaction.binancePayment) : null,
  };
}
