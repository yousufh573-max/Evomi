// What the operator API returns. Shapes follow backend/src/admin/*; nothing here carries a credential except the
// one-time proxy key in ProxyKeyResetResult, which the console shows once and never stores.
import type { PaginationMeta } from './types';

export type { PaginationMeta as Page };
export type TxStatus = 'waiting_payment' | 'processing' | 'review_required' | 'completed' | 'rejected' | 'cancelled' | 'failed';
export type BinanceStatus = 'AWAITING_PAYMENT' | 'CHECKING' | 'PROOF_REQUIRED' | 'REVIEW_REQUIRED' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'REJECTED';
export type CdkStatus = 'ACTIVE' | 'PROCESSING' | 'RESOLVING' | 'REDEEMED' | 'DISABLED' | 'REVIEW_REQUIRED' | 'EXPIRED';
export type CouponStatus = 'ACTIVE' | 'SCHEDULED' | 'EXHAUSTED' | 'EXPIRED' | 'DISABLED';
export type WriteOutcome = 'PENDING' | 'UNKNOWN' | 'APPLIED' | 'NOT_APPLIED';
export type TrafficDirection = 'add' | 'remove';
export type LogLevel = 'error' | 'warn';

export interface PersonRef {
  id?: string;
  email?: string;
  fullName?: string;
}

export interface ProxyAccount {
  id: string;
  providerId: string | null;
  username: string;
  trafficBalanceGB: number;
  lastSyncAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderWrite {
  id: string;
  action: string;
  status: string;
  amountGB?: number | null;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
  reconciliationJob?: {
    status: string;
    attemptCount: number;
    nextRunAt: string | null;
    lastOutcome?: string | null;
    lastError?: string | null;
    completedAt?: string | null;
  } | null;
}

export interface BinanceRecord {
  id: string;
  status: BinanceStatus;
  listAmountCents: number;
  baseAmountCents: number;
  discountAmountCents: number;
  expectedAmountMills: number;
  couponCodeSnapshot?: string | null;
  couponDiscountPercent?: number | null;
  couponMinimumRateCents?: number | null;
  paidAmount?: string | null;
  providerTransactionId?: string | null;
  expiresAt: string;
  checkAttempt: number;
  nextCheckAt?: string | null;
  proofDeadline?: string | null;
  proofType?: 'TRANSACTION_ID' | 'SCREENSHOT' | null;
  proofTransactionId?: string | null;
  proofSubmittedAt?: string | null;
  reviewReason?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
}

export interface Tx {
  id: string;
  userId: string;
  amountGB: number;
  paymentMethod: string;
  status: TxStatus;
  proofReference?: string | null;
  cdkRedemptionKey?: string | null;
  adminNotes?: string | null;
  failureCategory?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  user?: PersonRef;
  providerActions?: ProviderWrite[];
  redeemedCdk?: { id: string; status: CdkStatus } | null;
  binancePayment?: BinanceRecord | null;
}

export interface Customer {
  id: string;
  email: string;
  fullName: string;
  createdAt: string;
  subUser: ProxyAccount | null;
  transactionCount: number;
}

export interface KeyResetState {
  providerActionId: string;
  status: 'PENDING' | 'RETRYABLE' | 'SUCCESS' | 'FAILED' | 'SKIPPED' | 'UNCERTAIN';
  updatedAt: string;
  retryAfter: string | null;
}

export interface CustomerDetail extends Omit<Customer, 'transactionCount'> {
  updatedAt: string;
  provisioningAction: ProviderWrite | null;
  proxyPasswordReset: KeyResetState | null;
  transactions: Tx[];
}

export type ProxyKeyResetResult =
  | { success: true; status: 'SUCCESS'; providerActionId: string; resetAt: string; credentials: { username: string; password: string } }
  | { success: false; status: 'UNCERTAIN'; providerActionId: string; retryAfter: string };

/** What the reconciliation check found about an uncertain balance write. */
export interface WriteEvidence {
  checkedAt?: string;
  reason?: string;
  balanceBeforeMb?: number;
  amountMb?: number;
  expectedIfAppliedMb?: number;
  currentMb?: number;
  matchesApplied?: boolean;
  matchesNotApplied?: boolean;
  note?: string;
}

export interface ReviewWrite {
  id: string;
  userId: string;
  email: string | null;
  username: string | null;
  kind: 'BALANCE_ADD' | 'BALANCE_REMOVE' | 'KEY_RESET';
  amountMb: number;
  balanceBeforeMb: number;
  balanceMb: number | null;
  status: WriteOutcome;
  checkAttempts: number;
  nextCheckAt: string | null;
  evidence: WriteEvidence | null;
  transactionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Coupon {
  id: string;
  code: string;
  label: string | null;
  discountPercent: number;
  minimumRateCents: number;
  minTrafficGB: number;
  maxTrafficGB: number;
  startsAt: string | null;
  endsAt: string | null;
  maxUses: number | null;
  perUserLimit: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  status: CouponStatus;
  usage: { reserved: number; consumed: number; released: number; counted: number; remaining: number | null };
}

export interface CouponTerms {
  code?: string;
  label?: string | null;
  discountPercent: number;
  minimumRateCents: number;
  minTrafficGB: number;
  maxTrafficGB: number;
  startsAt?: string | null;
  endsAt?: string | null;
  maxUses?: number | null;
  perUserLimit: number;
  enabled?: boolean;
}

export interface CouponUse {
  id: string;
  status: 'RESERVED' | 'CONSUMED' | 'RELEASED';
  reservedAt: string;
  consumedAt: string | null;
  releasedAt: string | null;
  user: PersonRef;
  binancePayment: {
    id: string;
    transactionId: string;
    listAmountCents: number;
    discountAmountCents: number;
    baseAmountCents: number;
    expectedAmountMills: number | null;
    /** The payment's status, or its transaction's status before payment records existed. */
    status: string;
    createdAt: string;
  };
}

export interface RechargeCode {
  id: string;
  code: string;
  status: CdkStatus;
  amountGB: number;
  batchId: string;
  batchLabel: string | null;
  expiresAt: string | null;
  createdAt: string;
  redeemer: PersonRef | null;
  redeemedAt: string | null;
  reviewReason: string | null;
  providerStatus: string | null;
  providerAction: { id: string; status: string; errorMessage: string | null; createdAt: string; updatedAt: string } | null;
  transaction: { id: string; status: TxStatus; failureCategory: string | null; adminNotes: string | null; approvedAt: string | null } | null;
  canReveal: boolean;
}

export interface CodeBatch {
  id: string;
  label: string | null;
  amountGB: number;
  expiresAt: string | null;
  createdAt: string;
  activeCodeCount: number;
}

export interface OverviewData {
  totals: { users: number; provisionedUsers: number; pendingTopUps: number; completedTopUps: number; rejectedTopUps: number; completedTrafficGB: number };
  /** Residential reseller balance in GB; null when the provider could not be read. */
  resellerBalance: { balance: number } | null;
  recentTransactions: Tx[];
}

export interface SignInActivity {
  id: string;
  userId: string | null;
  emailFingerprint: string;
  event: 'REGISTER' | 'LOGIN';
  outcome: 'SUCCESS' | 'INVALID_CREDENTIALS' | 'RATE_LIMITED' | 'ROLE_DENIED';
  surface: 'CUSTOMER' | 'ADMIN';
  ipAddress: string;
  userAgent: string | null;
  timezone: string | null;
  createdAt: string;
  user: PersonRef | null;
}

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  source: string;
  message: string;
  requestId?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  errorName?: string;
}

export interface Maintenance {
  rechargeMaintenance: boolean;
  websiteMaintenance: boolean;
  updatedAt: string | null;
}

export interface BinanceConfig {
  enabled: boolean;
  payId: string;
  apiCredentialsConfigured: boolean;
  updatedAt: string | null;
}

export interface Operator {
  email: string;
  fullName?: string;
  role: 'USER' | 'ADMIN';
}
