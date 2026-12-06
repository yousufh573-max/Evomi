import type { PrismaClient } from "@prisma/client";
import type { EvomiClient } from "./provider/evomi-client.ts";
import type { Config } from "./config.ts";

// Everything with side effects that the application reaches for. Production
// passes the real singletons; tests pass in-memory fakes and a fixed clock.
export type AppDeps = {
  db: PrismaClient;
  evomi: EvomiClient;
  config: Config;
  env: NodeJS.ProcessEnv;
  fetch: typeof fetch;
  now: () => Date;
};
