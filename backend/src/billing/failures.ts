import { HttpError } from "../http/errors.ts";
import { providerRejectedBeforeProcessing } from "../provider/errors.ts";

// How a stopped credit is classified, and what that means for an operator. FAILED is certain non-delivery (safe to
// retry); REVIEW_REQUIRED is an uncertain outcome only a person settles.

export type FailureCategory = "ACCOUNT_PROVISIONING" | "TRAFFIC_ALLOCATION" | "PROVIDER_UNAVAILABLE";
export type FulfilmentFailure = { status: "FAILED" | "REVIEW_REQUIRED"; failureCategory: FailureCategory };

/** Errors after which nothing reached the provider's write endpoints. */
const NOT_SENT = new Set([
  "PROVIDER_WRITES_DISABLED", "BALANCE_UNIT_UNCONFIRMED", "NOT_PROVISIONED", "PROVIDER_WRITE_IN_PROGRESS",
  "PROVIDER_BALANCE_UNAVAILABLE", "PROVISION_IN_PROGRESS",
]);

/**
 * FAILED only when the provider certainly did not change anything, so retrying is safe.
 * Everything else, including errors we do not recognise, needs an operator.
 */
export function classifyFulfilmentError(error: unknown, stage: "provisioning" | "credit" = "credit"): FulfilmentFailure {
  const category: FailureCategory = stage === "provisioning" ? "ACCOUNT_PROVISIONING" : "TRAFFIC_ALLOCATION";
  if (providerRejectedBeforeProcessing(error)) return { status: "FAILED", failureCategory: "PROVIDER_UNAVAILABLE" };
  if (error instanceof HttpError) {
    // An uncertain account setup is settled by its own reconciliation; the credit itself was certainly not sent,
    // so the transaction stays retryable and goes through once the account is linked.
    if (error.code === "NOT_PROVISIONED" || error.code === "PROVISION_IN_PROGRESS" || error.code === "PROVISION_REVIEW_REQUIRED") return { status: "FAILED", failureCategory: "ACCOUNT_PROVISIONING" };
    if (NOT_SENT.has(error.code)) return { status: "FAILED", failureCategory: category };
  }
  return { status: "REVIEW_REQUIRED", failureCategory: category };
}

/**
 * What a stopped transaction means for an operator, shown in alerts and in the console. FAILED is certain
 * non-delivery and REVIEW_REQUIRED an uncertain outcome, so the same category reads differently in each.
 */
export function failureReason(status: string, category: string | null) {
  if (status === "FAILED") {
    return category === "ACCOUNT_PROVISIONING"
      ? "No traffic was sent: the customer's proxy account is not set up yet. Once it is (settle it in their details if account creation needs a check), retry the credit from the transaction."
      : "No traffic was sent: the provider refused or was busy before the write started. Retry the credit from the transaction.";
  }
  if (category === "ACCOUNT_PROVISIONING") return "The customer's proxy account setup needs a check in their details before this is settled.";
  if (category === "TRAFFIC_ALLOCATION") return "The credit may or may not have landed. Check the customer's balance before settling it.";
  return "The outcome is not certain. Check the provider before settling it.";
}
