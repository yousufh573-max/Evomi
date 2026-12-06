import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { parse, serialize } from "cookie";
import type { AppDeps } from "../deps.ts";
import { HttpError } from "../http/errors.ts";

type SessionDeps = Pick<AppDeps, "db" | "config" | "now">;

export const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
const normalizeEmail = (value: string) => value.trim().toLowerCase();


/**
 * `tokenVersion` is the user's version as read before the password was checked. A password reset
 * that commits in between raises the user's version, so this session is born already invalid.
 */
export async function createSession(deps: SessionDeps, userId: string, response: Response, tokenVersion = 0) {
  const { config } = deps;
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(deps.now().getTime() + config.sessionHours * 60 * 60 * 1000);
  await deps.db.session.create({ data: { userId, tokenHash: hashToken(token), expiresAt, tokenVersion } });
  response.setHeader("Set-Cookie", serialize(config.cookieName, token, {
    httpOnly: true, sameSite: "strict", secure: config.secureCookies, path: "/", maxAge: config.sessionHours * 3600,
  }));
}

export async function clearSessions(deps: SessionDeps, userId: string, response: Response) {
  const { config } = deps;
  await deps.db.session.deleteMany({ where: { userId } });
  response.setHeader("Set-Cookie", serialize(config.cookieName, "", { httpOnly: true, sameSite: "strict", secure: config.secureCookies, path: "/", maxAge: 0 }));
}

declare global { namespace Express { interface Request { user?: { id: string; email: string; role: "USER" | "ADMIN" }; } } }

export function createRequireAuth(deps: SessionDeps) {
  return async function requireAuth(request: Request, response: Response, next: NextFunction) {
    try {
      // Only the HttpOnly cookie authenticates; a copied token cannot be replayed from a header.
      const token = parse(request.headers.cookie ?? "")[deps.config.cookieName];
      if (!token) return next(new HttpError(401, "UNAUTHENTICATED", "Authentication required."));
      const session = await deps.db.session.findFirst({ where: { tokenHash: hashToken(token), expiresAt: { gt: deps.now() } }, include: { user: true } });
      if (!session || session.tokenVersion !== session.user.tokenVersion) return next(new HttpError(401, "UNAUTHENTICATED", "Session expired."));
      request.user = { id: session.user.id, email: session.user.email, role: session.user.role };
      return next();
    } catch (error) { return next(error); }
  };
}

export { normalizeEmail };
