import type { Prisma } from "@prisma/client";

// Which stopped credits the automatic workers (code recovery, Binance) take up again, how often and how many times.
// The workers, fulfilment's alert rule and reconciliation's stuck-transaction check all read it from here.

/** Automatic paths (code recovery, Binance) retry a FAILED transaction this many attempts in all, then leave it to an operator. */
export const MAX_AUTOMATIC_ATTEMPTS = 5;
/**
 * The failure categories each payment method's automatic worker retries by itself. Codes may set up the account, so
 * they also wait out an account setup; automatic Binance credits never provision, so a missing account stops them.
 */
export const AUTOMATIC_RETRIES = {
  CDK: ["TRAFFIC_ALLOCATION", "PROVIDER_UNAVAILABLE", "ACCOUNT_PROVISIONING"],
  BINANCE_PAY: ["TRAFFIC_ALLOCATION", "PROVIDER_UNAVAILABLE"],
} as const satisfies Record<string, readonly string[]>;

/** The categories a payment method's automatic worker retries; none for methods only an operator moves. */
export const automaticRetries = (method: string): readonly string[] => (AUTOMATIC_RETRIES as Record<string, readonly string[]>)[method] ?? [];
/** How long a FAILED transaction rests before an automatic path retries it. */
export const FAILED_RETRY_MS = 5 * 60 * 1000;

/** Whether an automatic path that retries `categories` will take this transaction up again. */
export function willRetry(row: { status: string; failureCategory: string | null; fulfilAttempts: number }, categories: readonly string[]) {
  return row.status === "FAILED" && categories.includes(row.failureCategory ?? "") && row.fulfilAttempts < MAX_AUTOMATIC_ATTEMPTS;
}

/**
 * The FAILED transactions of one payment method an automatic path may retry now: the same rule as `willRetry`, rested
 * for FAILED_RETRY_MS, and with no earlier provider write unsettled (fulfilment would refuse those, and leaving them
 * in the page would hold back every other retry).
 */
export function retryableWhere(method: keyof typeof AUTOMATIC_RETRIES, now: Date) {
  return {
    method, status: "FAILED", failureCategory: { in: [...AUTOMATIC_RETRIES[method]] }, fulfilAttempts: { lt: MAX_AUTOMATIC_ATTEMPTS },
    updatedAt: { lte: new Date(now.getTime() - FAILED_RETRY_MS) }, providerActions: { none: { status: { in: ["PENDING", "UNKNOWN"] } } },
  } satisfies Prisma.TransactionWhereInput;
}
