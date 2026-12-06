import { loadConfig, loadLocalEnv } from "../config.ts";
import { createDb } from "../db.ts";
import { normalizeEmail } from "../auth/session.ts";
import { validAdminPasswordHash } from "../auth/password-hash.ts";

// Sets a new password for an administrator from the server, for when it is lost or leaked: the console refuses to
// reset administrators. Every existing session of that administrator ends. Generate the hash with `pnpm admin:hash`.

class ResetError extends Error {}

loadLocalEnv();
const db = createDb(loadConfig(process.env).databaseUrl);

async function main() {
  const email = normalizeEmail(process.env.ADMIN_RESET_EMAIL ?? "");
  const passwordHash = process.env.ADMIN_RESET_PASSWORD_HASH ?? "";
  if (!/^\S+@\S+\.\S+$/u.test(email) || !validAdminPasswordHash(passwordHash)) {
    throw new ResetError("Set ADMIN_RESET_EMAIL and a bcrypt hash with cost 12 to 15 in ADMIN_RESET_PASSWORD_HASH.");
  }
  const admin = await db.user.findUnique({ where: { email } });
  if (!admin || admin.role !== "ADMIN") throw new ResetError("No administrator has that email.");
  await db.$transaction([
    db.user.update({ where: { id: admin.id }, data: { passwordHash, tokenVersion: { increment: 1 } } }),
    db.session.deleteMany({ where: { userId: admin.id } }),
    db.auditLog.create({ data: { userId: null, action: "ADMIN_PASSWORD_RESET_FROM_SERVER", metadata: { targetUserId: admin.id } } }),
  ]);
  console.log("Administrator password reset; every session of that administrator has ended.");
}

try { await main(); }
catch (error) { console.error(error instanceof ResetError ? error.message : "Administrator reset failed. Check database connectivity and migrations."); process.exitCode = 1; }
finally { await db.$disconnect(); }
