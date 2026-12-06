// Binance Pay checkout, in words and rules the billing page shows. The server decides every state; these only
// describe it and keep the customer from sending something the server would refuse.
import type { BinancePayment } from './types';

/** Payment states in which the page keeps asking the server for news. */
export function keepsChecking(payment: BinancePayment): boolean {
  if (payment.transactionStatus === 'completed') return false;
  if (payment.status === 'EXPIRED' || payment.status === 'CANCELLED' || payment.status === 'REJECTED') return false;
  // Paid but waiting on an operator: only they change it.
  return !(payment.status === 'PAID' && (payment.transactionStatus === 'failed' || payment.transactionStatus === 'review_required'));
}

/** Once the customer says they paid, the money may be on its way; only the checks can close the order. */
export const canCancel = (payment: BinancePayment) => payment.transactionStatus === 'waiting_payment' && payment.status === 'AWAITING_PAYMENT';

/** Whether the customer may put this payment aside and see the order form again. */
export const canLeave = (payment: BinancePayment) => payment.status !== 'AWAITING_PAYMENT' || payment.transactionStatus === 'completed';

/** Finished one way or another: a new order can start. */
export const isOver = (payment: BinancePayment) =>
  payment.transactionStatus === 'completed' || ['EXPIRED', 'CANCELLED', 'REJECTED'].includes(payment.status);

export type PaymentStep = 'send' | 'check' | 'done';

export function stepOf(payment: BinancePayment): PaymentStep {
  if (payment.transactionStatus === 'completed') return 'done';
  return payment.status === 'AWAITING_PAYMENT' ? 'send' : 'check';
}

export function paymentTitle(payment: BinancePayment): string {
  if (payment.transactionStatus === 'completed') return 'Your traffic is ready';
  switch (payment.status) {
    case 'REVIEW_REQUIRED': return 'Our team is checking your proof';
    case 'PROOF_REQUIRED': return 'Help us find your payment';
    case 'PAID': return 'Payment received';
    case 'CHECKING': return 'Checking for your payment';
    case 'EXPIRED': return 'This payment expired';
    case 'CANCELLED': return 'Payment cancelled';
    case 'REJECTED': return 'This payment could not be confirmed';
    default: return 'Send the payment with Binance Pay';
  }
}

export function paymentMessage(payment: BinancePayment): string {
  if (payment.transactionStatus === 'completed') return `${payment.amountGB} GB is in your account and ready to use.`;
  switch (payment.status) {
    case 'REVIEW_REQUIRED': return 'We have your proof. Our team will check it and update this order.';
    case 'PROOF_REQUIRED': return 'The automatic check could not match your payment. Send the Binance transaction ID or a screenshot before the timer runs out.';
    case 'PAID':
      return payment.transactionStatus === 'review_required' || payment.transactionStatus === 'failed'
        ? 'We have your payment. Our team is finishing the delivery and will update this order.'
        : 'We have your payment and are adding the traffic now.';
    case 'CHECKING':
      return payment.checkAttempt === 0
        ? 'The first check starts in a few seconds. If it misses, a second check follows about 20 seconds later.'
        : 'The first check did not find it yet. One last automatic check is on the way.';
    case 'EXPIRED': return 'The time to pay ran out. Start a new order if you still want traffic; contact support if you already paid.';
    case 'CANCELLED': return 'Nothing was charged on our side. You can start a new order at any time.';
    case 'REJECTED': return 'If you did pay, contact support with your Binance transaction ID and we will sort it out.';
    default: return 'Send exactly the amount below to the Pay ID, then press “I have paid”.';
  }
}

/** Whole seconds left until `iso`, never negative. */
export function secondsUntil(iso: string | null | undefined, now: number): number {
  if (!iso) return 0;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000));
}

/** mm:ss for a countdown. */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

// After the first automatic check, a second one runs about 20 seconds later.
const SECOND_CHECK_MS = 20_000;

/** When the automatic checks should be over, or null when none are scheduled. */
export function checksEndAt(payment: BinancePayment): number | null {
  if (payment.status !== 'CHECKING' || !payment.nextCheckAt) return null;
  return new Date(payment.nextCheckAt).getTime() + (payment.checkAttempt === 0 ? SECOND_CHECK_MS : 0);
}

export const PROOF_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PROOF_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const TRANSACTION_ID = /^[A-Za-z0-9_-]{6,128}$/;

/** What is wrong with the proof about to be sent, or null when it can go. */
export function proofProblem(proof: { kind: 'transaction'; id: string } | { kind: 'screenshot'; file: File | null }): string | null {
  if (proof.kind === 'transaction') return TRANSACTION_ID.test(proof.id.trim()) ? null : 'Enter the Binance transaction ID exactly as Binance shows it.';
  if (!proof.file) return 'Choose the screenshot of your payment.';
  if (!PROOF_IMAGE_TYPES.includes(proof.file.type) || proof.file.size > PROOF_IMAGE_MAX_BYTES) return 'The screenshot must be a JPEG, PNG or WebP image up to 5 MB.';
  return null;
}

/** A requested amount from the address bar, or 5 GB when it is missing or out of range. */
export function amountFromQuery(value: string | null | undefined): number {
  const amount = Number(value);
  return Number.isInteger(amount) && amount >= 1 && amount <= 100 ? amount : 5;
}
