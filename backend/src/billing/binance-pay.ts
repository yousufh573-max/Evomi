import { createHmac } from "node:crypto";
import type { AppDeps } from "../deps.ts";
import { HttpError } from "../http/errors.ts";

// Read-only client for Binance Pay history. It signs two GET endpoints and nothing else: the
// payment history that settles orders, and the key's permission list, which must show a key
// that can only read. No call here can move money.

const BINANCE_API_BASE = "https://api.binance.com";
const HISTORY_PATH = "/sapi/v1/pay/transactions";
const RESTRICTIONS_PATH = "/sapi/v1/account/apiRestrictions";
const REQUEST_TIMEOUT_MS = 10_000;
export const HISTORY_LIMIT = 100;
export const RATE_LIMIT_FALLBACK_MS = 60_000;
/** Binance and our clock can disagree by a few seconds; a payment this close to the window still counts. */
export const CLOCK_SKEW_MS = 60_000;

export type BinanceCredentials = { apiKey: string; apiSecret: string };

export type BinancePayTransaction = {
  orderType?: string;
  transactionId?: string;
  transactionTime?: number;
  amount?: string;
  currency?: string;
  receiverInfo?: { binanceId?: string | number; accountId?: string | number };
};

/** Permissions that allow anything other than reading. Any of them set to true refuses the key. */
const READ_ONLY_EXCEPTIONS = new Set(["enableReading", "enableFixReadOnly"]);

function binanceError(status: number, code: string, message: string) {
  return new HttpError(status, code, message);
}

/** A non-negative decimal string as an exact count of 10^-8 units; anything else is refused. */
export function decimalAtoms(value: unknown, precision = 8) {
  const match = /^(\d+)(?:\.(\d+))?$/u.exec(String(value));
  if (!match) throw new RangeError("Invalid decimal");
  const fraction = match[2] ?? "";
  if (fraction.length > precision && /[1-9]/u.test(fraction.slice(precision))) throw new RangeError("Unsupported precision");
  return BigInt(match[1]) * 10n ** BigInt(precision) + BigInt((fraction + "0".repeat(precision)).slice(0, precision));
}

export function formatUsdtMills(mills: number) {
  const whole = Math.floor(mills / 1000);
  const fraction = String(mills % 1000).padStart(3, "0").replace(/0+$/u, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

export function retryAfterMs(value: string | null, now: number) {
  const trimmed = value?.trim();
  if (!trimmed) return RATE_LIMIT_FALLBACK_MS;
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000);
  const date = Date.parse(trimmed);
  return Number.isFinite(date) ? Math.max(0, date - now) : RATE_LIMIT_FALLBACK_MS;
}

/**
 * True for an incoming USDT payment to our Pay ID of exactly the expected amount, made at any time. Refunds and
 * outgoing payments have other order types or negative amounts.
 */
export function paysOrder(item: BinancePayTransaction, expected: { amountUsdt: string; payId: string }) {
  if (!["PAY", "C2C"].includes(item.orderType ?? "")) return false;
  if (!item.transactionId || item.currency !== "USDT") return false;
  // The receiver's Pay ID is reported as binanceId; accountId is accepted too, since the amount must also match exactly.
  const receiver = [item.receiverInfo?.binanceId, item.receiverInfo?.accountId].map((value) => String(value ?? "").trim());
  if (!expected.payId || !receiver.includes(expected.payId.trim())) return false;
  try {
    const received = decimalAtoms(item.amount);
    return received > 0n && received === decimalAtoms(expected.amountUsdt);
  } catch {
    return false;
  }
}

/** `paysOrder`, made while the order was open: the only payment that settles an order without an operator. */
export function isMatchingPayment(item: BinancePayTransaction, expected: { amountUsdt: string; payId: string; createdAt: Date; expiresAt: Date }) {
  if (!paysOrder(item, expected)) return false;
  const time = Number(item.transactionTime);
  return Number.isSafeInteger(time)
    && time >= expected.createdAt.getTime() - CLOCK_SKEW_MS
    && time <= expected.expiresAt.getTime() + CLOCK_SKEW_MS;
}

export function createBinancePayClient(deps: Pick<AppDeps, "fetch" | "now">) {
  // After a 429 every call waits out Binance's Retry-After instead of adding to the ban.
  let coolingUntil = 0;

  async function signedGet(credentials: BinanceCredentials, path: string, params: Record<string, string>) {
    if (!credentials.apiKey || !credentials.apiSecret) throw binanceError(503, "BINANCE_NOT_CONFIGURED", "Binance API credentials are not configured.");
    const now = deps.now().getTime();
    if (now < coolingUntil) throw binanceError(503, "BINANCE_RATE_LIMITED", "Binance asked us to slow down; try again shortly.");
    const query = new URLSearchParams({ ...params, recvWindow: "5000", timestamp: String(now) });
    query.set("signature", createHmac("sha256", credentials.apiSecret).update(query.toString()).digest("hex"));
    let response: Response;
    try {
      response = await deps.fetch(`${BINANCE_API_BASE}${path}?${query.toString()}`, {
        method: "GET",
        headers: { "X-MBX-APIKEY": credentials.apiKey, Accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        // The API key header would follow a redirect to any host.
        redirect: "error",
      });
    } catch {
      throw binanceError(503, "BINANCE_UNAVAILABLE", "Binance is temporarily unavailable.");
    }
    if (response.status === 429 || response.status === 418) {
      coolingUntil = deps.now().getTime() + retryAfterMs(response.headers.get("retry-after"), deps.now().getTime());
      throw binanceError(503, "BINANCE_RATE_LIMITED", "Binance asked us to slow down; try again shortly.");
    }
    const body = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (!response.ok) {
      // Binance's own message helps the operator fix the key; it never reaches a customer.
      const detail = typeof body?.msg === "string" ? body.msg.slice(0, 200) : `HTTP ${response.status}`;
      const status = response.status === 401 || response.status === 403 || response.status === 400 ? 400 : 502;
      throw binanceError(status, "BINANCE_REJECTED", `Binance refused the request: ${detail}`);
    }
    if (!body || typeof body !== "object") throw binanceError(502, "BINANCE_INVALID_RESPONSE", "Binance returned an unreadable response.");
    return body;
  }

  /** Incoming and outgoing Pay transactions between two times, newest first, at most HISTORY_LIMIT. */
  async function payHistory(credentials: BinanceCredentials, startTime: number, endTime: number) {
    const body = await signedGet(credentials, HISTORY_PATH, { startTime: String(startTime), endTime: String(endTime), limit: String(HISTORY_LIMIT) });
    if (body.success !== true || String(body.code) !== "000000" || !Array.isArray(body.data)) {
      throw binanceError(502, "BINANCE_INVALID_RESPONSE", "Binance returned an unexpected payment history.");
    }
    return body.data as BinancePayTransaction[];
  }

  /** Refuses a key that can trade, withdraw, or transfer. Only reading is acceptable. */
  async function assertReadOnlyKey(credentials: BinanceCredentials) {
    const body = await signedGet(credentials, RESTRICTIONS_PATH, {});
    if (body.enableReading !== true) throw binanceError(400, "BINANCE_KEY_NOT_READABLE", "This Binance API key cannot read account data.");
    const writable = Object.entries(body).filter(([name, value]) => /^(enable|permits)/u.test(name) && !READ_ONLY_EXCEPTIONS.has(name) && value === true).map(([name]) => name);
    if (writable.length) {
      throw binanceError(400, "BINANCE_KEY_NOT_READ_ONLY", `Use a read-only Binance API key. This key also allows: ${writable.join(", ")}.`);
    }
  }

  /** Both checks a new key must pass before it is saved: read-only, and allowed to read Pay history. */
  async function validateCredentials(credentials: BinanceCredentials) {
    await assertReadOnlyKey(credentials);
    const now = deps.now().getTime();
    await payHistory(credentials, now - 60_000, now);
  }

  return { payHistory, assertReadOnlyKey, validateCredentials };
}

export type BinancePayClient = ReturnType<typeof createBinancePayClient>;
