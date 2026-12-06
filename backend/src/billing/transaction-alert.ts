import type { AppDeps } from "../deps.ts";
import { alertCard, alertTime, alertUser } from "../platform/notifications.ts";
import { maskCdkCode } from "./cdk-codes.ts";
import { failureReason } from "./failures.ts";

const METHOD_NAMES: Record<string, string> = { CDK: "CDK redemption", BINANCE_PAY: "Binance Pay", manual: "Manual top-up" };

/** What a transaction card reads; load it with `CARD_INCLUDE`. */
export const CARD_INCLUDE = {
  user: { select: { email: true, fullName: true } }, cdkCode: { select: { codeSuffix: true } },
  binancePayment: { select: { providerTransactionId: true, paidAmount: true, reviewReason: true, proofType: true, proofTransactionId: true } },
} as const;

type CardRow = {
  id: string; method: string; amountGb: number; status: string; failureCategory: string | null; approvedAt: Date | null;
  user: { email: string; fullName: string | null }; cdkCode: { codeSuffix: string } | null;
  binancePayment: { providerTransactionId: string | null; paidAmount: string | null; reviewReason: string | null; proofType: string | null; proofTransactionId: string | null } | null;
};

const headlines = { credited: "✅ Traffic added successfully", review: "⚠️ Transaction needs review" };

/**
 * One transaction as a card: how it was paid, who, how much, and the payment's own reference (the masked code or the
 * Binance transaction). `at` is when it completed or stopped. Shared by the alerts and the Telegram Pending list.
 */
export function transactionCard(row: CardRow, outcome: "credited" | "review", at: Date) {
  // A Binance order held for its payment (not its credit) has no failure category; its payment says why and holds the proof.
  const held = outcome === "review" && row.failureCategory === null && row.binancePayment?.reviewReason ? row.binancePayment : null;
  return alertCard(headlines[outcome], [
    ["Method", METHOD_NAMES[row.method] ?? row.method],
    ["User", alertUser(row.user)],
    ["Change", `+${row.amountGb} GB`],
    ["Code", row.cdkCode ? maskCdkCode(row.cdkCode.codeSuffix) : null],
    ["Binance transaction", row.binancePayment?.providerTransactionId],
    ["Paid", row.binancePayment?.paidAmount ? `${row.binancePayment.paidAmount} USDT` : null],
    ["Proof", held ? (held.proofType === "SCREENSHOT" ? "Screenshot" : held.proofTransactionId ?? "not provided") : null],
    ["Reason", outcome === "review" ? held?.reviewReason ?? failureReason(row.status, row.failureCategory) : null],
    ["Transaction ID", row.id],
    outcome === "credited" ? ["Completed", alertTime(row.approvedAt ?? at)] : ["Stopped", alertTime(at)],
  ]);
}

/** The operator alert for a transaction, built only when alerts are on. */
export function transactionAlert(deps: Pick<AppDeps, "db" | "now">, transactionId: string, outcome: "credited" | "review") {
  return async () => {
    const row = await deps.db.transaction.findUnique({ where: { id: transactionId }, include: CARD_INCLUDE });
    return row ? transactionCard(row, outcome, deps.now()) : alertCard(headlines[outcome], [["Transaction ID", transactionId]]);
  };
}
