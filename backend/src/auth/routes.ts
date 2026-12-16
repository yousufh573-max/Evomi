import { Router } from "express";
import { Prisma } from "@prisma/client";
import type { AppDeps } from "../deps.ts";
import type { MaintenanceGuard } from "../platform/maintenance.ts";
import { hashPassword, verifyPassword } from "./password-hash.ts";
import { clearSessions, createRequireAuth, createSession, normalizeEmail } from "./session.ts";
import { badRequest, HttpError } from "../http/errors.ts";
import { verifyTurnstile } from "./turnstile.ts";
import { clearLoginFailures, loginWindowMs, takeLoginAttempt, throttleKey } from "./throttle.ts";
import { publicUser } from "../http/mappers.ts";
import { recordAuthActivity } from "./activity.ts";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

export function createAuthRoutes(deps: AppDeps, maintenance: MaintenanceGuard) {
  const { db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(deps);

  router.post("/register", maintenance.requireWebsiteAvailable, async (request, response) => {
    const email = typeof request.body?.email === "string" ? normalizeEmail(request.body.email) : "";
    const password = request.body?.password;
    const fullName = request.body?.fullName;
    if (!emailPattern.test(email) || email.length > 254) throw badRequest("Enter a valid email address.", "INVALID_EMAIL");
    if (typeof password !== "string" || password.length < 8 || password.length > 128) throw badRequest("Password must be 8 to 128 characters.", "INVALID_PASSWORD");
    if (typeof fullName !== "string" || !fullName.trim() || fullName.length > 120) throw badRequest("Enter your name.", "INVALID_NAME");
    await verifyTurnstile(deps, request.body?.turnstileToken, request.ip, "register");
    try {
      const user = await db.user.create({ data: { email, passwordHash: await hashPassword(password), fullName: fullName.trim() } });
      await createSession(deps, user.id, response);
      await recordAuthActivity(deps, request, { event: "REGISTER", outcome: "SUCCESS", email, userId: user.id });
      response.status(201).json({ user: publicUser(user) });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new HttpError(409, "EMAIL_IN_USE", "This email is already registered.");
      }
      throw error;
    }
  });

  router.post("/login", async (request, response) => {
    const email = typeof request.body?.email === "string" ? normalizeEmail(request.body.email) : "";
    const password = request.body?.password;
    if (!emailPattern.test(email) || typeof password !== "string") throw badRequest("Enter a valid email and password.");
    const key = throttleKey(request.ip ?? "unknown", email);
    try {
      await takeLoginAttempt(deps, key);
    } catch (error) {
      await recordAuthActivity(deps, request, { event: "LOGIN", outcome: "RATE_LIMITED", email, onceWithinMs: loginWindowMs });
      throw error;
    }
    await verifyTurnstile(deps, request.body?.turnstileToken, request.ip, ["login", "admin_login"]);
    const user = await db.user.findUnique({ where: { email } });
    // Checked even without an account, so timing says nothing about which emails exist; the attempt is already counted.
    if (!(await verifyPassword(password, user?.passwordHash)) || !user) {
      await recordAuthActivity(deps, request, { event: "LOGIN", outcome: "INVALID_CREDENTIALS", email, userId: user?.id });
      throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    }
    if (request.headers["x-opproxy-admin-login"] === "1" && user.role !== "ADMIN") {
      await recordAuthActivity(deps, request, { event: "LOGIN", outcome: "ROLE_DENIED", email, userId: user.id });
      throw new HttpError(403, "FORBIDDEN", "Administrator access required.");
    }
    await clearLoginFailures(deps, key);
    await createSession(deps, user.id, response, user.tokenVersion);
    await recordAuthActivity(deps, request, { event: "LOGIN", outcome: "SUCCESS", email, userId: user.id });
    response.json({ user: publicUser(user) });
  });

  router.get("/me", requireAuth, async (request, response) => {
    const user = await db.user.findUniqueOrThrow({ where: { id: request.user!.id } });
    response.json(publicUser(user));
  });

  // A customer changes their own web password with the current one. Guesses share the login throttle, every other
  // session ends, and this browser gets a fresh session so the customer stays signed in here.
  router.post("/password", requireAuth, async (request, response) => {
    const currentPassword = request.body?.currentPassword;
    const newPassword = request.body?.newPassword;
    if (typeof currentPassword !== "string" || !currentPassword) throw badRequest("Enter your current password.", "INVALID_CURRENT_PASSWORD");
    if (typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 128) throw badRequest("New password must be 8 to 128 characters.", "INVALID_PASSWORD");
    if (newPassword === currentPassword) throw badRequest("Choose a password different from your current one.", "SAME_PASSWORD");
    const user = await db.user.findUniqueOrThrow({ where: { id: request.user!.id } });
    // Administrator passwords change only through the server-side reset, never from a browser.
    if (user.role !== "USER") throw new HttpError(403, "CUSTOMER_ONLY", "Administrator passwords are changed on the server.");
    const key = throttleKey(request.ip ?? "unknown", user.email);
    await takeLoginAttempt(deps, key);
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      throw new HttpError(400, "WRONG_PASSWORD", "Your current password is incorrect.");
    }
    const passwordHash = await hashPassword(newPassword);
    // Saved only if the password and sessions are still the ones checked above, so two changes at once, or a change
    // racing an admin reset or "sign out everywhere", cannot silently overwrite each other.
    const tokenVersion = await db.$transaction(async (tx) => {
      const changed = await tx.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash, tokenVersion: user.tokenVersion },
        data: { passwordHash, tokenVersion: { increment: 1 } },
      });
      if (changed.count !== 1) return null;
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.auditLog.create({ data: { userId: user.id, action: "USER_PASSWORD_CHANGED", metadata: {} } });
      return user.tokenVersion + 1;
    });
    if (tokenVersion === null) {
      throw new HttpError(409, "PASSWORD_CHANGED_ELSEWHERE", "Your password or sign-in changed while this was being saved. Sign in again and retry.");
    }
    await clearLoginFailures(deps, key);
    await createSession(deps, user.id, response, tokenVersion);
    response.json({ success: true });
  });

  router.post("/logout-all", requireAuth, async (request, response) => {
    await clearSessions(deps, request.user!.id, response);
    response.json({ success: true });
  });

  return router;
}
