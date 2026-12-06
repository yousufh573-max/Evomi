import { createApp } from "./app.ts";
import { deploymentWarnings, loadConfig, loadLocalEnv, type Config, validateStartupConfig } from "./config.ts";
import { createDb } from "./db.ts";
import { logReady, logStartupFailure, logStartupWarning } from "./logger.ts";
import { startHousekeeping } from "./platform/housekeeping.ts";
import { createNotifier, startNotificationSender } from "./platform/notifications.ts";
import { startTelegramBot } from "./platform/telegram-bot.ts";
import { createEvomiClient, EvomiError } from "./provider/evomi-client.ts";
import { startReconciliation } from "./provider/reconciliation.ts";
import { createProviderService } from "./provider/service.ts";
import { createCorrections } from "./billing/corrections.ts";
import { createCdkService, startCdkRecovery } from "./billing/cdks.ts";
import { createFulfilment } from "./billing/fulfilment.ts";
import { createBinance, startBinanceWorker } from "./billing/binance-payments.ts";

const SHUTDOWN_TIMEOUT_MS = 10_000;
const DB_CONNECT_ATTEMPTS = 3;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A remote database can refuse one connection; retry briefly before giving up. */
async function connectDatabase(db: ReturnType<typeof createDb>) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await db.$connect();
      await db.platformSettings.findFirst({ select: { id: true } });
      return;
    } catch (error) {
      if (attempt >= DB_CONNECT_ATTEMPTS) throw error;
      await wait(1000 * attempt);
    }
  }
}

/** One read-only call so a bad reseller key is reported at startup, not on a customer's first request. */
function checkProvider(evomi: ReturnType<typeof createEvomiClient>, config: Config) {
  evomi.getAccount().then(
    () => {
      if (!config.evomi.writesEnabled) logStartupWarning("Evomi writes are disabled (EVOMI_WRITES_ENABLED is not true). Provisioning and credits will be refused.");
    },
    (error: unknown) => {
      if (error instanceof EvomiError && error.code === "EVOMI_AUTH_REJECTED") {
        logStartupWarning(`Evomi rejected EVOMI_RESELLER_KEY (HTTP ${error.upstreamStatus}). Provider routes will fail until the key is corrected and the backend restarted.`);
      } else {
        logStartupWarning(`Evomi account check failed (${error instanceof EvomiError ? error.code : "unknown error"}). Provider routes may be unavailable.`);
      }
    },
  );
}

async function main() {
  loadLocalEnv();
  const config = loadConfig(process.env);
  validateStartupConfig(config);

  const db = createDb(config.databaseUrl);
  try {
    await connectDatabase(db);
  } catch (error) {
    await db.$disconnect();
    if (!config.production && error instanceof Error) logStartupFailure(`Cause: ${error.name}`);
    throw new Error("Database is unavailable or schema is not ready. Check DATABASE_URL and run pnpm migrate.");
  }

  const evomi = createEvomiClient({ apiBaseUrl: config.evomi.apiBaseUrl, resellerKey: config.evomi.resellerKey });
  const deps = { db, evomi, config, env: process.env, fetch, now: () => new Date() };
  const app = createApp(deps);
  const stopHousekeeping = startHousekeeping(deps);
  const stopNotifications = startNotificationSender(deps);
  const stopTelegramBot = startTelegramBot(deps);
  for (const warning of deploymentWarnings(config)) logStartupWarning(warning);
  if (config.proxyHostIsProvider) logStartupWarning(`PROXY_HOST is not set; proxy lines use the provider gateway ${config.proxyHost}. Set PROXY_HOST to your own hostname to keep it private.`);
  if (!config.telegram.enabled) logStartupWarning("Telegram alerts are off (TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not set).");
  const stopReconciliation = startReconciliation({ db, evomi, config, now: () => new Date() });
  const provider = createProviderService(deps);
  const fulfilment = createFulfilment(deps, provider);
  const stopCdkRecovery = startCdkRecovery(createCdkService(deps, fulfilment, createCorrections(deps, provider)));
  const stopBinanceWorker = startBinanceWorker(createBinance(deps, fulfilment).payments);
  const stopWorkers = () => Promise.all([stopHousekeeping(), stopReconciliation(), stopCdkRecovery(), stopBinanceWorker(), stopNotifications(), stopTelegramBot()]);

  const server = app.listen(config.port, config.host, () => {
    logReady(config.host, config.port);
    checkProvider(evomi, config);
    void createNotifier(deps).notifyStarted(config.port);
  });
  server.on("error", (error) => {
    logStartupFailure(error.message);
    process.exitCode = 1;
    void stopWorkers().then(() => db.$disconnect());
  });

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    // In-flight requests get a bounded window; a stuck connection must not keep the process alive.
    const force = setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS);
    force.unref();
    server.close(() => {
      void stopWorkers().then(() => db.$disconnect()).finally(() => clearTimeout(force));
    });
    server.closeIdleConnections();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch((error: unknown) => {
  logStartupFailure(error instanceof Error ? error.message : "Backend configuration is invalid.");
  process.exitCode = 1;
});
