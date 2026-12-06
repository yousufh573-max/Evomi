import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// Database tests run against a disposable PostgreSQL database and truncate it.
// Refuse anything that could be the developer's real database.
process.env.OPPROXY_DB_TESTS = "1";
const testUrl = process.env.TEST_DATABASE_URL ?? "";
if (!testUrl) throw new Error("Set TEST_DATABASE_URL to a disposable PostgreSQL database to run pnpm test:db.");
for (const path of [resolve(process.cwd(), ".env"), resolve(process.cwd(), "backend", ".env")]) {
  if (!existsSync(path)) continue;
  const configured = /^DATABASE_URL=(.*)$/mu.exec(readFileSync(path, "utf8"))?.[1]?.trim().replace(/^(['"])(.*)\1$/u, "$2");
  if (configured && configured === testUrl) throw new Error("TEST_DATABASE_URL must not be the DATABASE_URL from your .env file.");
}
if (process.env.DATABASE_URL && process.env.DATABASE_URL === testUrl) {
  throw new Error("TEST_DATABASE_URL must differ from the injected DATABASE_URL.");
}

await import("../setup.ts");
