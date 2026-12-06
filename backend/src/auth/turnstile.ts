import type { AppDeps } from "../deps.ts";
import { HttpError } from "../http/errors.ts";

type TurnstileDeps = Pick<AppDeps, "env" | "fetch" | "config">;

export const turnstileVerifyUrl = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

// The environment is read on every call so operators can toggle verification without a code change.
/** `expectedAction`, when given, must match (one of) the actions the widget was rendered with. */
export async function verifyTurnstile(deps: TurnstileDeps, token: unknown, remoteIp?: string, expectedAction?: string | string[]) {
  const { env } = deps;
  if (env.NODE_ENV !== "production" && env.TURNSTILE_DISABLED !== "false") return;
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) throw new HttpError(503, "TURNSTILE_NOT_CONFIGURED", "Verification is not configured.");
  if (typeof token !== "string" || token.length < 10 || token.length > 2048) {
    throw new HttpError(400, "TURNSTILE_REQUIRED", "Complete the verification challenge.");
  }
  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp) body.set("remoteip", remoteIp);
  let response: Response;
  try {
    response = await deps.fetch(turnstileVerifyUrl, {
      method: "POST", body, signal: AbortSignal.timeout(8000),
    });
  } catch { throw new HttpError(503, "TURNSTILE_UNAVAILABLE", "Verification is temporarily unavailable."); }
  if (!response.ok) throw new HttpError(503, "TURNSTILE_UNAVAILABLE", "Verification is temporarily unavailable.");
  let result: { success?: unknown; hostname?: unknown; action?: unknown };
  try { result = await response.json() as typeof result; }
  catch { throw new HttpError(503, "TURNSTILE_UNAVAILABLE", "Verification is temporarily unavailable."); }
  const allowed = (env.TURNSTILE_ALLOWED_HOSTNAMES?.trim() || new URL(deps.config.frontendOrigin).hostname)
    .split(",").map((hostname) => hostname.trim().toLowerCase()).filter(Boolean);
  if (!result || result.success !== true || typeof result.hostname !== "string" || !allowed.includes(result.hostname.toLowerCase())) {
    throw new HttpError(400, "TURNSTILE_FAILED", "Verification failed. Please try again.");
  }
  const actions = expectedAction === undefined ? null : [expectedAction].flat();
  if (actions && !actions.includes(String(result.action))) throw new HttpError(400, "TURNSTILE_FAILED", "Verification failed. Please try again.");
}
