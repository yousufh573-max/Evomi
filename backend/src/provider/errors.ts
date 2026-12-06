import { EvomiError } from "./evomi-error.ts";

// Provider failures leave the server only through this module, so browser-visible
// codes and messages never name the provider and customers never see configuration detail.

export type PublicProviderError = {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
  retryAfter?: string;
};

/**
 * True when the provider refused the request before acting on it, so a write
 * definitely did not happen and may be retried. Timeouts, dropped connections,
 * 5xx answers, and unreadable responses are not included: their outcome is unknown.
 */
export function providerRejectedBeforeProcessing(error: unknown): error is EvomiError {
  return error instanceof EvomiError
    && (error.code === "EVOMI_NOT_CONFIGURED" || error.code === "EVOMI_AUTH_REJECTED" || error.code === "EVOMI_RATE_LIMITED"
      // Queued locally and never sent.
      || error.code === "EVOMI_QUEUE_BUSY");
}

export function publicProviderError(error: EvomiError, audience: "customer" | "admin"): PublicProviderError {
  switch (error.code) {
    case "EVOMI_NOT_CONFIGURED":
    case "EVOMI_AUTH_REJECTED":
      return {
        status: 503,
        code: "PROVIDER_NOT_CONFIGURED",
        message: audience === "admin"
          ? "The proxy provider rejected the reseller credentials. Check the provider API key in the backend environment, then restart the backend."
          : "The proxy service is temporarily unavailable. Please try again later or contact support.",
        retryable: false,
      };
    case "EVOMI_RATE_LIMITED":
    case "EVOMI_QUEUE_BUSY":
      return {
        status: 503,
        code: "PROVIDER_BUSY",
        message: "The proxy service is busy right now. Wait a moment and try again.",
        retryable: true,
        retryAfter: error.retryAfter,
      };
    case "EVOMI_TIMEOUT":
    case "EVOMI_UNREACHABLE":
      return {
        status: 503,
        code: "PROVIDER_UNAVAILABLE",
        message: "The proxy service is not responding. Try again in a few minutes.",
        retryable: true,
      };
    case "EVOMI_UPSTREAM_ERROR":
    case "EVOMI_INVALID_RESPONSE":
    case "EVOMI_RESPONSE_TOO_LARGE":
      return {
        status: 502,
        code: "PROVIDER_ERROR",
        message: "The proxy service returned an error. Try again shortly.",
        retryable: true,
      };
  }
}
