import assert from "node:assert/strict";
import { after, test } from "node:test";
import { EvomiError } from "../src/provider/evomi-client.ts";
import { customer, envelope, residentialSettings, seedProvisioned, seedSession, seedUser, testDeps, type TestContext } from "./helpers/fakes.ts";
import { startApp, type TestApp } from "./helpers/http.ts";

const apps: TestApp[] = [];
after(() => Promise.all(apps.map((app) => app.close())));

async function setup(options: Parameters<typeof testDeps>[0] = {}) {
  const context = testDeps(options);
  const app = await startApp(context.deps);
  apps.push(app);
  const user = seedUser(context.db, { email: "buyer@example.com", fullName: "Buyer" });
  const userId = String(user.id);
  return { ...context, app, userId, cookie: seedSession(context, userId) } as TestContext & { app: TestApp; userId: string; cookie: string };
}

const getCalls = (context: TestContext, method: string) => context.evomi.calls.filter((call) => call.method === method).length;

test("dashboard reports an unprovisioned customer without provider calls", async () => {
  const context = await setup();
  const response = await context.app.get("/api/user/dashboard", { cookie: context.cookie });
  assert.equal(response.status, 200);
  assert.equal(response.body.hasProxyAccount, false);
  assert.equal(response.body.balanceGB, 0);
  assert.equal(context.evomi.calls.length, 0);
});

test("dashboard converts MB to GB and maps transaction states", async () => {
  const context = await setup();
  seedProvisioned(context, context.userId, { residentialMb: 2500, lastSyncAt: context.clock() });
  context.db.seed("transaction", { userId: context.userId, amountGb: 5, status: "APPROVED", createdAt: new Date("2026-10-01") });
  context.db.seed("transaction", { userId: context.userId, amountGb: 2, status: "PENDING", createdAt: new Date("2026-10-02") });
  context.db.seed("transaction", { userId: context.userId, amountGb: 1, status: "REJECTED", createdAt: new Date("2026-10-03") });
  const response = await context.app.get("/api/user/dashboard", { cookie: context.cookie });
  assert.equal(response.body.balanceGB, 2.5);
  assert.equal(response.body.cached, false, "a balance synced moments ago is current, so no warning");
  assert.equal("credentials" in response.body, false, "credentials come only from their own endpoint");
  assert.deepEqual((response.body.recentTransactions as Array<{ status: string }>).map((item) => item.status), ["rejected", "waiting_payment", "completed"]);
  assert.deepEqual((response.body.pendingTopUps as Array<{ amountGB: number }>).map((item) => item.amountGB), [2]);
});

test("balance is current when just synced, refreshed when old, and flagged cached only when it may be stale", async () => {
  const context = await setup();
  const account = seedProvisioned(context, context.userId, { residentialMb: 1000, lastSyncAt: context.clock() });
  const recent = await context.app.get("/api/user/balance", { cookie: context.cookie });
  assert.deepEqual(recent.body, { balance: 1, cached: false, hasProxyAccount: true }, "synced moments ago, so current without a provider call");
  assert.equal(getCalls(context, "getCustomer"), 0);

  context.clock.advance(31_000);
  context.db.seed("providerWriteLock", { userId: context.userId, actionId: "pending-action" });
  assert.equal((await context.app.get("/api/user/balance", { cookie: context.cookie })).body.cached, true);
  assert.equal(getCalls(context, "getCustomer"), 0);

  context.db.tables.providerWriteLock.length = 0;
  context.evomi.getCustomer = async () => envelope(customer({ username: String(account.username) }, { balance: 7000, proxy_key: "k" }));
  const fresh = await context.app.get("/api/user/balance", { cookie: context.cookie });
  assert.deepEqual(fresh.body, { balance: 7, cached: false, hasProxyAccount: true });

  context.clock.advance(31_000);
  context.evomi.getCustomer = async () => { throw new EvomiError("down", 502, "EVOMI_UPSTREAM_ERROR", undefined, 500); };
  const outage = await context.app.get("/api/user/dashboard", { cookie: context.cookie });
  assert.equal(outage.status, 200, "a provider outage does not break the dashboard");
  assert.deepEqual([outage.body.balanceGB, outage.body.cached], [7, true], "the stored balance is shown and flagged as possibly stale");
});

test("proxy credentials are returned only by the credentials endpoint", async () => {
  const context = await setup();
  seedProvisioned(context, context.userId, { proxyKey: "very-secret-proxy-key", lastSyncAt: context.clock() });
  const credentials = await context.app.get("/api/user/proxy-credentials", { cookie: context.cookie });
  assert.equal((credentials.body.credentials as { password: string }).password, "very-secret-proxy-key");
  assert.equal((credentials.body.credentials as { portHttp: number }).portHttp, 1000);
  assert.equal((credentials.body.credentials as { portSocks5: number }).portSocks5, 1002);
  assert.equal((credentials.body.credentials as { httpsHost: string | null }).httpsHost, null);

  for (const path of ["/api/user/dashboard", "/api/user/balance", "/api/user/transactions", "/api/auth/me"]) {
    const response = await context.app.get(path, { cookie: context.cookie });
    assert.equal(response.text.includes("very-secret-proxy-key"), false, path);
    assert.equal(/v[12]:[0-9a-f]{24}/u.test(response.text), false, `${path} leaked ciphertext`);
  }
});

test("without PROXY_HOST, credentials use the provider gateway for now", async () => {
  const context = await setup({ env: { PROXY_HOST: "" } });
  seedProvisioned(context, context.userId);
  const response = await context.app.get("/api/user/proxy-credentials", { cookie: context.cookie });
  assert.equal(response.status, 200);
  assert.equal((response.body.credentials as { host: string }).host, "rp.evomi.com");
});

test("transactions are paginated within bounds and scoped to the customer", async () => {
  const context = await setup();
  const other = seedUser(context.db);
  for (let index = 0; index < 3; index += 1) context.db.seed("transaction", { userId: context.userId, amountGb: index + 1, status: "APPROVED" });
  context.db.seed("transaction", { userId: other.id, amountGb: 99, status: "APPROVED" });
  const page = await context.app.get("/api/user/transactions?page=2&limit=2", { cookie: context.cookie });
  assert.deepEqual(page.body.pagination, { page: 2, limit: 2, total: 3, totalPages: 2 });
  assert.equal((page.body.transactions as unknown[]).length, 1);
  for (const query of ["page=0", "page=100001", "limit=0", "limit=101", "page=1.5"]) {
    assert.equal((await context.app.get(`/api/user/transactions?${query}`, { cookie: context.cookie })).body.code, "INVALID_PAGINATION", query);
  }
});

test("parallel balance requests share one provider read, and the raw usage endpoint is gone", async () => {
  const context = await setup();
  seedProvisioned(context, context.userId, { lastSyncAt: null });
  const reads = () => context.evomi.calls.filter((call) => call.method === "getCustomer").length;
  await Promise.all(Array.from({ length: 6 }, () => context.app.get("/api/user/balance", { cookie: context.cookie })));
  assert.equal(reads(), 1);
  assert.equal((await context.app.get("/api/user/usage", { cookie: context.cookie })).status, 404);
});

test("gateway tools require provisioning and generate validated proxy lines", async () => {
  const context = await setup();
  assert.equal((await context.app.post("/api/user/gateway/rotate-ip", { cookie: context.cookie })).body.code, "NOT_PROVISIONED");
  assert.equal((await context.app.get("/api/user/gateway/proxy-list", { cookie: context.cookie })).body.code, "NOT_PROVISIONED");

  seedProvisioned(context, context.userId, { proxyKey: "pk" });
  const rotated = await context.app.post("/api/user/gateway/rotate-ip", { cookie: context.cookie });
  assert.match(String(rotated.body.session), /^[0-9a-f]{8}$/u);
  assert.equal(context.evomi.calls.length, 0, "rotation creates a local session id only");

  const list = await context.app.get("/api/user/gateway/proxy-list?countries=us&cities=new%20york", { cookie: context.cookie });
  assert.deepEqual(list.body.proxies, [`gw.example.test:1000:op_${context.userId.slice(0, 18)}:pk_country-US_city-new.york`]);

  const cases: Array<[string, number, string]> = [
    ["countries=fr", 400, "INVALID_COUNTRY"],
    ["cities=berlin", 400, "INVALID_CITY"],
    ["countries=us,de&cities=berlin", 400, "INVALID_CITY"],
    ["countries=us&cities=berlin", 400, "INVALID_CITY"],
    ["asns=1", 400, "INVALID_ASN"],
    ["regions=gauteng", 400, "INVALID_REGION"],
    ["countries=us&regions=western.cape", 400, "INVALID_REGION"],
    ["protocol=https", 501, "PROTOCOL_UNAVAILABLE"],
  ];
  for (const [query, status, code] of cases) {
    const response = await context.app.get(`/api/user/gateway/proxy-list?${query}`, { cookie: context.cookie });
    assert.equal(response.status, status, query);
    assert.equal(response.body.code, code, query);
  }
});

test("proxy lists offer HTTPS and longer sticky sessions once an HTTPS host is configured", async () => {
  const context = await setup({ env: { PROXY_HTTPS_HOST: "secure.example.test" } });
  seedProvisioned(context, context.userId, { proxyKey: "pk" });
  const https = await context.app.get("/api/user/gateway/proxy-list?protocol=https&regions=western.cape", { cookie: context.cookie });
  assert.deepEqual(https.body.proxies, [`secure.example.test:1001:op_${context.userId.slice(0, 18)}:pk_region-western.cape`]);
  const sticky = await context.app.get("/api/user/gateway/proxy-list?type=sticky&sessionType=locked&sessionTtl=1440", { cookie: context.cookie });
  assert.match(String((sticky.body.proxies as string[])[0]), /_lockedsession-[0-9a-f]{8}_lifetime-1440$/u);
  assert.equal(getCalls(context, "getResidentialProxySettings"), 1, "untargeted lists need no provider lookup");
});

test("usage history derives stats from the balance and residential usage, and caches briefly", async () => {
  const context = await setup();
  const empty = await context.app.get("/api/user/gateway/usage-history", { cookie: context.cookie });
  assert.deepEqual(empty.body, { hasProxyAccount: false, range: "7d", granularity: "day", balanceGB: 0, usedGB: 0, history: [] });
  for (const range of ["1h", "90d", "constructor"]) {
    assert.equal((await context.app.get(`/api/user/gateway/usage-history?range=${range}`, { cookie: context.cookie })).body.code, "INVALID_USAGE_RANGE", range);
  }

  const account = seedProvisioned(context, context.userId, { residentialMb: 2500 });
  let usageArgs: unknown[] = [];
  context.evomi.getUsage = async (...args) => {
    usageArgs = args;
    return envelope({ products: [
      { name: "mobile", totalBandwidth: 9000, stats: { "2026-10-18 10:00": 9000 } as Record<string, number> },
      { name: "Residential", totalBandwidth: 750, stats: { "2026-10-18 11:00": 500, "2026-10-18 10:00": 250 } },
    ] });
  };
  const response = await context.app.get("/api/user/gateway/usage-history?range=24h", { cookie: context.cookie });
  assert.deepEqual(usageArgs, [account.username, "24h", "hour"]);
  assert.equal(response.body.balanceGB, 2.5);
  assert.equal(response.body.usedGB, 0.75);
  assert.deepEqual(response.body.history, [{ label: "2026-10-18 10:00", usedGB: 0.25 }, { label: "2026-10-18 11:00", usedGB: 0.5 }]);

  const callsBefore = getCalls(context, "getUsage");
  await context.app.get("/api/user/gateway/usage-history?range=24h", { cookie: context.cookie });
  assert.equal(getCalls(context, "getUsage"), callsBefore, "a repeat view within a minute reuses the answer");
  context.clock.advance(60_000);
  await context.app.get("/api/user/gateway/usage-history?range=24h", { cookie: context.cookie });
  assert.equal(getCalls(context, "getUsage"), callsBefore + 1, "an answer expires exactly one minute after it was fetched");
});

test("usage history keeps customers and ranges apart, reads the balance fresh, and never caches failures", async () => {
  const context = await setup();
  assert.equal((await context.app.get("/api/user/gateway/usage-history")).status, 401);
  assert.equal((await context.app.get("/api/user/gateway/usage-history?range=7d&range=24h", { cookie: context.cookie })).body.code, "INVALID_USAGE_RANGE");

  const mine = seedProvisioned(context, context.userId, { residentialMb: 1000, lastSyncAt: context.clock() });
  const other = seedUser(context.db);
  const otherAccount = seedProvisioned(context, String(other.id), { username: "op_other" });
  const otherCookie = seedSession(context, String(other.id));
  const requests: unknown[][] = [];
  context.evomi.getUsage = async (...args) => {
    requests.push(args);
    return envelope({ products: [{ name: "residential", totalBandwidth: args[0] === mine.username ? 100 : 900, stats: { [String(args[1])]: 1 } }] });
  };
  const own = await context.app.get("/api/user/gateway/usage-history?range=30d", { cookie: context.cookie });
  const theirs = await context.app.get("/api/user/gateway/usage-history?range=30d", { cookie: otherCookie });
  assert.equal(own.body.usedGB, 0.1);
  assert.equal(theirs.body.usedGB, 0.9);
  assert.equal(own.body.granularity, "day");
  assert.equal(own.body.lastSyncAt, context.clock().toISOString());
  await context.app.get("/api/user/gateway/usage-history?range=24h", { cookie: context.cookie });
  assert.deepEqual(requests, [[mine.username, "30d", "day"], [otherAccount.username, "30d", "day"], [mine.username, "24h", "hour"]]);

  const row = context.db.rows("providerAccount").find((item) => item.id === mine.id)!;
  row.residentialMb = 4000;
  const credited = await context.app.get("/api/user/gateway/usage-history?range=30d", { cookie: context.cookie });
  assert.equal(credited.body.balanceGB, 4, "a credit shows at once while usage comes from the cache");
  assert.equal(requests.length, 3);

  context.clock.advance(61_000);
  context.evomi.getUsage = async () => { throw new EvomiError("upstream detail", 502, "EVOMI_UPSTREAM_ERROR", undefined, 500); };
  const failed = await context.app.get("/api/user/gateway/usage-history?range=7d", { cookie: context.cookie });
  assert.equal(failed.status, 502);
  assert.match(String(failed.body.code), /^PROVIDER_/u);
  assert.equal(failed.text.includes("upstream detail"), false);
  context.evomi.getUsage = async () => envelope({ products: [] });
  const empty = await context.app.get("/api/user/gateway/usage-history?range=7d", { cookie: context.cookie });
  assert.equal(empty.status, 200, "a failure is not cached");
  assert.deepEqual([empty.body.hasProxyAccount, empty.body.usedGB, empty.body.history], [true, 0, []]);
});

test("proxy lists apply ISP, ASN, and continent targeting through the route", async () => {
  const context = await setup();
  seedProvisioned(context, context.userId, { proxyKey: "pk" });
  const get = (query: string) => context.app.get(`/api/user/gateway/proxy-list?${query}`, { cookie: context.cookie });
  const prefix = `gw.example.test:1000:op_${context.userId.slice(0, 18)}:pk`;
  assert.deepEqual((await get("countries=us&isps=comcast&asns=AS7922")).body.proxies, [`${prefix}_country-US_isp-comcast_asn-AS7922`]);
  assert.deepEqual((await get("isps=telekom")).body.proxies, [`${prefix}_isp-telekom`]);
  for (const item of (await context.app.get("/api/proxy/continents")).body.continents as Array<{ code: string }>) {
    assert.deepEqual((await get(`continents=${encodeURIComponent(item.code)}`)).body.proxies, [`${prefix}_continent-${item.code}`], "every listed continent can be used");
  }
  for (const item of (await context.app.get("/api/proxy/countries")).body.countries as Array<{ code: string }>) {
    assert.equal((await get(`countries=${item.code}`)).status, 200, `proxy-list accepts ${item.code}`);
    assert.equal((await context.app.get(`/api/proxy/cities?country=${item.code}`)).status, 200, `the city list accepts ${item.code}`);
  }
  for (const item of (await context.app.get("/api/proxy/isps")).body.isps as Array<{ code: string }>) {
    assert.equal((await get(`isps=${encodeURIComponent(item.code)}`)).status, 200, item.code);
  }
  const cases: Array<[string, string]> = [
    ["isps=constructor", "INVALID_ISP"],
    ["countries=de&isps=comcast", "INVALID_ISP"],
    ["continents=asia", "INVALID_CONTINENT"],
    ["continents=europe&countries=de", "INVALID_CONTINENT"],
  ];
  for (const [query, code] of cases) assert.equal((await get(query)).body.code, code, query);
  context.evomi.getResidentialProxySettings = async () => ({ meta: { fetchedAt: 0, cached: false }, data: { ...residentialSettings, regions: { data: [{ id: "north.west", name: "North-West" }] } } });
  assert.deepEqual((await get("regions=North-West")).body.proxies, [`${prefix}_region-north.west`], "a typed name is sent as the provider's code");
});

test("credentials carry the HTTPS host and port when one is configured", async () => {
  const context = await setup({ env: { PROXY_HTTPS_HOST: "secure.example.test" } });
  seedProvisioned(context, context.userId);
  const credentials = (await context.app.get("/api/user/proxy-credentials", { cookie: context.cookie })).body.credentials as { httpsHost: string; portHttps: number };
  assert.deepEqual([credentials.httpsHost, credentials.portHttps], ["secure.example.test", 1001]);
});

test("usage requests arriving together share one provider call, and a failure is retried", async () => {
  const context = await setup();
  seedProvisioned(context, context.userId);
  // Every waiting call is released, so a regression fails the count below instead of hanging the suite.
  const waiting: Array<() => void> = [];
  let calls = 0;
  context.evomi.getUsage = async () => {
    calls += 1;
    await new Promise<void>((resolve) => { waiting.push(resolve); });
    return envelope({ products: [{ name: "Residential", totalBandwidth: 100, stats: {} }] });
  };
  const requests = Promise.all([1, 2, 3].map(() => context.app.get("/api/user/gateway/usage-history?range=24h", { cookie: context.cookie })));
  await new Promise((resolve) => setTimeout(resolve, 50));
  for (const release of waiting) release();
  const responses = await requests;
  assert.equal(calls, 1, "one provider call for three requests");
  assert.ok(responses.every((response) => response.body.usedGB === 0.1));

  context.evomi.getUsage = async () => { calls += 1; throw new EvomiError("down", 502, "EVOMI_UPSTREAM_ERROR", undefined, 500); };
  assert.equal((await context.app.get("/api/user/gateway/usage-history?range=7d", { cookie: context.cookie })).status, 502);
  context.evomi.getUsage = async () => { calls += 1; return envelope({ products: [] }); };
  assert.equal((await context.app.get("/api/user/gateway/usage-history?range=7d", { cookie: context.cookie })).status, 200, "the failed request was not kept");
});
