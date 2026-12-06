import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

// Source-contract tests guard invariants that are hard to observe at runtime.
// They read source text, so they are deliberately few and fail with a reason.

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

function files(dir: string, pattern: RegExp): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === ".next") return [];
    return statSync(join(root, path)).isDirectory() ? files(path, pattern) : pattern.test(name) ? [path] : [];
  });
}

function functionBody(source: string, name: string) {
  const start = source.indexOf(`async function ${name}(`);
  assert.ok(start >= 0, `${name} not found`);
  const next = source.indexOf("\n  async function ", start + 1);
  return source.slice(start, next < 0 ? undefined : next);
}

test("residential balance writes journal the action and take the lock before calling the provider", () => {
  const body = functionBody(read("backend/src/provider/service.ts"), "changeResidentialTraffic");
  const replayCheck = body.indexOf("providerAction.findUnique");
  const unitGate = body.indexOf("balanceUnitConfirmed");
  const liveBalance = body.indexOf("evomi.getCustomer");
  const action = body.indexOf("providerAction.create");
  const lock = body.indexOf("providerWriteLock.create");
  const write = body.indexOf("evomi.changeBalance");
  const confirmed = body.indexOf("// The provider confirmed the credit");
  const release = body.indexOf("providerWriteLock.delete");
  assert.ok(replayCheck >= 0 && replayCheck < unitGate, "replay check must precede the unit gate");
  assert.ok(unitGate < liveBalance && liveBalance < action, "the live balance is read before journaling");
  assert.ok(action < lock && lock < write, "journal and lock must precede the provider write");
  assert.ok(write < confirmed && confirmed < release, "the lock is released only after a confirmed write");
  // The handler for a failed write runs from its catch to the confirmed-success section.
  const failure = body.slice(body.indexOf("catch (error)", write), confirmed);
  assert.equal(failure.includes("providerWriteLock.delete"), false, "an uncertain write must keep its lock");
  const rejected = failure.indexOf("providerRejectedBeforeProcessing(error)");
  const released = failure.indexOf("releaseRejectedWrite(");
  assert.ok(rejected >= 0 && rejected < released, "the lock is released only for writes the provider refused before processing");
});

test("the browser application never names the provider or its credentials", () => {
  const offenders: string[] = [];
  for (const path of files("frontend/src", /\.(ts|tsx|mts|css)$/u).filter((path) => !path.endsWith(".test.mts"))) {
    const source = read(path);
    if (/evomi|EVOMI_|reseller\.evomi|x-api-key|EVOMI_RESELLER_KEY/iu.test(source)) offenders.push(path);
  }
  for (const path of files("frontend/public", /\.(svg|json|txt|webmanifest|xml)$/u)) {
    if (/evomi/iu.test(read(path))) offenders.push(path);
  }
  assert.deepEqual(offenders, []);
  // Admin responses reach the browser too, so the sub-user mapper must not use a provider-named field.
  assert.equal(/evomi/iu.test(read("backend/src/http/mappers.ts")), false);
});

test("application code logs only through the redacting logger", () => {
  // Command-line scripts print to the terminal by design; the running server logs only through the logger.
  const runtime = files("backend/src", /\.ts$/u).filter((path) => !/[\\/]scripts[\\/]|logger\.ts$/u.test(path));
  const offenders = runtime.filter((path) => /console\.(log|error|warn|info|debug)/u.test(read(path)));
  assert.deepEqual(offenders, []);
  const logger = read("backend/src/logger.ts");
  assert.equal(/request\.(body|headers|query|originalUrl|url)\b/u.test(logger), false, "the logger must not read request bodies, headers, or URLs");
});

test("ordinary customer responses are built without provider keys", () => {
  for (const path of ["backend/src/customer/routes.ts", "backend/src/auth/routes.ts", ...files("backend/src/admin", /\.ts$/u)]) {
    const source = read(path);
    assert.equal(/proxy_key|proxyKey/u.test(source), false, `${path} must not touch stored proxy keys`);
  }
});

test("migrations never drop data and store proxy keys as ciphertext text", () => {
  const migrations = files("backend/prisma/migrations", /\.sql$/u);
  assert.ok(migrations.length > 0);
  for (const path of migrations) {
    const sql = read(path);
    assert.equal(/\bDROP\s+(TABLE|COLUMN)\b|\bDELETE\s+FROM\b|\bTRUNCATE\b/iu.test(sql), false, path);
  }
  assert.match(read("backend/prisma/schema.prisma"), /proxyKey\s+String\b/u);
});

test("the environment example contains placeholders only", () => {
  const example = read("backend/.env.example");
  assert.equal(/[0-9a-f]{64}/iu.test(example), false, "no real encryption key");
  assert.equal(/\$2[aby]\$\d{2}\$/u.test(example), false, "no real bcrypt hash");
  for (const line of example.split(/\r?\n/u)) {
    const match = /^(EVOMI_RESELLER_KEY|TURNSTILE_SECRET_KEY|ADMIN_BOOTSTRAP_PASSWORD_HASH)=(.*)$/u.exec(line);
    if (match) assert.ok(match[2] === "" || match[2].startsWith("replace_with_"), `${match[1]} must be blank or a placeholder`);
  }
  assert.match(example, /^EVOMI_BALANCE_UNIT_CONFIRMED=false$/mu);
});

// Endpoints the browser clients call that the backend has not built yet. Remove an
// entry when its route lands; add one only for a deliberately deferred feature.
const deferredEndpoints: string[] = [];

function backendRoutes() {
  const routes: string[] = [];
  const collect = (path: string, prefix: string, pattern: RegExp) => {
    for (const match of read(path).matchAll(pattern)) routes.push(`${prefix}${match[1]}`.replace(/:\w+/gu, ":param"));
  };
  collect("backend/src/app.ts", "", /app\.(?:get|post|put|patch|delete)\("\/api(\/[^"]+)"/gu);
  collect("backend/src/auth/routes.ts", "/auth", /router\.(?:get|post|put|patch|delete)\("([^"]+)"/gu);
  collect("backend/src/customer/routes.ts", "/user", /router\.(?:get|post|put|patch|delete)\("([^"]+)"/gu);
  for (const path of files("backend/src/admin", /\.ts$/u)) collect(path, "/admin", /router\.(?:get|post|put|patch|delete)\("([^"]+)"/gu);
  return routes;
}

function frontendPaths() {
  const paths = new Set<string>();
  for (const path of ["frontend/src/lib/api.ts", "frontend/src/lib/adminApi.ts"]) {
    for (const match of read(path).matchAll(/[`'"](\/(?:auth|user|admin|status|proxy)[^`'"]*)[`'"]/gu)) {
      paths.add(match[1].replace(/\$\{(?:(?:toQueryString|query)\([^}]*\)|suffix)\}/gu, "").replace(/\?.*$/u, "").replace(/\$\{[^}]+\}/gu, ":param"));
    }
  }
  return [...paths];
}

const routeMatches = (route: string, path: string) => {
  const left = route.split("/"), right = path.split("/");
  return left.length === right.length && left.every((segment, index) => segment === right[index] || segment === ":param" || right[index] === ":param");
};

test("every endpoint the browser calls exists or is explicitly deferred", () => {
  const routes = backendRoutes();
  const deferred = (path: string) => deferredEndpoints.some((prefix) => path === prefix || path.startsWith(`${prefix}/`) || routeMatches(prefix, path));
  const missing = frontendPaths().filter((path) => !routes.some((route) => routeMatches(route, path)) && !deferred(path));
  assert.deepEqual(missing, []);
  // An entry is shipped once a backend route matches it exactly; nested routes may ship separately.
  const shipped = deferredEndpoints.filter((prefix) => routes.some((route) => routeMatches(prefix, route)));
  assert.deepEqual(shipped, [], "remove implemented endpoints from deferredEndpoints");
});

test("the live check script only reads from the provider", () => {
  const source = read("backend/src/scripts/evomi-check.ts");
  for (const method of ["createCustomer", "changeBalance", "resetResidentialKey"]) assert.equal(source.includes(method), false, method);
});

// Frontend modules are imported by path at runtime; these describe only what the tests use.
type Settings = Record<string, unknown> & { country: string; cities: string[] };
interface ProxyConfigModule {
  MAX_STICKY_MINUTES: number;
  MAX_LINES: number;
  SEED: RegExp;
  LINE_FORMATS: { value: string }[];
  DEFAULT_SETTINGS: Settings;
  readSettings(raw: unknown): Settings;
  listRequest(settings: Settings, credentials: object, seed: string): Record<string, unknown>;
}
interface LocationModule {
  perCountry(list: string): boolean;
  stillApplies(list: string, requestedFor: string, nowChosen: string): boolean;
  keepListed(values: string[], options: { code: string; name: string; count: number }[]): string[];
  placeLabel(option: { code: string; name: string; count: number }): string;
}
const proxyConfigModule = () => import(join(root, "frontend/src/lib/proxyConfig.ts")) as Promise<ProxyConfigModule>;
const locationModule = () => import(join(root, "frontend/src/lib/locationOptions.ts")) as Promise<LocationModule>;
const PROXIES_PAGE = "frontend/src/features/app/proxies/ProxiesPage.tsx";

test("frontend gateway limits and choices match the backend", async () => {
  const { MAX_STICKY_MINUTES, MAX_LINES } = await proxyConfigModule();
  const types = read("frontend/src/lib/types.ts");
  const lines = read("backend/src/customer/proxy-lines.ts");
  const routes = read("backend/src/customer/routes.ts");
  const union = (name: string) => [...(new RegExp(`type ${name} = ([^;]+);`, "u").exec(types)?.[1] ?? "").matchAll(/'([^']+)'/gu)].map((match) => match[1]).sort();
  const keys = (source: string, name: string) => [...(new RegExp(`const ${name} = \\{([^}]+)\\}`, "u").exec(source)?.[1] ?? "").matchAll(/"?([\w]+)"?:/gu)].map((match) => match[1]).sort();
  assert.equal(String(MAX_STICKY_MINUTES), /MAX_SESSION_MINUTES = (\d+)/u.exec(lines)?.[1]);
  assert.equal(MAX_LINES, 100);
  assert.deepEqual(union("GatewayUsageRange"), keys(routes, "USAGE_RANGES"));
  assert.deepEqual(union("GatewaySessionType"), keys(lines, "SESSION_TYPES"));
  assert.ok(union("GatewayUsageRange").length === 3 && union("GatewaySessionType").length === 3);
});

test("the proxies page gets its lines from the server, sending listed codes unchanged", async () => {
  const { listRequest, SEED, LINE_FORMATS, DEFAULT_SETTINGS } = await proxyConfigModule();
  const lines = read("backend/src/customer/proxy-lines.ts");
  assert.match(read(PROXIES_PAGE), /api\.user\.getGatewayProxyList\(/u, "lines come from the server, which validates every value");
  for (const path of files("frontend/src", /\.(ts|tsx)$/u)) {
    assert.equal(/_session-|_country-|_city-|_lifetime-/u.test(read(path)), false, `${path}: the browser never builds gateway passwords itself`);
  }
  const credentials = { host: "gw.test", portHttp: 1000, portSocks5: 1002, username: "u" };
  const request = listRequest({ ...DEFAULT_SETTINGS, cities: [".capaccio", "north.west"] }, credentials, "abcd1234");
  assert.equal(request.cities, ".capaccio,north.west", "city codes are sent as listed");
  // The browser's seed rule matches the server's, so a kept seed is always accepted.
  assert.equal(`/${SEED.source}/`, /\/\^\[0-9a-f\]\{8,32\}\$\//u.exec(lines)?.[0]);
  // Every format the page offers is one the server builds.
  const built = [...(/format !== "([^"]+)" && format !== "([^"]+)"/u.exec(lines) ?? [])].slice(1).sort();
  assert.deepEqual(LINE_FORMATS.map((format) => format.value).sort(), built);
});

test("the browser normalizes typed place names exactly as the server does", async () => {
  const { placeCode } = await import("../src/customer/proxy-lines.ts");
  const frontendModule = join(root, "frontend/src/lib/locationCodes.ts");
  const { nameDerivedCode } = await import(frontendModule) as { nameDerivedCode: (name: string) => string };
  for (const name of ["New York", " Capaccio", "North-West", "İstanbul", "São Paulo", "  Los   Angeles  ", "L'Aquila"]) {
    assert.equal(nameDerivedCode(name), placeCode(name), name);
  }
});

test("remembered cities are normalized on load and re-checked without racing the customer", async () => {
  const { readSettings } = await proxyConfigModule();
  const { keepListed } = await locationModule();
  assert.deepEqual(readSettings({ targeting: "filters", scope: "country", country: "US", city: "New York" }).cities, ["new.york"]);
  assert.deepEqual(keepListed(["new.york", "atlantis"], [{ code: "new.york", name: "New York", count: 0 }]), ["new.york"]);
  const page = read(PROXIES_PAGE);
  const check = page.slice(page.indexOf("const rememberedCountry = "), page.indexOf("async function openList"));
  assert.match(check, /current\.country === rememberedCountry && current\.cities === before \?/u, "writes only if the customer has not changed country or cities");
  assert.match(check, /setLocationNotice\(/u, "a removed or unverifiable city is reported, not silently dropped");
});

test("the proxies page ignores a city or ISP list for a country the customer has left", async () => {
  const { stillApplies, perCountry } = await locationModule();
  assert.deepEqual(["city", "isp", "region", "continent", "asn"].map((list) => perCountry(list)), [true, true, true, false, false]);
  assert.equal(stillApplies("city", "DE", "US"), false);
  const page = read(PROXIES_PAGE);
  const load = page.slice(page.indexOf("async function openList"), page.indexOf("useEffect", page.indexOf("async function openList")));
  assert.match(load, /if \(!stillApplies\(list, country, chosenCountry\.current\)\) return;\n\s+setLists/u);
});

test("rotating lines keep every selected city and countries without a reported count show no zero", async () => {
  const { DEFAULT_SETTINGS } = await proxyConfigModule();
  const { placeLabel } = await locationModule();
  // The server builds one rotating line per selected value; the page sends every selected city.
  assert.match(read("backend/src/customer/proxy-lines.ts"), /options\.type === "rotating" \? Math\.max\(1, \.\.\.lists\.map\(\(list\) => list\.length\)\)/u);
  assert.equal(DEFAULT_SETTINGS.country, "US", "the default country uses the listed code");
  // A zero count means "not reported"; no "0 IPs".
  assert.equal(placeLabel({ code: "AX", name: "Åland Islands", count: 0 }), "Åland Islands");
  assert.equal(placeLabel({ code: "US", name: "United States", count: 1200 }), "United States (1,200 IPs)");
});

test("the limits the browser shows match the ones the server enforces", async () => {
  const { inputRules: rules } = await import(join(root, "frontend/src/lib/inputRules.ts")) as { inputRules: Record<string, { minLength?: number; maxLength?: number; min?: number; max?: number }> };
  const has = (path: string, pattern: RegExp, what: string) => assert.match(read(path), pattern, what);
  has("backend/src/http/validation.ts", new RegExp(`requireAdminNote\\(body: unknown, minLength = ${rules.adminInvestigationNote.minLength}\\)`, "u"), "default admin note minimum");
  has("backend/src/http/validation.ts", new RegExp(`notes\\.length > ${rules.adminNote.maxLength}\\b`, "u"), "admin note maximum");
  assert.equal(rules.adminInvestigationNote.maxLength, rules.adminNote.maxLength);
  const shortNote = new RegExp(`requireAdminNote\\(request\\.body, ${rules.adminNote.minLength}\\)`, "u");
  const transactions = read("backend/src/admin/transactions.ts");
  const reject = transactions.slice(transactions.indexOf('"/transactions/:id/reject"'), transactions.indexOf("router.", transactions.indexOf('"/transactions/:id/reject"') + 10));
  assert.match(reject, shortNote, "/transactions/:id/reject takes a short note");
  // Adding and removing traffic share one handler, so both take the same short note.
  const provider = read("backend/src/admin/provider.ts");
  for (const direction of ["add", "remove"]) assert.match(provider, new RegExp(`router\\.post\\("/users/:id/traffic/${direction}", changeTraffic\\("${direction}"\\)\\)`, "u"), direction);
  assert.match(provider.slice(provider.indexOf("const changeTraffic"), provider.indexOf('router.post("/users/:id/traffic/add"')), shortNote, "traffic changes take a short note");
  has("backend/src/admin/provider.ts", new RegExp(`amountGb < ${rules.trafficAdjustment.min} \\|\\| amountGb > ${rules.trafficAdjustment.max}\\)`, "u"), "manual traffic range");
  has("backend/src/auth/routes.ts", new RegExp(`password\\.length < ${rules.password.minLength} \\|\\| password\\.length > ${rules.password.maxLength}`, "u"), "password length");
  has("backend/src/auth/routes.ts", new RegExp(`fullName\\.length > ${rules.fullName.maxLength}`, "u"), "name length");
  has("backend/src/auth/routes.ts", new RegExp(`email\\.length > ${rules.email.maxLength}`, "u"), "email length");
  has("backend/src/billing/binance-payments.ts", new RegExp(`reason\\.length < ${rules.binanceRejectionReason.minLength} \\|\\| reason\\.length > ${rules.binanceRejectionReason.maxLength}`, "u"), "rejection reason");
  has("backend/src/billing/binance-payments.ts", new RegExp(`\\{${rules.binanceTransactionId.minLength},${rules.binanceTransactionId.maxLength}\\}`, "u"), "Binance transaction ID");
  has("backend/src/billing/binance-settings.ts", new RegExp(`PAY_ID_PATTERN = .*\\{${rules.binancePayId.minLength},${rules.binancePayId.maxLength}\\}`, "u"), "Pay ID");
  has("backend/src/billing/binance-settings.ts", new RegExp(`CREDENTIAL_PATTERN = .*\\{${rules.binanceCredential.minLength},${rules.binanceCredential.maxLength}\\}`, "u"), "API credentials");
  has("backend/src/billing/cdk-admin.ts", new RegExp(`MAX_BATCH_QUANTITY = ${rules.cdkQuantity.max};`, "u"), "codes per batch");
  has("backend/src/billing/cdk-admin.ts", new RegExp(`MAX_CODE_GB = ${rules.cdkAmount.max};`, "u"), "GB per code");
  has("backend/src/billing/cdk-admin.ts", new RegExp(`label\\.trim\\(\\)\\.length > ${rules.cdkLabel.maxLength}`, "u"), "batch label");
  has("backend/src/billing/coupons.ts", new RegExp(`COUPON_CODE_PATTERN = .*\\{${rules.couponCode.minLength},${rules.couponCode.maxLength}\\}`, "u"), "coupon code");
  has("backend/src/billing/coupons.ts", new RegExp(`label\\.length > ${rules.couponLabel.maxLength}\\)`, "u"), "coupon label");
  has("backend/src/billing/coupons.ts", new RegExp(`COUPON_MIN_GB = ${rules.couponTrafficRange.min};[\\s\\S]*COUPON_MAX_GB = ${rules.couponTrafficRange.max};`, "u"), "coupon traffic range");
  has("backend/src/billing/coupons.ts", new RegExp(`discountPercent < ${rules.couponDiscount.min} \\|\\| config\\.discountPercent > ${rules.couponDiscount.max}\\)`, "u"), "coupon discount");
  has("backend/src/billing/coupons.ts", new RegExp(`perUserLimit > ${rules.couponPerUser.max}\\)`, "u"), "coupon per-user limit");
  has("backend/src/billing/coupons.ts", /maxUses > 1_000_000\)/u, "coupon total uses");
  assert.equal(rules.couponMaxUses.max, 1_000_000);
});

test("every admin note field takes its limits from the shared rules", () => {
  const consoleSource = files("frontend/src/features/admin", /\.tsx$/u).map(read).join("\n");
  assert.equal(/minLength=\{10\}|maxLength=\{500\}/u.test(consoleSource), false, "no hand-written note limits that drift from the server");
  for (const id of ["hint-traffic-amount", "hint-traffic-note", "hint-provision-notes", "hint-binance-reason", "hint-binance-fulfil-notes", "hint-resolution-notes"]) {
    assert.ok(consoleSource.includes(`id="${id}"`) && consoleSource.includes(`aria-describedby="${id}"`), `${id} has a tooltip linked to its field`);
  }
});
