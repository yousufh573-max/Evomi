import type { AppDeps } from "../deps.ts";
import { logFailure } from "../logger.ts";
import { decryptProxyKey, encryptProxyKey, isLegacyProxyKey } from "../secrets.ts";

const HOUR_MS = 60 * 60 * 1000;
/** The admin console tells operators sign-in activity is kept for 90 days. */
export const AUTH_ACTIVITY_RETENTION_MS = 90 * 24 * HOUR_MS;

/** Delivered and abandoned alerts are kept this long for troubleshooting. */
export const NOTIFICATION_RETENTION_MS = 30 * 24 * HOUR_MS;
/** Payment proof screenshots are kept this long after their order closed, for disputes, then deleted. */
export const PROOF_RETENTION_MS = 90 * 24 * HOUR_MS;

/** Deletes expired sessions and throttle windows, and sign-in activity, old alerts and old proof screenshots past retention. Returns how many rows each step removed. */
export async function purgeExpired(deps: Pick<AppDeps, "db" | "now">) {
  const now = deps.now();
  const sessions = await deps.db.session.deleteMany({ where: { expiresAt: { lt: now } } });
  const throttles = await deps.db.authThrottle.deleteMany({ where: { resetAt: { lt: now } } });
  const activity = await deps.db.authActivity.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - AUTH_ACTIVITY_RETENTION_MS) } } });
  // Any status: an alert still queued after this long (alerts switched off, say) is stale, and it names a customer.
  const notifications = await deps.db.notificationOutbox.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - NOTIFICATION_RETENTION_MS) } } });
  const proofs = await deps.db.paymentProofImage.deleteMany({
    where: { payment: { status: { in: ["PAID", "EXPIRED", "CANCELLED", "REJECTED"] }, updatedAt: { lt: new Date(now.getTime() - PROOF_RETENTION_MS) } } },
  });
  return { sessions: sessions.count, throttles: throttles.count, activity: activity.count, notifications: notifications.count, proofs: proofs.count };
}

/**
 * Re-encrypts proxy keys still under the master key with the proxy-key purpose key. The update
 * matches the old ciphertext, so a key reset that lands at the same time is never overwritten.
 */
export async function upgradeLegacyProxyKeys(deps: Pick<AppDeps, "db" | "config">, limit = 100) {
  const masterKey = deps.config.proxyKeyEncryptionKey;
  let upgraded = 0;
  let after: string | undefined;
  // Pages by id, so an unreadable row is logged and passed rather than blocking every row behind it.
  for (;;) {
    const legacy = await deps.db.providerAccount.findMany({
      where: { proxyKey: { startsWith: "v1:" }, ...(after ? { id: { gt: after } } : {}) },
      select: { id: true, proxyKey: true }, orderBy: { id: "asc" }, take: limit,
    });
    for (const account of legacy) {
      if (!isLegacyProxyKey(account.proxyKey)) continue;
      try {
        const proxyKey = encryptProxyKey(decryptProxyKey(account.proxyKey, masterKey), masterKey);
        const result = await deps.db.providerAccount.updateMany({ where: { id: account.id, proxyKey: account.proxyKey }, data: { proxyKey } });
        upgraded += result.count;
      } catch (error) {
        logFailure(account.id, "PROXY_KEY_UPGRADE_FAILED", error);
      }
    }
    if (legacy.length < limit) return upgraded;
    after = legacy.at(-1)!.id;
  }
}

/** Runs the purge shortly after startup and then hourly. The returned function stops it. */
export function startHousekeeping(deps: Pick<AppDeps, "db" | "config" | "now">, intervalMs = HOUR_MS) {
  let running: Promise<unknown> | null = null;
  const run = () => {
    if (running) return;
    // Independent steps: a failure in one never skips the other.
    running = Promise.all([
      purgeExpired(deps).catch((error: unknown) => logFailure("housekeeping", "HOUSEKEEPING_FAILED", error)),
      upgradeLegacyProxyKeys(deps).catch((error: unknown) => logFailure("housekeeping", "PROXY_KEY_UPGRADE_FAILED", error)),
    ])
      .finally(() => { running = null; });
  };
  const first = setTimeout(run, 30_000);
  const timer = setInterval(run, intervalMs);
  first.unref();
  timer.unref();
  return async () => {
    clearTimeout(first);
    clearInterval(timer);
    await running;
  };
}
