import { createHash } from "node:crypto";
import type { AppDeps } from "../deps.ts";
import { HttpError } from "../http/errors.ts";

type ThrottleDeps = Pick<AppDeps, "db" | "now">;

export const loginWindowMs = 15 * 60 * 1000;
export const maxLoginAttempts = 8;

export function throttleKey(ip: string, email: string) {
  return createHash("sha256").update(`${ip}|${email}`).digest("hex");
}

/**
 * Counts this attempt before the password is checked, with one atomic increment, so parallel guesses cannot all pass
 * a read-then-write check. Refuses once the window holds more than `maxLoginAttempts`; a success clears the count.
 */
export async function takeLoginAttempt(deps: ThrottleDeps, key: string) {
  const now = deps.now();
  const resetAt = new Date(now.getTime() + loginWindowMs);
  // An expired window starts again from zero rather than continuing the old count.
  await deps.db.authThrottle.updateMany({ where: { key, resetAt: { lte: now } }, data: { attempts: 0, resetAt } });
  const state = await deps.db.authThrottle.upsert({ where: { key }, create: { key, attempts: 1, resetAt }, update: { attempts: { increment: 1 } } });
  if (state.attempts > maxLoginAttempts) throw new HttpError(429, "LOGIN_RATE_LIMITED", "Too many login attempts. Try again later.");
}

export async function clearLoginFailures(deps: ThrottleDeps, key: string) {
  await deps.db.authThrottle.deleteMany({ where: { key } });
}
