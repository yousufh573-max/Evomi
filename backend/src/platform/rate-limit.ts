import type { AppDeps } from "../deps.ts";
import { HttpError } from "../http/errors.ts";

// Fixed-window counters kept in the AuthThrottle table, so limits hold across restarts and
// instances. Keys are namespaced ("cdk-redeem:<userId>") and never collide with login keys,
// which are SHA-256 hex. Housekeeping removes expired windows.

type RateLimitDeps = Pick<AppDeps, "db" | "now">;

export type RateLimit = { key: string; max: number; windowMs: number; code: string; message: string };

/** Attempts counted in the current window, or 0 once it has expired. */
export async function attemptsInWindow(deps: RateLimitDeps, key: string) {
  const state = await deps.db.authThrottle.findUnique({ where: { key } });
  return state && state.resetAt > deps.now() ? state.attempts : 0;
}

export async function countAttempt(deps: RateLimitDeps, key: string, windowMs: number) {
  const now = deps.now();
  const resetAt = new Date(now.getTime() + windowMs);
  await deps.db.authThrottle.updateMany({ where: { key, resetAt: { lte: now } }, data: { attempts: 0, resetAt } });
  const state = await deps.db.authThrottle.upsert({ where: { key }, create: { key, attempts: 1, resetAt }, update: { attempts: { increment: 1 } } });
  return state.attempts;
}

export async function clearAttempts(deps: RateLimitDeps, key: string) {
  await deps.db.authThrottle.deleteMany({ where: { key } });
}

/** Refuses once `max` attempts were counted in the window. Use with `countAttempt` for failures only. */
export async function assertUnderLimit(deps: RateLimitDeps, limit: RateLimit) {
  if (await attemptsInWindow(deps, limit.key) >= limit.max) throw new HttpError(429, limit.code, limit.message);
}

/** Counts every call and refuses those over `max`. */
export async function consumeLimit(deps: RateLimitDeps, limit: RateLimit) {
  if (await countAttempt(deps, limit.key, limit.windowMs) > limit.max) throw new HttpError(429, limit.code, limit.message);
}
