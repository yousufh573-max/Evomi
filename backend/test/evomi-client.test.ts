import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createEvomiClient, EvomiError } from "../src/provider/evomi-client.ts";
import { createEvomiScheduler } from "../src/provider/evomi-scheduler.ts";

const originalFetch = globalThis.fetch;
const clientConfig = { apiBaseUrl: "https://reseller.evomi.com", resellerKey: "test-key" };

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function response(data: unknown, init: ResponseInit = {}): Response {
  return new Response(typeof data === "string" ? data : JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

function customer(proxyKey = "customer-secret") {
  return {
    email: "customer@example.com",
    username: "customer",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    products: { residential: { balance: 1000, proxy_key: proxyKey } },
  };
}

function envelope<T>(data: T, status = 200) {
  return { status, message: "", timestamp: 1_700_000_000_000, data };
}

function proxySettings() {
  return {
    residential: {
      countries: { US: "United States" },
      cities: { data: [{ id: "new.york", name: "New York", country_code: "us" }] },
      regions: { data: [{ id: "new.york", name: "New York" }] },
      isp: { att: { label: "AT&T", countries: ["US"] } },
      asn: ["AS7018"],
      maxmindIsp: {},
      maxmindAsn: [],
      continents: { north_america: { name: "North America", countries: { "United States": "US" } } },
    },
  };
}

test("account responses are validated and never expose the reseller API key", async () => {
  globalThis.fetch = async (_input, init) => {
    assert.equal(new Headers(init?.headers).get("X-API-KEY"), "test-key");
    return response(envelope({
      username: "reseller",
      apikey: "must-not-leak",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      products: { residential: { balance: 5000, proxy_key: "unexpected-account-secret" } },
    }));
  };

  const result = await createEvomiClient(clientConfig).getAccount();
  assert.equal("apikey" in result.data, false);
  assert.equal("proxy_key" in (result.data.products.residential ?? {}), false);
  assert.equal(result.data.products.residential?.balance, 5000);
});

test("residential balance changes use the documented route and body", async () => {
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), "https://reseller.evomi.com/v2/reseller/sub_users/give_rp_balance");
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(String(init?.body)), { username: "customer", balance: 1000 });
    return response(envelope(customer(), 201), { status: 201 });
  };

  const result = await createEvomiClient(clientConfig).changeBalance("customer", "residential", "add", 1000);
  assert.equal(result.status, 201);
});

test("proxy settings use the v2 route, coalesce requests, and cache validated data", async () => {
  let calls = 0;
  globalThis.fetch = async (input) => {
    calls += 1;
    assert.equal(String(input), "https://reseller.evomi.com/v2/reseller/proxy_settings_v2");
    return response(envelope(proxySettings()), { headers: { "Content-Type": "application/json", "Content-Length": "1048577" } });
  };

  const client = createEvomiClient(clientConfig);
  const [first, concurrent] = await Promise.all([
    client.getResidentialProxySettings(),
    client.getResidentialProxySettings(),
  ]);
  const cached = await client.getResidentialProxySettings();

  assert.equal(calls, 1);
  assert.equal(first.data.countries.US, "United States");
  assert.equal(concurrent.meta.cached, false);
  assert.equal(cached.meta.cached, true);
});

test("usage requests encode documented query parameters", async () => {
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    assert.equal(url.pathname, "/v2/reseller/sub_users/view_txs");
    assert.equal(url.searchParams.get("username"), "customer.name");
    assert.equal(url.searchParams.get("duration"), "7d");
    assert.equal(url.searchParams.get("granularity"), "day");
    return response(envelope({ products: [] }));
  };

  await createEvomiClient(clientConfig).getUsage("customer.name", "7d", "day");
});

test("a rejected reseller key is reported as a configuration fault, not an outage", async () => {
  for (const status of [401, 403]) {
    globalThis.fetch = async () => response({ message: "Unauthorized" }, { status, headers: { "Content-Type": "application/json" } });
    await assert.rejects(
      () => createEvomiClient(clientConfig).getAccount(),
      (error) => error instanceof EvomiError
        && error.code === "EVOMI_AUTH_REJECTED"
        && error.status === 503
        && error.upstreamStatus === status,
    );
  }
});

test("other upstream failures keep the provider status for logs", async () => {
  globalThis.fetch = async () => response({ message: "Bad gateway" }, { status: 502, headers: { "Content-Type": "application/json" } });
  await assert.rejects(
    () => createEvomiClient(clientConfig).listCustomers(),
    (error) => error instanceof EvomiError && error.code === "EVOMI_UPSTREAM_ERROR" && error.upstreamStatus === 502,
  );
});

test("upstream rate-limit metadata is preserved", async () => {
  globalThis.fetch = async () => response(
    { status: 429, message: "Slow down", timestamp: 1, data: null },
    { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "30" } },
  );

  await assert.rejects(
    () => createEvomiClient(clientConfig).listCustomers(),
    (error) => error instanceof EvomiError
      && error.code === "EVOMI_RATE_LIMITED"
      && error.message === "Evomi rate limit exceeded."
      && error.status === 429
      && error.retryAfter === "30",
  );
});

test("invalid JSON and malformed success payloads fail closed", async () => {
  globalThis.fetch = async () => response("not-json");
  await assert.rejects(
    () => createEvomiClient(clientConfig).listCustomers(),
    (error) => error instanceof EvomiError && error.code === "EVOMI_INVALID_RESPONSE",
  );

  globalThis.fetch = async () => response({ status: 200, message: "", timestamp: 1, data: [{ username: "missing-fields" }] });
  await assert.rejects(
    () => createEvomiClient(clientConfig).listCustomers(),
    (error) => error instanceof EvomiError && error.code === "EVOMI_INVALID_RESPONSE",
  );
});

test("oversized responses are rejected before parsing", async () => {
  globalThis.fetch = async () => response("{}", { headers: { "Content-Type": "application/json", "Content-Length": "1048577" } });
  await assert.rejects(
    () => createEvomiClient(clientConfig).listCustomers(),
    (error) => error instanceof EvomiError && error.code === "EVOMI_RESPONSE_TOO_LARGE",
  );
});

test("a missing reseller key fails before any network request", async () => {
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return response(envelope([]));
  };

  await assert.rejects(
    () => createEvomiClient({ ...clientConfig, resellerKey: "" }).listCustomers(),
    (error) => error instanceof EvomiError && error.code === "EVOMI_NOT_CONFIGURED",
  );
  assert.equal(called, false);
});

test("network and timeout failures receive distinct normalized codes", async () => {
  globalThis.fetch = async () => {
    throw new Error("socket details that must not escape");
  };
  await assert.rejects(
    () => createEvomiClient(clientConfig).listCustomers(),
    (error) => error instanceof EvomiError
      && error.code === "EVOMI_UNREACHABLE"
      && !error.message.includes("socket"),
  );

  globalThis.fetch = async () => {
    throw new DOMException("timed out", "TimeoutError");
  };
  await assert.rejects(
    () => createEvomiClient(clientConfig).listCustomers(),
    (error) => error instanceof EvomiError && error.code === "EVOMI_TIMEOUT",
  );
});

test("concurrent calls through one client reach Evomi one at a time", async () => {
  let active = 0;
  let maxActive = 0;
  globalThis.fetch = async () => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
    return response(envelope(customer()));
  };
  const client = createEvomiClient(clientConfig, { scheduler: createEvomiScheduler({ minIntervalMs: 1 }) });
  await Promise.all([client.getCustomer("a"), client.getCustomer("b"), client.getCustomer("c")]);
  assert.equal(maxActive, 1);
});

test("an error status decides the error even with a non-JSON body, and redirects are never followed", async () => {
  let init: RequestInit | undefined;
  globalThis.fetch = async (_input, given) => {
    init = given;
    return new Response("<html>Too Many Requests</html>", { status: 429, headers: { "Content-Type": "text/html", "Retry-After": "7" } });
  };
  await assert.rejects(createEvomiClient(clientConfig).getCustomer("customer"), (error: unknown) =>
    error instanceof EvomiError && error.code === "EVOMI_RATE_LIMITED" && error.retryAfter === "7");
  assert.equal(init?.redirect, "error", "the reseller key never follows a redirect");

  globalThis.fetch = async () => new Response("", { status: 403 });
  await assert.rejects(createEvomiClient(clientConfig).getCustomer("customer"), { code: "EVOMI_AUTH_REJECTED" });
});

test("the read a balance write waits on is scheduled with the writes", async () => {
  const order: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    order.push(`${url.pathname.split("/").at(-1)}:${url.searchParams.get("username")}`);
    if (order.length === 1) await gate;
    return response(envelope(customer()));
  };
  const client = createEvomiClient(clientConfig, { scheduler: createEvomiScheduler({ minIntervalMs: 0 }) });
  const first = client.getCustomer("first");
  const read = client.getCustomer("reader");
  const forWrite = client.getCustomer("writer", { forWrite: true });
  release();
  await Promise.all([first, read, forWrite]);
  assert.deepEqual(order, ["view_single:first", "view_single:writer", "view_single:reader"]);
});
