import type {
  Customer,
  EvomiEnvelope,
  ProxySettings,
  ResellerAccount,
  ResidentialProxySettingsResponse,
  UsageData,
} from "./evomi-types.ts";
import {
  validateAccount,
  validateCustomer,
  validateCustomers,
  validateEnvelope,
  validateProxySettings,
  validateUsage,
} from "./evomi-schema.ts";

import { EvomiError } from "./evomi-error.ts";
import { createEvomiScheduler, type EvomiScheduler, type RequestPriority } from "./evomi-scheduler.ts";

export { EvomiError, type EvomiErrorCode } from "./evomi-error.ts";

type RequestOptions<T> = {
  method?: "GET" | "POST" | "PUT";
  /** Overrides the default (reads after writes) for a read that a write is waiting on. */
  priority?: RequestPriority;
  body?: Record<string, unknown>;
  query?: Record<string, string>;
  maxResponseSize?: number;
  validate: (value: unknown) => T;
};

export type BalanceAction = "add" | "remove";
export type BalanceProduct = "residential";

const defaultMaxResponseSize = 1024 * 1024;
const proxySettingsMaxResponseSize = 10 * 1024 * 1024;
const proxySettingsTtlMs = 15 * 60 * 1000;

export interface EvomiClientConfig {
  apiBaseUrl: string;
  resellerKey: string;
}

async function readLimitedJson(response: Response, maxResponseSize: number): Promise<unknown> {
  const declaredLength = Number.parseInt(response.headers.get("content-length") ?? "", 10);
  if (Number.isFinite(declaredLength) && declaredLength > maxResponseSize) {
    await response.body?.cancel();
    throw new EvomiError("Evomi returned a response that was too large.", 502, "EVOMI_RESPONSE_TOO_LARGE");
  }

  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxResponseSize) {
      await reader.cancel();
      throw new EvomiError("Evomi returned a response that was too large.", 502, "EVOMI_RESPONSE_TOO_LARGE");
    }
    chunks.push(value);
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw new EvomiError("Evomi returned invalid JSON.", 502, "EVOMI_INVALID_RESPONSE");
  }
}

/** The error for a non-2xx answer, decided by its status alone. */
function statusError(response: Response) {
  if (response.status === 401 || response.status === 403) {
    // The reseller key is wrong, revoked, or lacks access: a configuration fault, not an outage.
    return new EvomiError("Evomi rejected the reseller API key.", 503, "EVOMI_AUTH_REJECTED", undefined, response.status);
  }
  const rateLimited = response.status === 429;
  return new EvomiError(
    rateLimited ? "Evomi rate limit exceeded." : "Evomi rejected the upstream request.",
    rateLimited ? 429 : 502,
    rateLimited ? "EVOMI_RATE_LIMITED" : "EVOMI_UPSTREAM_ERROR",
    response.headers.get("retry-after") ?? undefined,
    response.status,
  );
}

async function request<T>(clientConfig: EvomiClientConfig, path: string, options: RequestOptions<T>): Promise<EvomiEnvelope<T>> {
  if (!clientConfig.resellerKey) {
    throw new EvomiError("EVOMI_RESELLER_KEY is not configured.", 503, "EVOMI_NOT_CONFIGURED");
  }

  const url = new URL(path, clientConfig.apiBaseUrl);
  for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, value);

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-API-KEY": clientConfig.resellerKey,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(15_000),
      // A redirect would resend the reseller key (and a write body) to wherever it points; the API never needs one.
      redirect: "error",
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new EvomiError(
      timedOut ? "Evomi did not respond within 15 seconds." : "Could not reach the Evomi API.",
      502,
      timedOut ? "EVOMI_TIMEOUT" : "EVOMI_UNREACHABLE",
    );
  }

  // The status decides an error, whatever the body holds: a gateway's HTML 429 must still start the shared cooldown.
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw statusError(response);
  }

  let payload: unknown;
  try {
    payload = await readLimitedJson(response, options.maxResponseSize ?? defaultMaxResponseSize);
  } catch (error) {
    if (error instanceof EvomiError) throw error;
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new EvomiError(
      timedOut ? "Evomi did not respond within 15 seconds." : "Could not read the Evomi response.",
      502,
      timedOut ? "EVOMI_TIMEOUT" : "EVOMI_UNREACHABLE",
    );
  }
  try {
    const envelope = validateEnvelope(payload, options.validate);
    if (envelope.status < 200 || envelope.status >= 300) {
      throw new TypeError("response.status must indicate success.");
    }
    return envelope;
  } catch (error) {
    if (error instanceof EvomiError) throw error;
    throw new EvomiError("Evomi returned an unexpected response.", 502, "EVOMI_INVALID_RESPONSE");
  }
}

export type EvomiClientOptions = { scheduler?: EvomiScheduler };

export function createEvomiClient(clientConfig: EvomiClientConfig, options: EvomiClientOptions = {}): {
  getAccount(): Promise<EvomiEnvelope<ResellerAccount>>;
  getResidentialProxySettings(): Promise<ResidentialProxySettingsResponse>;
  listCustomers(): Promise<EvomiEnvelope<Customer[]>>;
  getCustomer(username: string, options?: { forWrite?: boolean }): Promise<EvomiEnvelope<Customer>>;
  createCustomer(username: string, email: string): Promise<EvomiEnvelope<Customer>>;
  getUsage(username: string, duration: string, granularity: string): Promise<EvomiEnvelope<UsageData>>;
  changeBalance(username: string, product: BalanceProduct, action: BalanceAction, balance: number): Promise<EvomiEnvelope<Customer>>;
  resetResidentialKey(username: string): Promise<EvomiEnvelope<Customer>>;
} {
  const scheduler = options.scheduler ?? createEvomiScheduler();
  // Every call goes through the scheduler; anything but GET changes provider state and goes first.
  const call = <T>(path: string, requestOptions: RequestOptions<T>) =>
    scheduler.schedule(requestOptions.priority ?? ((requestOptions.method ?? "GET") === "GET" ? "read" : "write"), () => request(clientConfig, path, requestOptions));

  let proxySettingsCache: { envelope: EvomiEnvelope<ProxySettings>; expiresAt: number } | undefined;
  let proxySettingsRequest: Promise<EvomiEnvelope<ProxySettings>> | undefined;

  async function fetchProxySettings(): Promise<EvomiEnvelope<ProxySettings>> {
    return call("/v2/reseller/proxy_settings_v2", {
      maxResponseSize: proxySettingsMaxResponseSize,
      validate: validateProxySettings,
    });
  }

  return {
    async getAccount(): Promise<EvomiEnvelope<ResellerAccount>> {
      const response = await call("/v2/reseller/my_info", { validate: validateAccount });
      const { apikey: _secret, ...account } = response.data;
      return { ...response, data: account };
    },

    async getResidentialProxySettings(): Promise<ResidentialProxySettingsResponse> {
      const now = Date.now();
      if (proxySettingsCache && proxySettingsCache.expiresAt > now) {
        return { data: proxySettingsCache.envelope.data.residential, meta: { fetchedAt: proxySettingsCache.envelope.timestamp, cached: true } };
      }

      proxySettingsRequest ??= fetchProxySettings().finally(() => {
        proxySettingsRequest = undefined;
      });
      const envelope = await proxySettingsRequest;
      proxySettingsCache = { envelope, expiresAt: Date.now() + proxySettingsTtlMs };
      return { data: envelope.data.residential, meta: { fetchedAt: envelope.timestamp, cached: false } };
    },

    listCustomers(): Promise<EvomiEnvelope<Customer[]>> {
      return call("/v2/reseller/sub_users/view_all", { validate: validateCustomers });
    },

    // `forWrite`: the read a balance write needs first goes with the writes, so customer reads cannot hold up credits.
    getCustomer(username: string, { forWrite = false }: { forWrite?: boolean } = {}): Promise<EvomiEnvelope<Customer>> {
      return call("/v2/reseller/sub_users/view_single", { query: { username }, validate: validateCustomer, priority: forWrite ? "write" : undefined });
    },

    createCustomer(username: string, email: string): Promise<EvomiEnvelope<Customer>> {
      return call("/v2/reseller/sub_users/create", {
        method: "PUT",
        body: { username, email },
        validate: validateCustomer,
      });
    },

    getUsage(username: string, duration: string, granularity: string): Promise<EvomiEnvelope<UsageData>> {
      return call("/v2/reseller/sub_users/view_txs", {
        query: { username, duration, granularity },
        validate: validateUsage,
      });
    },

    changeBalance(username: string, _product: BalanceProduct, action: BalanceAction, balance: number): Promise<EvomiEnvelope<Customer>> {
      const verb = action === "add" ? "give" : "take";
      return call(`/v2/reseller/sub_users/${verb}_rp_balance`, {
        method: "POST",
        body: { username, balance },
        validate: validateCustomer,
      });
    },

    /** Issues a new residential proxy key; the old key stops working. Callers journal it first. */
    resetResidentialKey(username: string): Promise<EvomiEnvelope<Customer>> {
      return call("/v2/reseller/sub_users/reset_rp_auth_key", { method: "POST", body: { username }, validate: validateCustomer });
    },
  };
}

export type EvomiClient = ReturnType<typeof createEvomiClient>;
