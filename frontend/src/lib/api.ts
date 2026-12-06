// Customer-side API: one entry per backend route the site and the customer app use.
// Paths stay literal strings (the backend contract test reads them from this file).
import { call, query } from './http';
import type {
  AuthResponse,
  BinancePayment,
  CouponQuote,
  DashboardSummary,
  GatewayProxyListQuery,
  GatewayProxyListResponse,
  GatewayRotateResponse,
  GatewayUsageHistory,
  GatewayUsageRange,
  MaintenanceSettings,
  ProxyCountry,
  ProxyCredentialsResponse,
  ProxyLocationOption,
  ProxyLocationQuery,
  ProxyPoolType,
  TransactionPage,
  User,
} from './types';

export { HttpError as ApiError } from './http';

interface Signal {
  signal?: AbortSignal;
}

export type CdkRedemptionResult =
  | { creditedGB: number; transactionId: string; provisionedProxyAccount: boolean }
  | { transactionId: string; status: 'processing'; stage: 'queued' | 'processing'; message: string }
  | { transactionId: string; status: 'review_required'; stage: 'review'; failureCategory: string; message: string }
  | { transactionId: string; status: 'cancelled'; stage: 'cancelled'; message: string };

type Pool<K extends string> = { poolType: ProxyPoolType } & Record<K, ProxyLocationOption[]>;
const payment = (id: string) => encodeURIComponent(id);

const status = {
  getMaintenance: ({ signal }: Signal = {}) => call<MaintenanceSettings>('/status/maintenance', { signal }),
};

const auth = {
  register: (body: { email: string; password: string; fullName: string; turnstileToken: string; timezone?: string }, { signal }: Signal = {}) =>
    call<AuthResponse>('/auth/register', { method: 'POST', body, signal }),
  login: (body: { email: string; password: string; turnstileToken: string; timezone?: string }, { signal }: Signal = {}) =>
    call<AuthResponse>('/auth/login', { method: 'POST', body, signal }),
  changePassword: (body: { currentPassword: string; newPassword: string }, { signal }: Signal = {}) =>
    call<{ success: boolean }>('/auth/password', { method: 'POST', body, signal }),
  logoutAll: ({ signal }: Signal = {}) => call<{ success: boolean }>('/auth/logout-all', { method: 'POST', signal }),
  me: ({ signal }: Signal = {}) => call<User>('/auth/me', { signal }),
};

const user = {
  getDashboard: ({ signal }: Signal = {}) => call<DashboardSummary>('/user/dashboard', { signal }),
  getProxyCredentials: ({ signal }: Signal = {}) => call<ProxyCredentialsResponse>('/user/proxy-credentials', { signal }),
  getTransactions: (page: { page?: number; limit?: number } = {}, { signal }: Signal = {}) =>
    call<TransactionPage>(`/user/transactions${query(page)}`, { signal }),
  getGatewayUsageHistory: (range: GatewayUsageRange, { signal }: Signal = {}) =>
    call<GatewayUsageHistory>(`/user/gateway/usage-history?range=${encodeURIComponent(range)}`, { signal }),
  getGatewayProxyList: (options: GatewayProxyListQuery = {}, { signal }: Signal = {}) =>
    call<GatewayProxyListResponse>(`/user/gateway/proxy-list${query(options)}`, { signal }),
  rotateGatewayIp: ({ signal }: Signal = {}) => call<GatewayRotateResponse>('/user/gateway/rotate-ip', { method: 'POST', signal }),

  // Binance Pay checkout
  quoteBinanceTopup: (amountGB: number, couponCode: string, { signal }: Signal = {}) =>
    call<CouponQuote>('/user/topups/binance/quote', { method: 'POST', body: { amountGB, couponCode }, signal }),
  createBinanceTopup: (amountGB: number, turnstileToken: string, couponCode?: string, { signal }: Signal = {}) =>
    call<BinancePayment>('/user/topups/binance', { method: 'POST', body: { amountGB, turnstileToken, couponCode: couponCode || undefined }, signal }),
  getActiveBinanceTopup: ({ signal }: Signal = {}) => call<{ payment: BinancePayment | null }>('/user/topups/binance/active', { signal }),
  getBinanceTopup: (id: string, { signal }: Signal = {}) => call<BinancePayment>(`/user/topups/${payment(id)}/payment`, { signal }),
  markBinanceTopupPaid: (id: string, { signal }: Signal = {}) =>
    call<BinancePayment>(`/user/topups/${payment(id)}/paid`, { method: 'POST', signal }),
  cancelBinanceTopup: (id: string, { signal }: Signal = {}) =>
    call<BinancePayment>(`/user/topups/${payment(id)}/cancel`, { method: 'POST', signal }),
  submitBinanceTransactionProof: (id: string, transactionId: string, { signal }: Signal = {}) =>
    call<BinancePayment>(`/user/topups/${payment(id)}/proof/transaction`, { method: 'POST', body: { transactionId }, signal }),
  submitBinanceScreenshotProof: (id: string, screenshot: File, { signal }: Signal = {}) =>
    call<BinancePayment>(`/user/topups/${payment(id)}/proof/screenshot`, {
      method: 'POST', body: screenshot, headers: { 'Content-Type': screenshot.type }, signal,
    }),

  // Recharge codes
  redeemCdk: (code: string, turnstileToken: string, { signal }: Signal = {}) =>
    call<CdkRedemptionResult>('/user/cdks/redeem', { method: 'POST', body: { code, turnstileToken }, signal }),
  getCdkRedemption: (transactionId: string, { signal }: Signal = {}) =>
    call<CdkRedemptionResult>(`/user/cdks/redemptions/${encodeURIComponent(transactionId)}`, { signal }),
};

const proxy = {
  getCountries: (poolType: ProxyPoolType, { signal }: Signal = {}) =>
    call<{ poolType: ProxyPoolType; countries: ProxyCountry[] }>(`/proxy/countries?poolType=${encodeURIComponent(poolType)}`, { signal }),
  getCities: (place: ProxyLocationQuery, { signal }: Signal = {}) => call<Pool<'cities'>>(`/proxy/cities${query(place)}`, { signal }),
  getRegions: (place: ProxyLocationQuery, { signal }: Signal = {}) => call<Pool<'regions'>>(`/proxy/regions${query(place)}`, { signal }),
  getIsps: (place: ProxyLocationQuery, { signal }: Signal = {}) => call<Pool<'isps'>>(`/proxy/isps${query(place)}`, { signal }),
  getAsns: ({ signal }: Signal = {}) => call<Pool<'asns'>>('/proxy/asns', { signal }),
};

export const api = { status, auth, user, proxy };
