import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { deploymentWarnings, loadConfig, loadEnvFile, loadLocalEnv, validateStartupConfig } from "../src/config.ts";

const valid = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/opproxy",
  EVOMI_RESELLER_KEY: "reseller",
  PROXY_KEY_ENCRYPTION_KEY: "ab".repeat(32),
};

const validate = (env: NodeJS.ProcessEnv) => validateStartupConfig(loadConfig(env), env);

test("port, proxy hops, and URLs are validated when configuration loads", () => {
  for (const PORT of ["0", "65536", "80.5", "abc"]) assert.throws(() => loadConfig({ PORT }), /PORT/u);
  assert.equal(loadConfig({ PORT: "65535" }).port, 65535);
  assert.throws(() => loadConfig({ FRONTEND_ORIGIN: "not a url" }), /FRONTEND_ORIGIN/u);
  assert.throws(() => loadConfig({ EVOMI_API_BASE_URL: "nope" }), /EVOMI_API_BASE_URL/u);
  assert.throws(() => loadConfig({ TRUST_PROXY_HOPS: "-1" }), /TRUST_PROXY_HOPS/u);
  assert.equal(loadConfig({}).trustProxyHops, 0);
  assert.equal(loadConfig({ TRUST_PROXY_HOPS: "1" }).trustProxyHops, 1);
  assert.equal(loadConfig({}).frontendOrigin, "http://localhost:3001");
  assert.equal(loadConfig({}).evomi.apiBaseUrl, "https://reseller.evomi.com");
});

test("the API binds to IPv4 loopback by default, never the ambiguous localhost", () => {
  assert.equal(loadConfig({}).host, "127.0.0.1");
  assert.equal(loadConfig({ HOST: "" }).host, "127.0.0.1");
  assert.equal(loadConfig({ HOST: "0.0.0.0" }).host, "0.0.0.0");
});

test("provider write switches default off and accept only exact values", () => {
  const defaults = loadConfig({});
  assert.equal(defaults.evomi.writesEnabled, false);
  assert.equal(defaults.evomi.balanceUnitConfirmed, false);
  assert.equal(loadConfig({ EVOMI_WRITES_ENABLED: "true" }).evomi.writesEnabled, true);
  assert.equal(loadConfig({ EVOMI_WRITES_ENABLED: "false" }).evomi.writesEnabled, false);
  assert.equal(loadConfig({ EVOMI_WRITES_ENABLED: "" }).evomi.writesEnabled, false);
  // A typo must stop the server rather than silently choose a mode.
  for (const value of ["TRUE", "1", "yes", "on"]) {
    assert.throws(() => loadConfig({ EVOMI_WRITES_ENABLED: value }), /EVOMI_WRITES_ENABLED must be either true or false/u);
    assert.throws(() => loadConfig({ EVOMI_BALANCE_UNIT_CONFIRMED: value }), /EVOMI_BALANCE_UNIT_CONFIRMED must be either true or false/u);
  }
});

test("secure cookies follow production mode", () => {
  assert.equal(loadConfig({ NODE_ENV: "production" }).secureCookies, true);
  assert.equal(loadConfig({ NODE_ENV: "development" }).secureCookies, false);
  assert.equal(loadConfig({ NODE_ENV: "development", FRONTEND_ORIGIN: "https://panel.example.com" }).secureCookies, true, "an https site always gets Secure cookies");
});

test("startup requires a PostgreSQL URL, a reseller key, and a 64-hex encryption key", () => {
  validate(valid);
  validate({ ...valid, DATABASE_URL: "postgres://localhost/opproxy" });
  assert.throws(() => validate({ ...valid, DATABASE_URL: "" }), /DATABASE_URL is missing/u);
  assert.throws(() => validate({ ...valid, DATABASE_URL: "mysql://localhost/db" }), /PostgreSQL/u);
  assert.throws(() => validate({ ...valid, EVOMI_RESELLER_KEY: "" }), /EVOMI_RESELLER_KEY/u);
  for (const key of ["ab".repeat(31), "zz".repeat(32), "ab".repeat(33)]) {
    assert.throws(() => validate({ ...valid, PROXY_KEY_ENCRYPTION_KEY: key }), /64 hexadecimal/u);
  }
});

test("production startup requires a Turnstile secret", () => {
  assert.throws(() => validate({ ...valid, NODE_ENV: "production" }), /TURNSTILE_SECRET_KEY/u);
  validate({ ...valid, NODE_ENV: "production", TURNSTILE_SECRET_KEY: "secret" });
});

test("balance writes cannot be confirmed while provider writes are off", () => {
  assert.throws(() => validate({ ...valid, EVOMI_BALANCE_UNIT_CONFIRMED: "true" }), /needs EVOMI_WRITES_ENABLED=true/u);
  validate({ ...valid, EVOMI_BALANCE_UNIT_CONFIRMED: "true", EVOMI_WRITES_ENABLED: "true" });
});

test("env files fill only missing values, and tests never load the local .env", () => {
  const dir = mkdtempSync(join(tmpdir(), "opproxy-env-"));
  try {
    const file = join(dir, ".env");
    writeFileSync(file, "# comment\nFROM_FILE='quoted value'\nALREADY_SET=file\n=ignored\nBROKEN\n");
    const env: NodeJS.ProcessEnv = { ALREADY_SET: "injected" };
    loadEnvFile(file, env);
    assert.equal(env.FROM_FILE, "quoted value");
    assert.equal(env.ALREADY_SET, "injected");
    assert.equal("BROKEN" in env, false);

    const testEnv: NodeJS.ProcessEnv = { NODE_ENV: "test" };
    loadLocalEnv(testEnv);
    assert.deepEqual(testEnv, { NODE_ENV: "test" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the HTTPS gateway host is optional and must be our own plain hostname", () => {
  assert.equal(loadConfig({}).proxyHttpsHost, "");
  assert.equal(loadConfig({ PROXY_HTTPS_HOST: "secure.example.com" }).proxyHttpsHost, "secure.example.com");
  for (const PROXY_HTTPS_HOST of ["rp.evomi-proxy.com", "RP.EVOMI-PROXY.COM", "https://secure.example.com", "secure.example.com:1001", "a b"]) {
    assert.throws(() => loadConfig({ PROXY_HTTPS_HOST }), /PROXY_HTTPS_HOST/u, PROXY_HTTPS_HOST);
  }
});

test("unsafe public-deployment settings are named at startup", () => {
  const https = { FRONTEND_ORIGIN: "https://panel.example.com" };
  assert.deepEqual(deploymentWarnings(loadConfig({ NODE_ENV: "production", ...https, TRUST_PROXY_HOPS: "1" })), []);
  assert.match(deploymentWarnings(loadConfig({ NODE_ENV: "development", ...https, TRUST_PROXY_HOPS: "1" })).join(" "), /NODE_ENV is not production/u);
  assert.match(deploymentWarnings(loadConfig({ NODE_ENV: "production", ...https })).join(" "), /TRUST_PROXY_HOPS is 0/u);
  assert.deepEqual(deploymentWarnings(loadConfig({})), [], "a local development setup is fine as it is");
});
