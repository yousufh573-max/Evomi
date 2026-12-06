// Decisions the operator console makes before calling the server: which corrections a payment allows, which
// Binance actions apply, and how traffic changes are checked. The server enforces all of it again.
import { HttpError } from './http.ts';
import type { Tx, TxStatus } from './adminTypes.ts';

export type CorrectionTarget = Extract<TxStatus, 'completed' | 'failed' | 'rejected' | 'cancelled'>;
export type ProviderOutcome = 'UNCHANGED' | 'APPLIED' | 'NOT_APPLIED';

/** The statuses an investigated payment may be set to; the backend accepts exactly these. */
export const CORRECTION_TARGETS: readonly CorrectionTarget[] = ['completed', 'failed', 'rejected', 'cancelled'];
// Only payments stuck in these states can be corrected; the rest are still moving on their own.
const CORRECTABLE_FROM: readonly TxStatus[] = ['review_required', 'failed', 'processing'];

export function correctionTargets(tx: Tx): CorrectionTarget[] {
  if (tx.paymentMethod === 'BINANCE_PAY') {
    // Until its payment is confirmed, a Binance order is decided in the payment review instead.
    return tx.binancePayment?.status === 'PAID' && tx.status !== 'processing' ? [...CORRECTION_TARGETS] : [];
  }
  // A redeemed code may go back to failed (for a retry) only when nothing was ever sent to the provider.
  if (tx.paymentMethod === 'CDK') return ['completed', 'cancelled', ...(tx.providerActions?.length ? [] : ['failed' as const])];
  return [...CORRECTION_TARGETS];
}

export function canCorrect(tx: Tx): boolean {
  if (tx.paymentMethod === 'CDK') return tx.redeemedCdk?.status === 'REVIEW_REQUIRED';
  return CORRECTABLE_FROM.includes(tx.status) && correctionTargets(tx).length > 0;
}

/** The status a correction form opens with. */
export function firstTarget(tx: Tx): CorrectionTarget {
  const targets = correctionTargets(tx);
  if ((targets as TxStatus[]).includes(tx.status)) return tx.status as CorrectionTarget;
  return targets.includes('failed') ? 'failed' : targets[0] ?? 'completed';
}

export const hasOpenWrite = (tx: Tx) => Boolean(tx.providerActions?.some((write) => write.status === 'PENDING' || write.status === 'UNKNOWN'));

/** With a write still unresolved, the correction must say what happened to it; it follows the target status. */
export const providerOutcomeFor = (tx: Tx, target: CorrectionTarget): ProviderOutcome =>
  !hasOpenWrite(tx) ? 'UNCHANGED' : target === 'completed' ? 'APPLIED' : 'NOT_APPLIED';

/** Retrying is safe only when the failed attempt never reached the provider. */
export const canRetryProvider = (tx: Tx) => tx.status === 'failed' && !hasOpenWrite(tx);

export const needsReview = (tx: Tx) =>
  tx.status === 'review_required' || tx.binancePayment?.status === 'REVIEW_REQUIRED' || tx.redeemedCdk?.status === 'REVIEW_REQUIRED';

/** Which Binance review actions apply to this payment right now. */
export function binanceActions(tx: Tx) {
  const payment = tx.binancePayment;
  if (!payment) return { decide: false, recheck: false, reject: false, fulfil: false, claimed: false };
  const unpaid = payment.status !== 'PAID';
  const decide = unpaid && tx.status !== 'processing';
  return {
    decide,
    recheck: decide && payment.status === 'REVIEW_REQUIRED',
    reject: decide && payment.status !== 'REJECTED' && tx.status !== 'completed',
    // Paid but never delivered (no write was sent): the credit can be tried again.
    fulfil: !unpaid && (tx.status === 'failed' || (tx.status === 'review_required' && !tx.providerActions?.length)),
    // Another worker holds this order; decisions wait until it finishes.
    claimed: unpaid && tx.status === 'processing',
  };
}

export const BINANCE_TX_ID = /^[A-Za-z0-9_-]{6,128}$/u;

/** Highest amount (GB) a traffic change may use: 100 to add, or what the customer has left (whole GB) to remove. */
export const trafficCeiling = (direction: 'add' | 'remove', balanceGB: number) =>
  direction === 'add' ? 100 : Math.max(0, Math.min(100, Math.floor(balanceGB)));

/** A fresh key per submitted change; the server refuses to apply the same key twice. */
export const trafficKey = (userId: string, unique: string) => `console:${userId}:${unique}`;

/** Signed out, expired or not an operator: the console returns to its sign-in form. */
export function sessionLost(error: unknown): boolean {
  if (error instanceof HttpError) return error.status === 401 || error.status === 403;
  return false;
}

/** USDT amounts arrive in thousandths. */
export function usdtFromMills(mills: number): string {
  const whole = Math.floor(mills / 1000);
  const fraction = String(mills % 1000).padStart(3, '0').replace(/0+$/u, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
}

export const usdFromCents = (cents: number) => `$${(cents / 100).toFixed(2)}`;

const METHODS: Record<string, string> = {
  CDK: 'Recharge code',
  ADMIN_MANUAL: 'Operator adjustment',
  MANUAL: 'Manual request',
  BINANCE_PAY: 'Binance Pay',
};
export const methodLabel = (method: string) => METHODS[method] ?? method.replace(/_/gu, ' ').toLowerCase();

export const reference = (tx: Pick<Tx, 'id' | 'cdkRedemptionKey' | 'proofReference'>) => tx.cdkRedemptionKey || tx.proofReference || tx.id;

const STAGE: Record<TxStatus, string> = {
  waiting_payment: 'Waiting for payment',
  processing: 'Adding traffic',
  review_required: 'Needs review',
  completed: 'Completed',
  cancelled: 'Cancelled',
  failed: 'Failed',
  rejected: 'Rejected',
};
export const stageLabel = (status: TxStatus) => STAGE[status];

/** Words for a SCREAMING_CASE value: "REVIEW_REQUIRED" → "Review required". */
export const plainWords = (value: string) => {
  const words = value.replace(/_/gu, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};
