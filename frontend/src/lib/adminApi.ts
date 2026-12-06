// Operator-side API. The session is the HttpOnly cookie; nothing here stores a token.
// Paths stay literal strings (the backend contract test reads them from this file).
import { call, fetchBlob, query } from './http';
import type {
  BinanceConfig, CdkStatus, CodeBatch, Coupon, CouponTerms, CouponUse, Customer, CustomerDetail, LogEntry, LogLevel, Maintenance,
  Operator, OverviewData, Page, ProxyAccount, ProxyKeyResetResult, RechargeCode, ReviewWrite, SignInActivity, TrafficDirection, Tx, TxStatus,
  WriteOutcome,
} from './adminTypes';

export * from './adminTypes';

interface Signal {
  signal?: AbortSignal;
}

const id = (value: string) => encodeURIComponent(value);
const post = <T>(path: string, body?: unknown) => call<T>(path, { method: 'POST', body });
type Ok = { success: boolean };

export interface TxFilter { page: number; limit: number; status?: TxStatus; transactionId?: string }
export interface CustomerFilter { page: number; limit: number; search?: string }
export interface CodeFilter { page: number; limit: number; status?: CdkStatus; search?: string }

export const adminApi = {
  session: {
    signIn: (body: { email: string; password: string; turnstileToken: string; timezone?: string }) =>
      // The extra header makes the server refuse non-operators and record the attempt as an operator sign-in.
      call<{ user: Operator }>('/auth/login', { method: 'POST', body, headers: { 'X-opproxy-Admin-Login': '1' } }),
    me: ({ signal }: Signal = {}) => call<Operator>('/auth/me', { signal }),
    signOut: () => post<Ok>('/auth/logout-all'),
  },

  overview: ({ signal }: Signal = {}) => call<OverviewData>('/admin/overview', { signal }),

  transactions: {
    list: (filter: TxFilter, { signal }: Signal = {}) =>
      call<{ transactions: Tx[]; pagination: Page }>(`/admin/transactions${query(filter)}`, { signal }),
    decide: (txId: string, decision: 'approve' | 'reject', adminNotes?: string) =>
      post<Ok>(`/admin/transactions/${id(txId)}/${decision}`, { adminNotes }),
    retryProvider: (txId: string, adminNotes: string) => post<Ok>(`/admin/transactions/${id(txId)}/provider-retry`, { adminNotes }),
    correct: (txId: string, body: { status: Exclude<TxStatus, 'processing'>; providerOutcome: 'UNCHANGED' | 'APPLIED' | 'NOT_APPLIED'; adminNotes: string }) =>
      post<{ success: boolean; transaction: Tx }>(`/admin/transactions/${id(txId)}/status`, body),
  },

  binance: {
    recheck: (paymentId: string) => post<Ok>(`/admin/binance-payments/${id(paymentId)}/recheck`),
    /** `overrideReason` confirms a payment Binance's history does not show as paid in full; it is audited. */
    confirm: (paymentId: string, providerTransactionId?: string, overrideReason?: string) =>
      post<{ success: boolean; fulfilment?: string }>(`/admin/binance-payments/${id(paymentId)}/confirm`, { providerTransactionId, overrideReason }),
    reject: (paymentId: string, reason: string) => post<Ok>(`/admin/binance-payments/${id(paymentId)}/reject`, { reason }),
    fulfil: (paymentId: string, adminNotes: string) => post<Ok>(`/admin/binance-payments/${id(paymentId)}/fulfill`, { adminNotes }),
    proof: (paymentId: string, { signal }: Signal = {}) => fetchBlob(`/admin/binance-payments/${id(paymentId)}/proof`, { signal }),
  },

  customers: {
    list: (filter: CustomerFilter, { signal }: Signal = {}) =>
      call<{ users: Customer[]; pagination: Page }>(`/admin/users${query(filter)}`, { signal }),
    get: (userId: string, { signal }: Signal = {}) => call<CustomerDetail>(`/admin/users/${id(userId)}`, { signal }),
    signIns: (filter: { page: number; limit: number; userId?: string }, { signal }: Signal = {}) =>
      call<{ activity: SignInActivity[]; pagination: Page }>(`/admin/auth-activity${query(filter)}`, { signal }),
    provision: (userId: string) => post<Ok>(`/admin/users/${id(userId)}/provision`),
    resolveProvisioning: (userId: string, body: { resolution: 'CONFIRM_NOT_CREATED' | 'LINK_CREATED'; adminNotes: string; providerId?: string; username?: string; password?: string }) =>
      post<{ success: boolean; retryAllowed: boolean; subUser: ProxyAccount | null }>(`/admin/users/${id(userId)}/provision/resolve`, body),
    /** Adds traffic, or takes it back (never more than the customer has left). */
    changeTraffic: (userId: string, direction: TrafficDirection, body: { amountGB: number; adminNotes: string; idempotencyKey: string }) =>
      post<{ success: boolean; balance: number }>(`/admin/users/${id(userId)}/traffic/${direction}`, body),
    resetPassword: (userId: string, password: string) => post<Ok>(`/admin/users/${id(userId)}/password/reset`, { password }),
    resetProxyKey: (userId: string, requestId: string) =>
      post<ProxyKeyResetResult>(`/admin/users/${id(userId)}/credentials/password/reset`, { requestId }),
    reconcileProxyKey: (userId: string, actionId: string) =>
      post<ProxyKeyResetResult>(`/admin/users/${id(userId)}/credentials/password/reset/${id(actionId)}/reconcile`),
  },

  writes: {
    list: (filter: { status?: WriteOutcome }, { signal }: Signal = {}) => call<ReviewWrite[]>(`/admin/provider-actions${query(filter)}`, { signal }),
    resolve: (actionId: string, outcome: 'APPLIED' | 'NOT_APPLIED', adminNotes: string) =>
      post<{ status: string; balance?: number }>(`/admin/provider-actions/${id(actionId)}/resolve`, { outcome, adminNotes }),
  },

  coupons: {
    list: (filter: { page: number; limit: number; search?: string }, { signal }: Signal = {}) =>
      call<{ coupons: Coupon[]; pagination: Page }>(`/admin/coupons${query(filter)}`, { signal }),
    create: (terms: CouponTerms) => post<{ coupon: Coupon }>('/admin/coupons', terms),
    update: (couponId: string, change: Partial<CouponTerms>) => call<{ coupon: Coupon }>(`/admin/coupons/${id(couponId)}`, { method: 'PATCH', body: change }),
    uses: (couponId: string, filter: { page: number; limit: number }, { signal }: Signal = {}) =>
      call<{ usages: CouponUse[]; pagination: Page }>(`/admin/coupons/${id(couponId)}/usages${query(filter)}`, { signal }),
  },

  codes: {
    list: (filter: CodeFilter, { signal }: Signal = {}) => call<{ codes: RechargeCode[]; pagination: Page }>(`/admin/cdks${query(filter)}`, { signal }),
    batches: (filter: { search?: string }, { signal }: Signal = {}) => call<{ batches: CodeBatch[] }>(`/admin/cdk-batches${query(filter)}`, { signal }),
    createBatch: (body: { quantity: number; amountGB: number; label?: string; expiresAt?: string }) =>
      post<{ batch: { id: string }; codes: string[]; capacityWarning: string | null }>('/admin/cdk-batches', body),
    exportBatch: (batchId: string) =>
      post<{ batch: { id: string; label: string | null; amountGB: number; expiresAt: string | null }; codes: string[] }>(`/admin/cdk-batches/${id(batchId)}/export`),
    disableBatch: (batchId: string) => post<{ success: boolean; disabledCount: number }>(`/admin/cdk-batches/${id(batchId)}/disable`),
    reveal: (codeId: string) => post<{ code: string }>(`/admin/cdks/${id(codeId)}/reveal`),
    disable: (codeId: string) => post<Ok>(`/admin/cdks/${id(codeId)}/disable`),
    resolve: (codeId: string, resolution: 'CONFIRM_APPLIED' | 'CONFIRM_NOT_APPLIED', adminNotes: string) =>
      post<Ok>(`/admin/cdks/${id(codeId)}/resolve`, { resolution, adminNotes }),
  },

  settings: {
    maintenance: ({ signal }: Signal = {}) => call<Maintenance>('/admin/settings/maintenance', { signal }),
    saveMaintenance: (body: Pick<Maintenance, 'rechargeMaintenance' | 'websiteMaintenance'>) =>
      call<Maintenance>('/admin/settings/maintenance', { method: 'PUT', body }),
    binance: ({ signal }: Signal = {}) => call<BinanceConfig>('/admin/settings/binance', { signal }),
    saveBinance: (body: { enabled: boolean; payId: string; apiKey?: string; apiSecret?: string; clearCredentials?: boolean }) =>
      call<BinanceConfig>('/admin/settings/binance', { method: 'PUT', body }),
  },

  logs: {
    dates: ({ signal }: Signal = {}) => call<{ dates: string[] }>('/admin/logs/dates', { signal }),
    entries: (filter: { date: string; limit: number; level?: LogLevel }, { signal }: Signal = {}) =>
      call<{ date: string; level: LogLevel | 'all'; entries: LogEntry[] }>(`/admin/logs${query(filter)}`, { signal }),
  },

  exports: {
    transactions: (filter: { status?: TxStatus }) => fetchBlob(`/admin/exports/transactions.csv${query(filter)}`),
    customers: () => fetchBlob('/admin/exports/users.csv'),
  },
};
