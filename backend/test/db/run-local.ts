import { spawnSync } from "node:child_process";
import { loadConfig, loadLocalEnv } from "../../src/config.ts";

// Runs the PostgreSQL tier in the `opproxy_test` schema of the database in backend/.env.
// The application's own tables live in another schema and are never touched.
const env: NodeJS.ProcessEnv = {};
loadLocalEnv(env);
const url = new URL(loadConfig(env).databaseUrl);
if (url.searchParams.get("schema") === "opproxy_test") throw new Error("DATABASE_URL already points at the test schema.");
url.searchParams.set("schema", "opproxy_test");
const result = spawnSync("pnpm run test:db:url", { shell: true, stdio: "inherit", env: { ...process.env, TEST_DATABASE_URL: url.toString() } });
process.exitCode = result.status ?? 1;
