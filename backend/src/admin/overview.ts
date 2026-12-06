import type { AppDeps } from "../deps.ts";
import { CARD_INCLUDE } from "../billing/transaction-alert.ts";
import { mbToGb } from "../http/mappers.ts";
import { logFailure } from "../logger.ts";

type OverviewDeps = Pick<AppDeps, "db" | "evomi" | "now">;

const BALANCE_CACHE_MS = 60_000;

/** The console Overview's figures, shared by the admin route and the Telegram bot's Overview button. */
export function createOverview(deps: OverviewDeps) {
  const { db } = deps;

  // The reseller's residential balance, read from the provider at most once a minute so the overview never queues a
  // provider call per view. A provider failure shows as unavailable instead of failing the whole overview.
  let balanceCache: { expiresAt: number; balanceGB: number } | null = null;
  let balanceRequest: Promise<{ balance: number } | null> | null = null;
  async function resellerBalance() {
    const now = deps.now().getTime();
    if (balanceCache && balanceCache.expiresAt > now) return { balance: balanceCache.balanceGB };
    // Views arriving together share one provider call; a failure is not kept, so the next view retries.
    balanceRequest ??= (async () => {
      try {
        const mb = (await deps.evomi.getAccount()).data.products.residential?.balance;
        if (typeof mb !== "number") return null;
        balanceCache = { expiresAt: deps.now().getTime() + BALANCE_CACHE_MS, balanceGB: mbToGb(mb) };
        return { balance: balanceCache.balanceGB };
      } catch (error) {
        logFailure("admin-overview", "RESELLER_BALANCE_UNAVAILABLE", error);
        return null;
      } finally {
        balanceRequest = null;
      }
    })();
    return balanceRequest;
  }

  async function totals() {
    const [users, provisionedUsers, pendingTopUps, completedTopUps, rejectedTopUps, completedTraffic] = await Promise.all([
      db.user.count(), db.providerAccount.count(), db.transaction.count({ where: { status: "PENDING" } }),
      db.transaction.count({ where: { status: "APPROVED" } }), db.transaction.count({ where: { status: "REJECTED" } }),
      db.transaction.aggregate({ where: { status: "APPROVED" }, _sum: { amountGb: true } }),
    ]);
    return { users, provisionedUsers, pendingTopUps, completedTopUps, rejectedTopUps, completedTrafficGB: completedTraffic._sum.amountGb ?? 0 };
  }

  /** Work waiting for an operator: transactions and Binance payments in review, and provider writes no check can settle. */
  async function reviews() {
    const [transactions, binancePayments, providerWrites] = await Promise.all([
      db.transaction.count({ where: { status: "REVIEW_REQUIRED" } }),
      db.binancePayment.count({ where: { status: { in: ["PROOF_REQUIRED", "REVIEW_REQUIRED"] } } }),
      db.providerAction.count({ where: { status: "UNKNOWN", nextCheckAt: null } }),
    ]);
    return { transactions, binancePayments, providerWrites };
  }

  /**
   * The transactions counted in reviews(), most recently changed first, for the Telegram Pending list. A Binance order
   * held for its payment is among them: proof, a failed match, and a late match all put its transaction in review.
   */
  async function reviewQueue(limit: number) {
    const where = { status: "REVIEW_REQUIRED" as const };
    const [total, transactions] = await Promise.all([
      db.transaction.count({ where }),
      db.transaction.findMany({ where, include: CARD_INCLUDE, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: limit }),
    ]);
    return { total, transactions };
  }

  return { resellerBalance, totals, reviews, reviewQueue };
}

export type Overview = ReturnType<typeof createOverview>;
