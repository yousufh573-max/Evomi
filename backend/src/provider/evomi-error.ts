// Errors from the Evomi client. The upstream status is kept for logs; callers map codes to public errors.
export type EvomiErrorCode =
  | "EVOMI_AUTH_REJECTED"
  | "EVOMI_INVALID_RESPONSE"
  | "EVOMI_NOT_CONFIGURED"
  | "EVOMI_QUEUE_BUSY"
  | "EVOMI_RATE_LIMITED"
  | "EVOMI_RESPONSE_TOO_LARGE"
  | "EVOMI_TIMEOUT"
  | "EVOMI_UNREACHABLE"
  | "EVOMI_UPSTREAM_ERROR";

export class EvomiError extends Error {
  readonly code: EvomiErrorCode;
  readonly status: number;
  readonly retryAfter?: string;
  /** HTTP status Evomi answered with, when it answered at all. Safe to log. */
  readonly upstreamStatus?: number;

  constructor(message: string, status: number, code: EvomiErrorCode, retryAfter?: string, upstreamStatus?: number) {
    super(message);
    this.name = "EvomiError";
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
    this.upstreamStatus = upstreamStatus;
  }
}
