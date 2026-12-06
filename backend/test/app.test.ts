import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Prisma } from "@prisma/client";
import { EvomiError } from "../src/provider/evomi-client.ts";
import { residentialSettings, seedSession, seedUser, testDeps, type TestContext } from "./helpers/fakes.ts";
import { startApp, type TestApp } from "./helpers/http.ts";

let context: TestContext;
let app: TestApp;

before(async () => {
  context = testDeps({ env: { FRONTEND_ORIGIN: "http://app.example.test" } });
  app = await startApp(context.deps);
});
after(() => app.close());

test("health and missing routes return small, normalized responses", async () => {
  const health = await app.get("/api/health");
  assert.equal(health.status, 200);
  assert.deepEqual(health.body, { ok: true });
  const missing = await app.get("/api/does-not-exist?secret=not-logged");
  assert.equal(missing.status, 404);
  assert.equal(missing.body.code, "NOT_FOUND");
  assert.equal(typeof missing.body.requestId, "string");
  assert.equal(missing.text.includes("not-logged"), false);
});

test("bad JSON and missing CSRF header receive normalized client errors", async () => {
  const invalid = await app.post("/api/auth/register", { body: "{" });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.code, "INVALID_JSON");
  const csrf = await app.post("/api/auth/logout-all", { cookie: "opproxy_session=example", csrf: false });
  assert.equal(csrf.status, 403);
  assert.equal(csrf.body.code, "CSRF_REQUIRED");
});

test("CSRF rejection happens before any database access", async () => {
  const before = context.db.calls.length;
  for (const path of ["/api/auth/logout-all", "/api/user/gateway/rotate-ip", "/api/admin/users/x/traffic/add"]) {
    const response = await app.post(path, { cookie: "opproxy_session=example", csrf: false, body: {} });
    assert.equal(response.status, 403, path);
    assert.equal(response.body.code, "CSRF_REQUIRED");
  }
  assert.equal(context.db.calls.length, before);
});

test("registration validation fails before any user lookup or write", async () => {
  const before = context.db.calls.length;
  const response = await app.post("/api/auth/register", { body: { email: "invalid", password: "password123", fullName: "Example" } });
  assert.equal(response.status, 400);
  assert.equal(response.body.code, "INVALID_EMAIL");
  // Only the cached maintenance check may run first.
  assert.deepEqual(context.db.calls.slice(before).filter((call) => !call.startsWith("platformSettings.")), []);
});

test("security headers, request IDs, and no-store caching apply to every response", async () => {
  const response = await app.get("/api/health");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-powered-by"), null);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("x-request-id") ?? "", /^[0-9a-f-]{12}$/u);
  const second = await app.get("/api/health");
  assert.notEqual(second.headers.get("x-request-id"), response.headers.get("x-request-id"));
});

test("CORS allows only the configured frontend origin, with credentials", async () => {
  const allowed = await app.get("/api/health", { headers: { Origin: "http://app.example.test" } });
  assert.equal(allowed.headers.get("access-control-allow-origin"), "http://app.example.test");
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
  const other = await app.get("/api/health", { headers: { Origin: "http://evil.example.test" } });
  assert.notEqual(other.headers.get("access-control-allow-origin"), "http://evil.example.test");
});

test("bodies over 32kb are rejected", async () => {
  const response = await app.post("/api/auth/register", { body: { email: "a@example.com", padding: "x".repeat(40 * 1024) } });
  assert.equal(response.status, 413);
  assert.equal(response.body.code, "PAYLOAD_TOO_LARGE");
});

test("readiness reflects database availability", async () => {
  assert.equal((await app.get("/api/ready")).status, 200);
  context.db.ready = false;
  try {
    const down = await app.get("/api/ready");
    assert.equal(down.status, 500);
    assert.equal(down.body.code, "INTERNAL_ERROR");
    assert.equal(down.text.includes("database unavailable"), false);
  } finally { context.db.ready = true; }
});

test("maintenance status defaults to off and reflects stored settings", async () => {
  assert.deepEqual((await app.get("/api/status/maintenance")).body, { websiteMaintenance: false, rechargeMaintenance: false, updatedAt: null });
  const row = context.db.seed("platformSettings", { id: 1, websiteMaintenance: true });
  try {
    // Settings are cached for five seconds.
    context.clock.advance(5_001);
    const response = await app.get("/api/status/maintenance");
    assert.equal(response.body.websiteMaintenance, true);
    assert.equal(response.body.rechargeMaintenance, false);
  } finally {
    context.db.tables.platformSettings.splice(context.db.tables.platformSettings.indexOf(row), 1);
    context.clock.advance(5_001);
  }
});

test("public proxy targeting endpoints expose residential data only", async () => {
  assert.equal((await app.get("/api/proxy-settings?product=residential")).status, 404, "the provider's raw settings are never served");
  assert.equal((await app.get("/api/proxy/countries?poolType=mobile")).body.code, "UNSUPPORTED_PRODUCT");
  const countries = await app.get("/api/proxy/countries");
  assert.deepEqual(countries.body.countries, [{ code: "DE", name: "Germany", count: 0 }, { code: "US", name: "United States", count: 0 }], "sorted by name");
  assert.equal((await app.get("/api/proxy/cities")).body.code, "INVALID_COUNTRY");
  assert.equal((await app.get("/api/proxy/cities?country=usa")).body.code, "INVALID_COUNTRY");
  assert.deepEqual((await app.get("/api/proxy/cities?country=us")).body.cities, [{ code: "new.york", name: "New York", count: 0 }]);
  assert.deepEqual((await app.get("/api/proxy/regions")).body.regions, [{ code: "western.cape", name: "Western Cape", count: 0, countries: ["ZA"] }], "each region names its country");
  assert.deepEqual(((await app.get("/api/proxy/regions?country=za")).body.regions as Array<{ code: string }>).map((item) => item.code), ["western.cape"], "a country narrows the list to its regions");
  assert.deepEqual((await app.get("/api/proxy/regions?country=US")).body.regions, [], "a region elsewhere is not offered under another country");
  for (const query of ["country=usa", "country=us&country=de"]) assert.equal((await app.get(`/api/proxy/regions?${query}`)).body.code, "INVALID_COUNTRY", query);
  assert.deepEqual(((await app.get("/api/proxy/continents")).body.continents as Array<{ code: string }>).map((item) => item.code), ["europe", "north.america"]);
  assert.deepEqual(((await app.get("/api/proxy/isps")).body.isps as Array<{ code: string }>).map((item) => item.code), ["comcast", "telekom"]);
  assert.deepEqual((await app.get("/api/proxy/isps?country=US")).body.isps, [{ code: "comcast", name: "Comcast", count: 0 }]);
  assert.deepEqual(((await app.get("/api/proxy/isps?country=us")).body.isps as Array<{ code: string }>).map((item) => item.code), ["comcast"], "country match ignores case");
  for (const query of ["country=usa", "country=us&country=de"]) assert.equal((await app.get(`/api/proxy/isps?${query}`)).body.code, "INVALID_COUNTRY", query);
  assert.deepEqual((await app.get("/api/proxy/asns")).body.asns, [{ code: "AS7922", name: "AS7922", count: 0 }], "ASNs are listed in the gateway form");
  for (const path of ["/api/proxy/regions", "/api/proxy/continents", "/api/proxy/isps"]) {
    assert.equal((await app.get(`${path}?poolType=mobile`)).body.code, "UNSUPPORTED_PRODUCT", path);
  }
  // The provider has no state or ZIP lists, so these routes no longer exist.
  for (const path of ["/api/proxy/states", "/api/proxy/zipcodes"]) assert.equal((await app.get(path)).status, 404, path);
});

test("provider and database errors are normalized without leaking internals", async () => {
  const original = context.evomi.getResidentialProxySettings;
  try {
    context.evomi.getResidentialProxySettings = async () => { throw new EvomiError("upstream said secret-detail", 502, "EVOMI_UPSTREAM_ERROR", undefined, 500); };
    const upstream = await app.get("/api/proxy/countries");
    assert.equal(upstream.status, 502);
    assert.equal(upstream.body.code, "PROVIDER_ERROR");
    assert.equal(upstream.body.retryable, true);
    assert.equal(upstream.text.includes("secret-detail"), false);

    context.evomi.getResidentialProxySettings = async () => { throw new EvomiError("Slow down.", 429, "EVOMI_RATE_LIMITED", "17"); };
    const limited = await app.get("/api/proxy/countries");
    assert.equal(limited.status, 503);
    assert.equal(limited.body.code, "PROVIDER_BUSY");
    assert.equal(limited.headers.get("retry-after"), "17");

    context.evomi.getResidentialProxySettings = async () => { throw new Prisma.PrismaClientKnownRequestError("gone", { code: "P2025", clientVersion: "fake" }); };
    assert.equal((await app.get("/api/proxy/countries")).status, 404);

    context.evomi.getResidentialProxySettings = async () => { throw new Error("internal stack detail"); };
    const crashed = await app.get("/api/proxy/countries");
    assert.equal(crashed.status, 500);
    assert.equal(crashed.body.code, "INTERNAL_ERROR");
    assert.equal(crashed.text.includes("internal stack detail"), false);
  } finally { context.evomi.getResidentialProxySettings = original; }
});

test("protected routes require a live session and admin routes require the admin role", async () => {
  assert.equal((await app.get("/api/user/dashboard")).status, 401);
  assert.equal((await app.get("/api/admin/overview")).status, 401);
  const customer = seedUser(context.db);
  const cookie = seedSession(context, String(customer.id));
  const forbidden = await app.get("/api/admin/overview", { cookie });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.body.code, "FORBIDDEN");
  const bearer = await app.get("/api/auth/me", { headers: { Authorization: `Bearer token-${customer.id}` } });
  assert.equal(bearer.status, 401, "only the HttpOnly cookie authenticates");
});

test("a rejected provider key is not retryable, hidden from customers, and explained to admins", async () => {
  const original = context.evomi.listCustomers;
  const originalSettings = context.evomi.getResidentialProxySettings;
  const rejected = async () => { throw new EvomiError("Evomi rejected the reseller API key.", 503, "EVOMI_AUTH_REJECTED", undefined, 401); };
  try {
    context.evomi.getResidentialProxySettings = rejected;
    const customer = await app.get("/api/proxy/countries");
    assert.equal(customer.status, 503);
    assert.equal(customer.body.code, "PROVIDER_NOT_CONFIGURED");
    assert.equal(customer.body.retryable, false);
    assert.match(String(customer.body.error), /temporarily unavailable/u);
    assert.doesNotMatch(customer.text, /evomi|reseller|api key|credential/iu);

    const admin = seedUser(context.db, { role: "ADMIN" });
    const user = seedUser(context.db);
    context.db.seed("provisionAttempt", { userId: user.id, username: "op_pending", status: "UNKNOWN" });
    context.evomi.listCustomers = rejected;
    const explained = await app.post(`/api/admin/users/${user.id}/provision/resolve`, {
      cookie: seedSession(context, String(admin.id)), body: { resolution: "CONFIRM_NOT_CREATED", adminNotes: "checked provider panel" },
    });
    assert.equal(explained.status, 503);
    assert.equal(explained.body.code, "PROVIDER_NOT_CONFIGURED");
    assert.match(String(explained.body.error), /reseller credentials/u);
    assert.doesNotMatch(explained.text, /evomi/iu);
  } finally {
    context.evomi.listCustomers = original;
    context.evomi.getResidentialProxySettings = originalSettings;
  }
});

test("every provider error code reaching the browser is provider-neutral", async () => {
  const original = context.evomi.getResidentialProxySettings;
  try {
    for (const code of ["EVOMI_AUTH_REJECTED", "EVOMI_NOT_CONFIGURED", "EVOMI_RATE_LIMITED", "EVOMI_TIMEOUT", "EVOMI_UNREACHABLE", "EVOMI_UPSTREAM_ERROR", "EVOMI_INVALID_RESPONSE", "EVOMI_RESPONSE_TOO_LARGE"] as const) {
      context.evomi.getResidentialProxySettings = async () => { throw new EvomiError("Evomi detail", 502, code); };
      const response = await app.get("/api/proxy/countries");
      assert.match(String(response.body.code), /^PROVIDER_/u, code);
      assert.doesNotMatch(response.text, /evomi/iu, code);
    }
  } finally { context.evomi.getResidentialProxySettings = original; }
});

test("list endpoints offer only codes a proxy line accepts, once each", async () => {
  const original = context.evomi.getResidentialProxySettings;
  try {
    context.evomi.getResidentialProxySettings = async () => ({
      meta: { fetchedAt: 1_700_000_000_000, cached: false },
      data: {
        ...residentialSettings,
        cities: { data: [{ id: "washington,.d.c.", name: "Washington, D.C.", country_code: "US" }, { id: "brussels.(capital)", name: "Brussels (Capital)", country_code: "US" }, { id: "i̇stanbul", name: "İstanbul", country_code: "US" }, { id: ".capaccio", name: " Capaccio", country_code: "US" }, { id: "Sao.Paulo", name: "Sao Paulo", country_code: "US" }] },
        regions: { data: [{ id: "punjab", name: "Punjab" }, { id: "punjab", name: "Punjab" }, { id: "punjab.pk", name: "Punjab" }, { id: "north.west", name: "North-West" }, { id: "western.cape", name: "Western Cape" }, { id: "a.b", name: "A B" }, { id: "ab", name: "A  B" }] },
        isp: { ...residentialSettings.isp, two_words: { label: "Bad", countries: ["US"] } },
        asn: ["AS3320", "7922", "AS7922", "AS07922", "ASN15169", "AS 1", "AS40"],
        countries: { US: "United States", USA: "Bad key", DE: "Germany" },
      },
    });
    const cities = (await app.get("/api/proxy/cities?country=us")).body.cities as Array<{ code: string }>;
    assert.deepEqual(cities.map((item) => item.code), [".capaccio", "i̇stanbul"], "codes are the provider ids, as the gateway expects");
    const regions = (await app.get("/api/proxy/regions")).body.regions as Array<{ code: string; name: string }>;
    const byCode = Object.fromEntries((regions as Array<{ code: string; name: string; label?: string }>).map((item) => [item.code, item]));
    assert.deepEqual(Object.keys(byCode).sort(), ["a.b", "ab", "north.west", "punjab", "punjab.pk", "western.cape"], "North-West uses the id north.west, not a name-derived north-west");
    assert.equal(byCode.punjab.name, "Punjab", "names stay as the provider gives them");
    assert.deepEqual([byCode.punjab.label, byCode["punjab.pk"].label, byCode["north.west"].label], ["Punjab (punjab)", "Punjab (punjab.pk)", undefined], "only shared names get a telling label");
    assert.deepEqual([byCode["a.b"].label, byCode.ab.label], ["A B (a.b)", "A  B (ab)"], "names that differ only in spacing are shared, as the server resolves them");
    const isps = (await app.get("/api/proxy/isps")).body.isps as Array<{ code: string }>;
    assert.equal(isps.some((item) => item.code === "two_words"), false);
    const countryCodes = ((await app.get("/api/proxy/countries")).body.countries as Array<{ code: string }>).map((item) => item.code);
    assert.deepEqual(countryCodes, ["DE", "US"], "only two-letter codes the city list and proxy lines accept");
    const asns = (await app.get("/api/proxy/asns")).body.asns as Array<{ code: string }>;
    assert.deepEqual(asns.map((item) => item.code), ["AS40", "AS3320", "AS7922"], "valid, once each, in numeric order");
  } finally { context.evomi.getResidentialProxySettings = original; }
});

test("location lists are sorted by name, ignoring case and accents", async () => {
  const original = context.evomi.getResidentialProxySettings;
  try {
    context.evomi.getResidentialProxySettings = async () => ({
      meta: { fetchedAt: 1_700_000_000_000, cached: false },
      data: {
        ...residentialSettings,
        countries: { ZA: "South Africa", AX: "Åland Islands", AF: "Afghanistan", BE: "belgium" },
        cities: { data: [{ id: "1", name: "Zürich", country_code: "CH" }, { id: "2", name: "Aarau", country_code: "CH" }] },
        isp: { zz: { label: "Zeta Net", countries: ["US"] }, aa: { label: "alpha cable", countries: ["US"] } },
      },
    });
    const names = (body: unknown) => (body as Array<{ name: string }>).map((item) => item.name);
    assert.deepEqual(names((await app.get("/api/proxy/countries")).body.countries), ["Afghanistan", "Åland Islands", "belgium", "South Africa"]);
    assert.deepEqual(names((await app.get("/api/proxy/cities?country=ch")).body.cities), ["Aarau", "Zürich"]);
    assert.deepEqual(names((await app.get("/api/proxy/isps")).body.isps), ["alpha cable", "Zeta Net"]);
  } finally { context.evomi.getResidentialProxySettings = original; }
});
