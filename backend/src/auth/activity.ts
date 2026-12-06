import { createHmac } from "node:crypto";
import type { Request } from "express";
import type { AppDeps } from "../deps.ts";
import { logFailure } from "../logger.ts";

type ActivityDeps = Pick<AppDeps, "db" | "config" | "now">;

export type AuthActivityRecord = {
  event: "REGISTER" | "LOGIN";
  outcome: "SUCCESS" | "INVALID_CREDENTIALS" | "RATE_LIMITED" | "ROLE_DENIED";
  email: string;
  userId?: string | null;
  /** Skip the record if the same outcome was already recorded for this address and client within this window. */
  onceWithinMs?: number;
};

/**
 * A keyed hash of the normalized email. Operators can see that attempts share an address
 * without the log storing the address. The key is derived for this purpose only, so the
 * fingerprint never reuses the encryption key directly.
 */
export function emailFingerprint(email: string, encryptionKeyHex: string) {
  if (!/^[0-9a-fA-F]{64}$/u.test(encryptionKeyHex)) throw new Error("A 64-hex encryption key is required for activity fingerprints.");
  const purposeKey = createHmac("sha256", Buffer.from(encryptionKeyHex, "hex")).update("opproxy/auth-activity-fingerprint/v1").digest();
  return createHmac("sha256", purposeKey).update(email).digest("hex").slice(0, 16);
}

function timezone(value: unknown) {
  return typeof value === "string" && value.length <= 64 && /^[A-Za-z0-9_+\-/]+$/u.test(value) ? value : null;
}

/** Records a sign-in or registration. A failure to record never blocks the request. */
export async function recordAuthActivity(deps: ActivityDeps, request: Request, record: AuthActivityRecord) {
  try {
    const fingerprint = emailFingerprint(record.email, deps.config.proxyKeyEncryptionKey);
    const ipAddress = request.ip ?? "unknown";
    if (record.onceWithinMs) {
      // A locked-out client can retry endlessly; one row per window is enough to show it happened.
      const since = new Date(deps.now().getTime() - record.onceWithinMs);
      const recent = await deps.db.authActivity.findFirst({ where: { emailFingerprint: fingerprint, outcome: record.outcome, ipAddress, createdAt: { gte: since } } });
      if (recent) return;
    }
    const userAgent = request.headers["user-agent"];
    await deps.db.authActivity.create({ data: {
      userId: record.userId ?? null,
      emailFingerprint: fingerprint,
      event: record.event,
      outcome: record.outcome,
      // Reported by the client's sign-in form; informational only, never used for access decisions.
      surface: request.headers["x-opproxy-admin-login"] === "1" ? "ADMIN" : "CUSTOMER",
      ipAddress,
      userAgent: typeof userAgent === "string" ? userAgent.slice(0, 256) : null,
      timezone: timezone(request.body?.timezone),
      createdAt: deps.now(),
    } });
  } catch (error) {
    logFailure("auth-activity", "AUTH_ACTIVITY_NOT_RECORDED", error);
  }
}
