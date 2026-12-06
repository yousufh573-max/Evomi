import { Prisma } from "@prisma/client";
import { loadConfig, loadLocalEnv } from "../config.ts";
import { createDb } from "../db.ts";
import { normalizeEmail } from "../auth/session.ts";
import { validAdminPasswordHash } from "../auth/password-hash.ts";

class BootstrapError extends Error {}

loadLocalEnv();
const db = createDb(loadConfig(process.env).databaseUrl);

async function main() {
  const email = normalizeEmail(process.env.ADMIN_BOOTSTRAP_EMAIL ?? "");
  const passwordHash = process.env.ADMIN_BOOTSTRAP_PASSWORD_HASH ?? "";
  if (!/^\S+@\S+\.\S+$/u.test(email) || !validAdminPasswordHash(passwordHash)) {
    throw new BootstrapError("Set ADMIN_BOOTSTRAP_EMAIL and a bcrypt hash with cost 12 to 15 in ADMIN_BOOTSTRAP_PASSWORD_HASH.");
  }
  const existing = await db.user.count({ where: { role: "ADMIN" } });
  if (existing > 0) throw new BootstrapError("An administrator already exists. Bootstrap is disabled.");
  try {
    await db.user.create({ data: { email, passwordHash, role: "ADMIN", fullName: "Administrator" } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new BootstrapError("That email already belongs to a customer account; choose another address.");
    }
    throw error;
  }
  console.log("Administrator account initialized.");
}

try { await main(); }
catch (error) { console.error(error instanceof BootstrapError ? error.message : "Admin bootstrap failed. Check database connectivity and migrations."); process.exitCode = 1; }
finally { await db.$disconnect(); }
