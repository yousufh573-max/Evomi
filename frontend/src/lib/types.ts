export interface User {
  id: string;
  email: string;
  fullName?: string;
  createdAt?: string;
  role?: 'USER' | 'ADMIN';
}

export interface ProxyCredentials {
  host: string;
  httpsHost?: string | null;
  portHttp: number;
  portHttps?: number;
  portSocks5: number;
  username: string;
  password?: string; // Decrypted
}

export interface ProxyCredentialsResponse {
  hasProxyAccount: boolean;
  credentials: ProxyCredentials | null;
}

export type TransactionStatus = 'waiting_payment' | 'processing' | 'review_required' | 'completed' | 'rejected' | 'cancelled' | 'failed';
export type TransactionFailureCategory = 'ACCOUNT_PROVISIONING' | 'TRAFFIC_ALLOCATION' | 'FINALIZATION' | 'RECOVERY';

export interface Transaction {
  id: string;
  userId?: string;
  amountGB: number;
  paymentMethod: string;
  proofReference?: string;
  failureCategory?: TransactionFailureCategory | null;
  rejectionReason?: string | null;
  status: TransactionStatus;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt?: string;
  user?: User; // Joined when admin fetches pending transactions
}

export type BinancePaymentStatus = 'AWAITING_PAYMENT' | 'CHECKING' | 'PROOF_REQUIRED' | 'REVIEW_REQUIRED' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'REJECTED';
export type BinancePaymentProofType = 'TRANSACTION_ID' | 'SCREENSHOT';

export interface AppliedCoupon {
  code: string;
  discountPercent: number;
  minimumRateUsd: string;
}

export interface CouponQuote {
  amountGB: number;
  listRateUsd: string;
  listAmountUsd: string;
  discountAmountUsd: string;
  payableAmountUsd: string;
  effectiveRateUsd: string;
  coupon: AppliedCoupon;
}

export interface BinancePayment {
  id: string;
  transactionId: string;
  amountGB: number;
  rateUsd: string;
  listAmountUsd: string;
  discountAmountUsd: string;
  baseAmountUsd: string;
  effectiveRateUsd: string;
  exactAmountUsdt: string;
  coupon: AppliedCoupon | null;
  payId: string;
  status: BinancePaymentStatus;
  transactionStatus: TransactionStatus;
  failureCategory?: TransactionFailureCategory | null;
  expiresAt: string;
  checkAttempt: number;
  nextCheckAt: string | null;
  proofDeadline: string | null;
  proofType: BinancePaymentProofType | null;
  proofSubmittedAt: string | null;
  hasScreenshotProof: boolean;
  proofTransactionId: string | null;
  screenshotUploadAvailable: boolean;
  reviewReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceSettings {
  rechargeMaintenance: boolean;
  websiteMaintenance: boolean;
  updatedAt: string | null;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface TransactionPage {
  transactions: Transaction[];
  pagination: PaginationMeta;
}

export interface DashboardSummary {
  user: User;
  hasProxyAccount: boolean;
  balanceGB: number;
  /** True only when the balance may be out of date (a write is settling, or the provider could not be read). */
  cached: boolean;
  pendingTopUps: Transaction[];
  recentTransactions: Transaction[];
  lastSyncAt: string | null;
}

export interface AuthResponse {
  user: User;
}

// Residential is the only product the panel sells.
export type ProxyPoolType = 'residential';

export interface ProxyCountry {
  code: string;
  name: string;
  count: number;
}

export interface ProxyLocationOption {
  code: string;
  name: string;
  /** Display text when several places share a name, e.g. "Punjab (punjab.pk)". */
  label?: string;
  count: number;
  /** For states and regions: the countries the name belongs to (several when countries share it). */
  countries?: string[];
}

export interface ProxyLocationQuery {
  poolType?: ProxyPoolType;
  /** Required for cities; narrows states to that country and ISPs to those serving it. */
  country?: string;
}

export type GatewayUsageRange = '24h' | '7d' | '30d';
export type GatewayProxyType = 'rotating' | 'sticky';
export type GatewayProxyProtocol = 'http' | 'https' | 'socks5';
export type GatewayProxyFormat = 'host:port:user:pass' | 'user:pass@host:port';
export type GatewaySessionType = 'standard' | 'hard' | 'locked';

export interface GatewayUsagePoint {
  label: string;
  usedGB: number;
}

export interface GatewayUsageHistory {
  hasProxyAccount: boolean;
  range: GatewayUsageRange;
  granularity: 'hour' | 'day';
  balanceGB: number;
  usedGB: number;
  history: GatewayUsagePoint[];
  lastSyncAt?: string | null;
}

export interface GatewayProxyListResponse {
  proxies: string[];
}

export interface GatewayRotateResponse {
  status: string;
  /** A fresh session identifier; used as the seed for every sticky line. */
  session: string;
  message?: string;
  login?: string;
}

export interface GatewayProxyListQuery {
  quantity?: number;
  type?: GatewayProxyType;
  sessionType?: GatewaySessionType;
  protocol?: GatewayProxyProtocol;
  format?: GatewayProxyFormat;
  sessionTtl?: number;
  /** Makes sticky sessions repeatable; a new seed means new IPs. */
  seed?: string;
  countries?: string;
  regions?: string;
  cities?: string;
  isps?: string;
  asns?: string;
}
