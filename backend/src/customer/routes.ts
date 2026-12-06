import { randomBytes } from "node:crypto";
import express, { Router } from "express";
import type { AppDeps } from "../deps.ts";
import { createRequireAuth } from "../auth/session.ts";
import { createProviderService } from "../provider/service.ts";
import { EvomiError } from "../provider/evomi-client.ts";
import { createCorrections } from "../billing/corrections.ts";
import { createCdkService } from "../billing/cdks.ts";
import { createCouponService, parsePurchaseAmount } from "../billing/coupons.ts";
import { createFulfilment } from "../billing/fulfilment.ts";
import { createBinance, PROOF_MAX_BYTES } from "../billing/binance-payments.ts";
import { verifyTurnstile } from "../auth/turnstile.ts";
import { consumeLimit } from "../platform/rate-limit.ts";
import type { MaintenanceGuard } from "../platform/maintenance.ts";
import { badRequest, HttpError } from "../http/errors.ts";
import { mbToGb, publicTransaction, publicUser } from "../http/mappers.ts";
import { paginationMeta, parsePagination } from "../http/validation.ts";
import { buildProxyLines, parseProxyListQuery, resolveTargeting } from "./proxy-lines.ts";

// Usage ranges the dashboard offers, each with the granularity that keeps the chart readable.
const USAGE_RANGES = { "24h": "hour", "7d": "day", "30d": "day" } as const;
const USAGE_CACHE_MS = 60_000;

export function createCustomerRoutes(deps: AppDeps, maintenance: MaintenanceGuard) {
  const { db, evomi } = deps;
  const provider = createProviderService(deps);
  const { findProviderAccount, proxyCredentials, refreshResidentialBalance } = provider;
  const fulfilment = createFulfilment(deps, provider);
  const cdks = createCdkService(deps, fulfilment, createCorrections(deps, provider));
  const coupons = createCouponService(deps);
  const binance = createBinance(deps, fulfilment).payments;
  const router = Router();
  router.use(createRequireAuth(deps));
  // Usage moves slowly and every provider call is serialised, so repeat views reuse a recent answer.
  type UsageEntry = { expiresAt: number; value: { usedGB: number; history: Array<{ label: string; usedGB: number }> } };
  const usageCache = new Map<string, UsageEntry>();
  const usageRequests = new Map<string, Promise<UsageEntry>>();

  // The customer's residential balance. A sync in the last 30 seconds is current; otherwise it is read from the
  // provider. `cached` is true only when the stored figure may be out of date: a write is still being settled, or
  // the provider could not be read, so the dashboard warns only when that is so.
  // Parallel refreshes for one customer share a single provider read, so a burst of requests is one call.
  const balanceRequests = new Map<string, Promise<{ balanceMb: number; cached: boolean }>>();
  async function currentBalance(userId: string, account: NonNullable<Awaited<ReturnType<typeof findProviderAccount>>>) {
    if (account.lastSyncAt && deps.now().getTime() - account.lastSyncAt.getTime() < 30_000) return { balanceMb: account.residentialMb, cached: false };
    const pending = balanceRequests.get(userId);
    if (pending) return pending;
    const refresh = (async () => {
      if (await db.providerWriteLock.findUnique({ where: { userId } })) return { balanceMb: account.residentialMb, cached: true };
      try {
        return { balanceMb: (await refreshResidentialBalance(account)).residentialMb, cached: false };
      } catch (error) {
        if (!(error instanceof EvomiError)) throw error;
        return { balanceMb: account.residentialMb, cached: true };
      }
    })().finally(() => balanceRequests.delete(userId));
    balanceRequests.set(userId, refresh);
    return refresh;
  }

  router.get("/dashboard", async (request, response) => {
    const user = await db.user.findUniqueOrThrow({ where: { id: request.user!.id } });
    const [account, transactions] = await Promise.all([
      findProviderAccount(user.id),
      db.transaction.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 10 }),
    ]);
    const balance = account ? await currentBalance(user.id, account) : { balanceMb: 0, cached: false };
    response.json({
      user: publicUser(user),
      hasProxyAccount: Boolean(account), balanceGB: mbToGb(balance.balanceMb),
      cached: balance.cached, pendingTopUps: transactions.filter((item) => item.status === "PENDING").map(publicTransaction),
      recentTransactions: transactions.map(publicTransaction), lastSyncAt: account?.lastSyncAt?.toISOString() ?? null,
    });
  });

  router.get("/balance", async (request, response) => {
    const account = await findProviderAccount(request.user!.id);
    if (!account) return response.json({ balance: 0, cached: false, hasProxyAccount: false });
    const balance = await currentBalance(request.user!.id, account);
    response.json({ balance: mbToGb(balance.balanceMb), cached: balance.cached, hasProxyAccount: true });
  });

  router.get("/proxy-credentials", async (request, response) => {
    const account = await findProviderAccount(request.user!.id);
    response.json({ hasProxyAccount: Boolean(account), credentials: account ? proxyCredentials(account) : null });
  });

  router.get("/transactions", async (request, response) => {
    const { page, limit, skip } = parsePagination(request.query);
    const where = { userId: request.user!.id };
    const [total, transactions] = await Promise.all([
      db.transaction.count({ where }),
      db.transaction.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: limit }),
    ]);
    response.json({ transactions: transactions.map(publicTransaction), pagination: paginationMeta(page, limit, total) });
  });

  router.post("/gateway/rotate-ip", async (request, response) => {
    const account = await findProviderAccount(request.user!.id);
    if (!account) throw new HttpError(409, "NOT_PROVISIONED", "Proxy account is not provisioned.");
    const session = randomBytes(4).toString("hex");
    response.json({ status: "session_created", session, message: "Use the new session in a generated proxy line. Existing connections are unchanged.", login: account.username });
  });

  // Stats are derived from the stored balance and the provider's usage totals; the gateway itself reports nothing.
  // Usage totals are read as MB, the unit of every other residential amount (to be confirmed by `pnpm evomi:check`).
  router.get("/gateway/usage-history", async (request, response) => {
    const range = request.query.range ?? "7d";
    if (typeof range !== "string" || !Object.hasOwn(USAGE_RANGES, range)) throw badRequest("Invalid usage range.", "INVALID_USAGE_RANGE");
    const granularity = USAGE_RANGES[range as keyof typeof USAGE_RANGES];
    const account = await findProviderAccount(request.user!.id);
    if (!account) return response.json({ hasProxyAccount: false, range, granularity, balanceGB: 0, usedGB: 0, history: [] });
    // Only the provider's answer is cached; the balance is read fresh so credits show at once.
    const cacheKey = `${account.username}:${range}`;
    const now = deps.now().getTime();
    let usage = usageCache.get(cacheKey);
    if (!usage || usage.expiresAt <= now) {
      // Requests arriving together share one provider call; a failure is not kept, so the next request retries.
      let pending = usageRequests.get(cacheKey);
      if (!pending) {
        pending = evomi.getUsage(account.username, range, granularity).then((envelope) => {
          const residential = envelope.data.products.find((product) => product.name.toLowerCase() === "residential");
          const history = Object.entries(residential?.stats ?? {}).sort(([left], [right]) => left.localeCompare(right)).map(([label, usedMb]) => ({ label, usedGB: mbToGb(usedMb) }));
          const fetchedAt = deps.now().getTime();
          for (const [key, entry] of usageCache) if (entry.expiresAt <= fetchedAt) usageCache.delete(key);
          const entry = { expiresAt: fetchedAt + USAGE_CACHE_MS, value: { usedGB: mbToGb(residential?.totalBandwidth ?? 0), history } };
          usageCache.set(cacheKey, entry);
          return entry;
        }).finally(() => usageRequests.delete(cacheKey));
        usageRequests.set(cacheKey, pending);
      }
      usage = await pending;
    }
    response.json({
      hasProxyAccount: true, range, granularity, balanceGB: mbToGb(account.residentialMb),
      ...usage.value, lastSyncAt: account.lastSyncAt?.toISOString() ?? null,
    });
  });

  router.get("/gateway/proxy-list", async (request, response) => {
    const options = parseProxyListQuery(request.query);
    const account = await findProviderAccount(request.user!.id);
    if (!account) throw new HttpError(409, "NOT_PROVISIONED", "Proxy account is not provisioned.");
    const credentials = proxyCredentials(account);
    const targeted = [options.countries, options.regions, options.cities, options.continents, options.isps, options.asns].some((list) => list.length)
      ? resolveTargeting(options, (await evomi.getResidentialProxySettings()).data)
      : options;
    response.json({ proxies: buildProxyLines(credentials, targeted) });
  });

  router.post("/cdks/redeem", maintenance.requireRechargeAvailable, async (request, response) => {
    await verifyTurnstile(deps, request.body?.turnstileToken, request.ip, "cdk_redeem");
    const result = await cdks.redeem(request.user!.id, request.body?.code);
    response.status("creditedGB" in result ? 200 : 202).json(result);
  });

  router.get("/cdks/redemptions/:transactionId", async (request, response) => {
    response.json(await cdks.redemptionStatus(request.user!.id, String(request.params.transactionId).slice(0, 64)));
  });

  // A price preview only. The payment that uses the coupon re-checks it when it is created.
  router.post("/topups/binance/quote", async (request, response) => {
    const quoteLimit = { windowMs: 15 * 60 * 1000, code: "QUOTE_RATE_LIMITED", message: "Too many coupon checks. Try again in a few minutes." };
    await consumeLimit(deps, { ...quoteLimit, key: `coupon-quote:${request.user!.id}`, max: 30 });
    await consumeLimit(deps, { ...quoteLimit, key: `coupon-quote-ip:${request.ip ?? "unknown"}`, max: 60 });
    const amountGb = parsePurchaseAmount(request.body?.amountGB);
    response.json(await coupons.quote(request.user!.id, amountGb, request.body?.couponCode));
  });

  router.post("/topups/binance", maintenance.requireRechargeAvailable, async (request, response) => {
    binance.assertCreditsEnabled();
    await verifyTurnstile(deps, request.body?.turnstileToken, request.ip, "topup_request");
    response.status(201).json(await binance.create(request.user!.id, request.body?.amountGB, request.body?.couponCode));
  });

  router.get("/topups/binance/active", async (request, response) => {
    response.json({ payment: await binance.active(request.user!.id) });
  });

  const paymentId = (value: unknown) => String(value).slice(0, 64);

  router.get("/topups/:id/payment", async (request, response) => {
    response.json(await binance.get(request.user!.id, paymentId(request.params.id)));
  });

  router.post("/topups/:id/paid", async (request, response) => {
    response.status(202).json(await binance.markPaid(request.user!.id, paymentId(request.params.id)));
  });

  router.post("/topups/:id/cancel", async (request, response) => {
    response.json(await binance.cancel(request.user!.id, paymentId(request.params.id)));
  });

  router.post("/topups/:id/proof/transaction", async (request, response) => {
    response.status(202).json(await binance.submitTransactionProof(request.user!.id, paymentId(request.params.id), request.body?.transactionId));
  });

  // The screenshot is the raw request body; the service checks its bytes, not just its declared type.
  router.post("/topups/:id/proof/screenshot", express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: PROOF_MAX_BYTES }), async (request, response) => {
    response.status(202).json(await binance.submitScreenshotProof(request.user!.id, paymentId(request.params.id), request.body, request.headers["content-type"]));
  });

  return router;
}
