import type { Tone } from '@/ui/Feedback';
import type { Transaction, TransactionStatus } from '@/lib/types';

const METHODS: Record<string, string> = {
  BINANCE_PAY: 'Binance Pay',
  CDK: 'Recharge code',
  ADMIN_MANUAL: 'Added by support',
  MANUAL: 'Manual payment',
};

export const methodName = (method: string) =>
  METHODS[method] ?? method.toLowerCase().replace(/_/gu, ' ').replace(/^./u, (letter) => letter.toUpperCase());

/** The customer-facing outcome; a negative support adjustment reads as reversed traffic. */
export function outcomeOf(transaction: Pick<Transaction, 'status' | 'paymentMethod' | 'amountGB'>): { label: string; tone: Tone } {
  switch (transaction.status) {
    case 'completed':
      return transaction.paymentMethod === 'ADMIN_MANUAL' && transaction.amountGB < 0 ? { label: 'Reversed', tone: 'info' } : { label: 'Completed', tone: 'ok' };
    case 'waiting_payment':
    case 'processing':
    case 'review_required':
      return { label: 'Pending', tone: 'warn' };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'neutral' };
    case 'failed':
      return { label: 'Failed', tone: 'bad' };
    default:
      return { label: 'Rejected', tone: 'bad' };
  }
}

const STAGES: Record<TransactionStatus, string> = {
  waiting_payment: 'Waiting for your payment',
  processing: 'Adding the traffic',
  review_required: 'Our team is checking it',
  completed: 'Done',
  cancelled: 'Cancelled',
  failed: 'Could not be completed',
  rejected: 'Rejected',
};

export const stageOf = (transaction: Pick<Transaction, 'status'>) => STAGES[transaction.status];

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const when = (iso: string) => DATE.format(new Date(iso));
