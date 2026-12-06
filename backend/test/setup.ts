// Preloaded with `node --import` before any test module. It isolates the suite
// from a developer's real database, reseller key, and the public internet.
process.env.NODE_ENV = "test";

const databaseTests = process.env.OPPROXY_DB_TESTS === "1";
if (databaseTests) {
  const testUrl = process.env.TEST_DATABASE_URL ?? "";
  const parsed = testUrl ? new URL(testUrl) : null;
  // Either the database or the schema (Prisma's ?schema=) must be named as a test target.
  if (!parsed || !(/test/iu.test(parsed.pathname) || /test/iu.test(parsed.searchParams.get("schema") ?? ""))) {
    throw new Error("Database tests need TEST_DATABASE_URL whose database name or ?schema= contains 'test'.");
  }
  process.env.DATABASE_URL = testUrl;
} else {
  // An unroutable URL makes any accidental Prisma query fail instead of reaching a real database.
  process.env.DATABASE_URL = "postgresql://blocked:blocked@127.0.0.1:9/blocked_by_test_setup";
}

process.env.EVOMI_RESELLER_KEY = "";
process.env.EVOMI_API_BASE_URL = "http://127.0.0.1:9";
process.env.PROXY_KEY_ENCRYPTION_KEY = "0123456789abcdef".repeat(4);
for (const name of ["EVOMI_BALANCE_UNIT_CONFIRMED", "EVOMI_WRITES_ENABLED", "TRUST_PROXY_HOPS", "TURNSTILE_SECRET_KEY", "TURNSTILE_DISABLED", "TURNSTILE_ALLOWED_HOSTNAMES", "LOG_REQUESTS", "PROXY_HOST", "HOST", "PORT", "FRONTEND_ORIGIN"]) {
  delete process.env[name];
}

// Only loopback traffic (the app under test) may leave the process.
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
    throw new Error(`Unexpected network request to ${url.hostname} during tests.`);
  }
  return realFetch(input, init);
}) as typeof fetch;
