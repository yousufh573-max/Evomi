// Timing for checking provider writes whose outcome is unknown.

const MINUTE_MS = 60 * 1000;

/** Wait before the first check of an uncertain sub-user create. */
export const PROVISION_SETTLE_MS = 5 * MINUTE_MS;
/** Wait before the first check of an uncertain balance write. */
export const ACTION_SETTLE_MS = 15 * MINUTE_MS;
/** A PENDING row this old means the process stopped between journaling and the provider call. */
export const STALE_PENDING_MS = 15 * MINUTE_MS;
/** A key reset is one synchronous request; after this long it cannot still be in flight. */
export const KEY_RESET_SETTLE_MS = 2 * MINUTE_MS;
/** A settled reset's key can be shown again (a retried click) for this long, then never. */
export const KEY_REVEAL_WINDOW_MS = 5 * MINUTE_MS;
/** After this many failed automatic checks a key reset waits for an operator. */
export const KEY_RESET_MAX_CHECKS = 5;
/** How long one worker run owns a row it is checking. */
export const CHECK_LEASE_MS = 10 * MINUTE_MS;
/** Back-off after a failed check: 15 minutes, 1 hour, 6 hours, then daily. */
const BACKOFF_MS = [15 * MINUTE_MS, 60 * MINUTE_MS, 6 * 60 * MINUTE_MS, 24 * 60 * MINUTE_MS];

export function nextCheckDelayMs(failedChecks: number) {
  return BACKOFF_MS[Math.min(Math.max(failedChecks, 1), BACKOFF_MS.length) - 1];
}
