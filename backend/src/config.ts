import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// The one place the backend reads its environment. Importing this module has no side effects:
// entry points call loadLocalEnv() explicitly, so tests never pick up a developer's .env.

/** Adds KEY=value lines from a file. Values already present in the environment win. */
export function loadEnvFile(path: string, env: NodeJS.ProcessEnv = process.env): void {
  if (!existsSync(path)) return;
  for (const rawLine of readFileSync(path, "utf8").split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    env[key] ??= line.slice(separator + 1).trim().replace(/^(['"])(.*)\1$/u, "$2");
  }
}

/**
 * Loads backend/.env whether a command runs from the backend folder or the repository root.
 * Under NODE_ENV=test it does nothing, so a test that starts a script never reads real credentials.
 */
export function loadLocalEnv(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV === "test") return;
  loadEnvFile(resolve(process.cwd(), ".env"), env);
  loadEnvFile(resolve(process.cwd(), "backend", ".env"), env);
}

/** A switch must be exactly "true" or "false" so a typo can never enable a live write. */
function flag(env: NodeJS.ProcessEnv, name: string): boolean {
  const value = env[name]?.trim();
  if (value === undefined || value === "" || value === "false") return false;
  if (value === "true") return true;
  throw new Error(`${name} must be either true or false.`);
}

function integer(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number): number {
  const value = Number(env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} must be an integer from ${min} to ${max}.`);
  return value;
}

/** The provider's residential gateway, used only while PROXY_HOST is unset. */
export const PROVIDER_GATEWAY_HOST = "rp.evomi.com";

export function loadConfig(env: NodeJS.ProcessEnv) {
  const frontendOrigin = env.FRONTEND_ORIGIN ?? "http://localhost:3001";
  try { new URL(frontendOrigin); } catch { throw new Error("FRONTEND_ORIGIN must be a valid URL."); }
  // "1740678167, 1203068928" → two chats; blanks and repeats are dropped. TELEGRAM_CHAT_IDS is accepted as the same list.
  const telegramChatIds = [...new Set([env.TELEGRAM_CHAT_ID, env.TELEGRAM_CHAT_IDS].join(",").split(",").map((id) => id.trim()).filter(Boolean))];
  // Customers see this name, so it must be our own TLS endpoint, never the provider's certificate host.
  const proxyHttpsHost = env.PROXY_HTTPS_HOST ?? "";
  if (proxyHttpsHost && (!/^[a-z0-9.-]{1,253}$/iu.test(proxyHttpsHost) || /evomi/iu.test(proxyHttpsHost))) {
    throw new Error("PROXY_HTTPS_HOST must be a plain hostname under your own domain, never the provider's.");
  }
  const evomiBaseUrl = env.EVOMI_API_BASE_URL ?? "https://reseller.evomi.com";
  try { new URL(evomiBaseUrl); } catch { throw new Error("EVOMI_API_BASE_URL must be a valid URL."); }
  // The reseller key travels in a header, so production only talks to the provider over TLS.
  if (env.NODE_ENV === "production" && new URL(evomiBaseUrl).protocol !== "https:") throw new Error("EVOMI_API_BASE_URL must use https in production.");

  return {
    production: env.NODE_ENV === "production",
    // 127.0.0.1, not "localhost": Node may resolve localhost to IPv6 ::1 only, and a proxy forwarding to 127.0.0.1 is refused.
    host: env.HOST || "127.0.0.1",
    port: integer(env, "PORT", 3000, 1, 65535),
    databaseUrl: env.DATABASE_URL ?? "",
    frontendOrigin,
    // Number of reverse proxies in front of the API; 0 means requests arrive directly.
    trustProxyHops: integer(env, "TRUST_PROXY_HOPS", 0, 0, 10),
    // Temporary: with no PROXY_HOST, customers get the provider's own residential gateway (HTTP 1000, SOCKS5 1002).
    // This shows the provider's hostname in proxy lines; set PROXY_HOST to a host on your own domain to hide it.
    proxyHost: env.PROXY_HOST?.trim() || PROVIDER_GATEWAY_HOST,
    proxyHostIsProvider: !env.PROXY_HOST?.trim(),
    // Optional HTTPS gateway host; its certificate must match the name, so it is configured separately.
    proxyHttpsHost,
    proxyKeyEncryptionKey: env.PROXY_KEY_ENCRYPTION_KEY ?? "",
    // Also on whenever the site is served over https, so a deployment that forgets NODE_ENV still marks them Secure.
    secureCookies: env.NODE_ENV === "production" || frontendOrigin.startsWith("https:"),
    cookieName: "opproxy_session",
    sessionHours: 24,
    evomi: {
      apiBaseUrl: evomiBaseUrl,
      resellerKey: env.EVOMI_RESELLER_KEY ?? "",
      // Every provider write (create, balance, key reset) is refused unless this is true.
      writesEnabled: flag(env, "EVOMI_WRITES_ENABLED"),
      // Balance writes additionally wait for the controlled MB conversion test.
      balanceUnitConfirmed: flag(env, "EVOMI_BALANCE_UNIT_CONFIRMED"),
    },
    // Operator alerts; both values or neither. Nothing is queued or sent without them.
    // TELEGRAM_CHAT_ID may list several chats separated by commas; each gets every alert.
    telegram: {
      botToken: env.TELEGRAM_BOT_TOKEN ?? "",
      chatIds: telegramChatIds,
      enabled: Boolean(env.TELEGRAM_BOT_TOKEN && telegramChatIds.length > 0),
    },
  } as const;
}

export type Config = ReturnType<typeof loadConfig>;

/** Stricter checks for a server about to accept traffic. */
export function validateStartupConfig(config: Config, env: NodeJS.ProcessEnv = process.env): void {
  if (!config.databaseUrl) throw new Error("DATABASE_URL is missing. Set it in your backend environment manager.");
  if (!/^postgres(ql)?:\/\//u.test(config.databaseUrl)) throw new Error("DATABASE_URL must be a PostgreSQL URL.");
  if (!config.evomi.resellerKey) throw new Error("EVOMI_RESELLER_KEY is missing. Set it in your backend environment manager.");
  if (!/^[0-9a-fA-F]{64}$/u.test(config.proxyKeyEncryptionKey)) {
    throw new Error("PROXY_KEY_ENCRYPTION_KEY must be 64 hexadecimal characters.");
  }
  if (config.production && !env.TURNSTILE_SECRET_KEY) {
    throw new Error("TURNSTILE_SECRET_KEY is required in production.");
  }
  const { botToken, chatIds } = config.telegram;
  if (Boolean(botToken) !== chatIds.length > 0) throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID together, or neither.");
  if (botToken && !/^\d{5,}:[A-Za-z0-9_-]{30,}$/u.test(botToken)) throw new Error("TELEGRAM_BOT_TOKEN does not look like a bot token.");
  if (chatIds.length > 10) throw new Error("TELEGRAM_CHAT_ID can list at most 10 chats.");
  if (chatIds.some((id) => !/^(-?\d{1,20}|@[A-Za-z0-9_]{5,64})$/u.test(id))) {
    throw new Error("TELEGRAM_CHAT_ID must be numeric chat IDs or @channel names, separated by commas.");
  }
  if (config.evomi.balanceUnitConfirmed && !config.evomi.writesEnabled) {
    throw new Error("EVOMI_BALANCE_UNIT_CONFIRMED needs EVOMI_WRITES_ENABLED=true; balance writes are provider writes.");
  }
}

/**
 * Settings that work but are unsafe for a public deployment, as startup warnings. A site served over https counts as
 * public whatever NODE_ENV says.
 */
export function deploymentWarnings(config: Config): string[] {
  const warnings: string[] = [];
  const isPublic = config.frontendOrigin.startsWith("https:");
  if (isPublic && !config.production) {
    warnings.push("NODE_ENV is not production on an https site: Turnstile is not verified and production checks are off. Set NODE_ENV=production.");
  }
  const loopback = ["127.0.0.1", "::1", "localhost"].includes(config.host);
  if ((config.production || isPublic) && loopback && config.trustProxyHops === 0) {
    warnings.push("TRUST_PROXY_HOPS is 0 behind a loopback bind: every client shares the proxy's IP, so login throttles are per email for everyone. Set it to the number of reverse proxies (1 for nginx alone).");
  }
  return warnings;
}
