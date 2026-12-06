import { loadConfig, loadLocalEnv } from "../config.ts";
import { createEvomiClient, EvomiError } from "../provider/evomi-client.ts";

// Read-only Evomi health check: account info and residential targeting data. It never writes.
// `--samples` prints a few targeting values; `--usage <username>` prints one sub-user's usage totals.
loadLocalEnv();
const config = loadConfig(process.env);
const evomi = createEvomiClient({ apiBaseUrl: config.evomi.apiBaseUrl, resellerKey: config.evomi.resellerKey });

try {
  const account = await evomi.getAccount();
  const residential = account.data.products.residential?.balance;
  console.log(`account: ok (residential reseller balance ${residential ?? "unknown"} MB)`);
  const settings = await evomi.getResidentialProxySettings();
  console.log(`residential targeting: ${Object.keys(settings.data.countries).length} countries, ${settings.data.cities.data.length} cities, ${settings.data.regions.data.length} regions, ${settings.data.asn.length} ASNs`);
  if (process.argv.includes("--samples")) {
    const sample = (values: string[]) => values.slice(0, 5).join(", ") || "none";
    console.log(`regions: ${sample(settings.data.regions.data.map((item) => item.name))}`);
    console.log(`continents: ${sample(Object.entries(settings.data.continents).map(([key, item]) => `${key} (${item.name})`))}`);
    console.log(`isp keys: ${sample(Object.entries(settings.data.isp).map(([key, item]) => `${key} (${item.label})`))}`);
    console.log(`asns: ${sample(settings.data.asn)}`);
  }
  const usageIndex = process.argv.indexOf("--usage");
  if (usageIndex !== -1) {
    const username = process.argv[usageIndex + 1];
    if (!username) throw new Error("--usage needs a sub-user username.");
    const usage = await evomi.getUsage(username, "7d", "day");
    for (const product of usage.data.products) {
      const labels = Object.entries(product.stats).slice(0, 3).map(([label, amount]) => `${label}=${amount}`).join(", ");
      console.log(`usage ${product.name}: total ${product.totalBandwidth}; ${labels || "no rows"}`);
    }
  }
  console.log(`writes: ${config.evomi.writesEnabled ? "ENABLED" : "disabled"}; balance unit confirmed: ${config.evomi.balanceUnitConfirmed ? "yes" : "no"}`);
} catch (error) {
  console.error(error instanceof EvomiError ? `Evomi check failed: ${error.code}${error.upstreamStatus ? ` (HTTP ${error.upstreamStatus})` : ""}` : "Evomi check failed.");
  process.exitCode = 1;
}
