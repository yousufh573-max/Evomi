import type { Response } from "express";
import type { EvomiClient } from "../../src/provider/evomi-client.ts";
import type { AppDeps } from "../../src/deps.ts";
import { loadConfig } from "../../src/config.ts";
import { hashPassword } from "../../src/auth/password-hash.ts";
import { hashToken } from "../../src/auth/session.ts";
import { encryptProxyKey } from "../../src/secrets.ts";
import type { Customer } from "../../src/provider/evomi-types.ts";
import { asPrisma, createFakeDb, type FakeDb } from "./fake-db.ts";

export const testEncryptionKey = "0123456789abcdef".repeat(4);

export function envelope<T>(data: T, status = 200) {
  return { status, message: "", timestamp: 1_700_000_000_000, data };
}

export function customer(overrides: Partial<Customer> = {}, residential: { balance?: number; proxy_key?: string } = { balance: 1000, proxy_key: "provider-proxy-key" }): Customer {
  return {
    email: "customer@example.com", username: "customer",
    created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
    products: { residential }, ...overrides,
  };
}

export const residentialSettings = {
  countries: { US: "United States", DE: "Germany" },
  cities: { data: [{ id: "new.york", name: "New York", country_code: "US" }, { id: "berlin", name: "Berlin", country_code: "DE" }] },
  regions: { data: [{ id: "western.cape", name: "Western Cape" }] },
  isp: { comcast: { label: "Comcast", countries: ["US"] }, telekom: { label: "Deutsche Telekom", countries: ["DE"] } },
  asn: ["7922"], maxmindIsp: {}, maxmindAsn: [],
  continents: { europe: { name: "Europe", countries: { DE: "Germany" } }, "north.america": { name: "North America", countries: { US: "United States" } } },
};

export type FakeEvomi = EvomiClient & { calls: Array<{ method: string; args: unknown[] }> };

// Records every call; individual methods can be replaced per test.
export function fakeEvomi(overrides: Partial<EvomiClient> = {}): FakeEvomi {
  const calls: FakeEvomi["calls"] = [];
  const base: EvomiClient = {
    async getAccount() { return envelope({ username: "reseller", created_at: "", updated_at: "", products: {} }); },
    async getResidentialProxySettings() { return { data: residentialSettings, meta: { fetchedAt: 1_700_000_000_000, cached: false } }; },
    async listCustomers() { return envelope([] as Customer[]); },
    async getCustomer(username) { return envelope(customer({ username })); },
    async createCustomer(username, email) { return envelope(customer({ username, email }), 201); },
    async getUsage() { return envelope({ products: [] }); },
    async changeBalance(username, _product, action, balance) { return envelope(customer({ username }, { balance: action === "remove" ? Math.max(0, 1000 - balance) : 1000 + balance, proxy_key: "provider-proxy-key" })); },
    async resetResidentialKey(username) { return envelope(customer({ username }, { balance: 1000, proxy_key: "rotated-proxy-key" })); },
  };
  // Methods can be replaced mid-test (`fake.getCustomer = ...`); every call is still recorded.
  const implementations: Record<string, (...args: unknown[]) => Promise<unknown>> = { ...base, ...overrides } as never;
  const recorded = Object.fromEntries(Object.keys(base).map((method) => [method, async (...args: unknown[]) => {
    calls.push({ method, args });
    return implementations[method](...args);
  }]));
  return new Proxy({ calls } as FakeEvomi, {
    get(target, property) {
      return typeof property === "string" && property in recorded ? recorded[property] : Reflect.get(target, property);
    },
    set(target, property, value) {
      if (typeof property === "string" && property in recorded) implementations[property] = value;
      else Reflect.set(target, property, value);
      return true;
    },
  });
}

export function testClock(start = "2026-10-18T12:00:00.000Z") {
  let current = new Date(start).getTime();
  const now = () => new Date(current);
  return Object.assign(now, { advance(ms: number) { current += ms; } });
}

export type TestContext = { deps: AppDeps; db: FakeDb; evomi: FakeEvomi; clock: ReturnType<typeof testClock> };

export function testDeps(options: { env?: NodeJS.ProcessEnv; evomi?: Partial<EvomiClient>; fetch?: typeof fetch } = {}): TestContext {
  const clock = testClock();
  const db = createFakeDb(clock);
  const evomi = fakeEvomi(options.evomi);
  const env: NodeJS.ProcessEnv = { NODE_ENV: "test", PROXY_KEY_ENCRYPTION_KEY: testEncryptionKey, PROXY_HOST: "gw.example.test", EVOMI_WRITES_ENABLED: "true", EVOMI_BALANCE_UNIT_CONFIRMED: "true", ...options.env };
  const deps: AppDeps = {
    db: asPrisma(db), evomi, config: loadConfig(env), env, now: clock,
    fetch: options.fetch ?? (async () => { throw new Error("Unexpected fetch in test."); }),
  };
  return { deps, db, evomi, clock };
}

// Bcrypt at cost 12 is slow, so every seeded account shares one precomputed hash.
export const testPassword = "correct horse battery";
const passwordHash = await hashPassword(testPassword);

export function seedUser(db: FakeDb, data: { email?: string; role?: "USER" | "ADMIN"; fullName?: string } = {}) {
  return db.seed("user", { email: data.email ?? `user-${Math.random().toString(16).slice(2, 10)}@example.com`, passwordHash, fullName: data.fullName ?? "Test User", role: data.role ?? "USER" });
}

/** Creates a live session and returns the cookie header for it. */
export function seedSession(context: TestContext, userId: string, token = `token-${userId}`) {
  context.db.seed("session", { userId, tokenHash: hashToken(token), expiresAt: new Date(context.clock().getTime() + 3_600_000) });
  return `${context.deps.config.cookieName}=${token}`;
}

export function seedProvisioned(context: TestContext, userId: string, data: { username?: string; residentialMb?: number; lastSyncAt?: Date | null; proxyKey?: string } = {}) {
  return context.db.seed("providerAccount", {
    userId, username: data.username ?? `op_${String(userId).slice(0, 18)}`,
    proxyKey: encryptProxyKey(data.proxyKey ?? "provider-proxy-key", testEncryptionKey),
    residentialMb: data.residentialMb ?? 1000, lastSyncAt: data.lastSyncAt === undefined ? null : data.lastSyncAt,
  });
}

/** Minimal Express response that records headers for unit tests of session helpers. */
export function headerRecorder() {
  const headers: Record<string, string> = {};
  return { headers, response: { setHeader(name: string, value: string) { headers[name.toLowerCase()] = value; } } as unknown as Response };
}
