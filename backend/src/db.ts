import { PrismaClient } from "@prisma/client";

/** The connection URL is passed explicitly so nothing depends on import order or a loaded .env. */
export function createDb(databaseUrl: string) {
  return new PrismaClient({ datasourceUrl: databaseUrl });
}
