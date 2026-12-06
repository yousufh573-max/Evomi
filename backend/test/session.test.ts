import assert from "node:assert/strict";
import { test } from "node:test";
import type { NextFunction, Request, Response } from "express";
import { clearSessions, createRequireAuth, createSession, hashToken } from "../src/auth/session.ts";
import { headerRecorder, seedSession, seedUser, testDeps } from "./helpers/fakes.ts";

// requireAuth either passes the request on or hands a 401 HttpError to the shared error handler.
function runRequireAuth(deps: ReturnType<typeof testDeps>["deps"], headers: Record<string, string>) {
  const request = { headers } as unknown as Request;
  let status = 200;
  let body: unknown;
  let nextCalled = false;
  const next = ((error?: { status: number; code: string; message: string }) => {
    if (error) { status = error.status; body = { error: error.message, code: error.code }; }
    else nextCalled = true;
  }) as NextFunction;
  return createRequireAuth(deps)(request, {} as Response, next).then(() => ({ status, body, nextCalled, user: request.user }));
}

test("sessions store only a token hash and set a strict, http-only cookie", async () => {
  const { deps, db, clock } = testDeps();
  const { headers, response } = headerRecorder();
  await createSession(deps, "user-1", response);
  const cookie = headers["set-cookie"];
  const token = /^opproxy_session=([^;]+)/u.exec(cookie)?.[1] ?? "";
  assert.ok(token.length >= 40);
  assert.match(cookie, /HttpOnly/u);
  assert.match(cookie, /SameSite=Strict/u);
  assert.match(cookie, /Path=\//u);
  assert.match(cookie, /Max-Age=86400/u);
  assert.doesNotMatch(cookie, /Secure/u);

  const [session] = db.rows("session");
  assert.equal(session.tokenHash, hashToken(token));
  assert.equal(JSON.stringify(db.rows("session")).includes(token), false);
  assert.equal((session.expiresAt as Date).getTime() - clock().getTime(), 24 * 3_600_000);
});

test("production cookies are marked Secure", async () => {
  const { deps } = testDeps({ env: { NODE_ENV: "production" } });
  const { headers, response } = headerRecorder();
  await createSession(deps, "user-1", response);
  assert.match(headers["set-cookie"], /Secure/u);
});

test("clearing sessions removes every session for the user and expires the cookie", async () => {
  const context = testDeps();
  seedSession(context, "user-1", "a");
  seedSession(context, "user-1", "b");
  seedSession(context, "user-2", "c");
  const { headers, response } = headerRecorder();
  await clearSessions(context.deps, "user-1", response);
  assert.deepEqual(context.db.rows("session").map((row) => row.userId), ["user-2"]);
  assert.match(headers["set-cookie"], /Max-Age=0/u);
});

test("requireAuth accepts live cookie or bearer sessions and rejects missing or expired ones", async () => {
  const context = testDeps();
  const user = seedUser(context.db, { email: "a@example.com" });
  const cookie = seedSession(context, String(user.id), "live-token");

  const viaCookie = await runRequireAuth(context.deps, { cookie });
  assert.equal(viaCookie.nextCalled, true);
  assert.deepEqual(viaCookie.user, { id: user.id, email: "a@example.com", role: "USER" });
  assert.equal((await runRequireAuth(context.deps, { authorization: "Bearer live-token" })).status, 401, "a copied token cannot be replayed from a header");

  const missing = await runRequireAuth(context.deps, {});
  assert.equal(missing.status, 401);
  assert.equal(missing.nextCalled, false);
  assert.equal((await runRequireAuth(context.deps, { cookie: "opproxy_session=unknown" })).status, 401);

  // A bearer header is ignored either way.
  assert.equal((await runRequireAuth(context.deps, { cookie, authorization: "Bearer forged" })).nextCalled, true);
  assert.equal((await runRequireAuth(context.deps, { cookie: "opproxy_session=bad", authorization: "Bearer live-token" })).status, 401);

  context.clock.advance(3_600_000);
  const expired = await runRequireAuth(context.deps, { cookie });
  assert.equal(expired.status, 401);
  assert.deepEqual(expired.body, { error: "Session expired.", code: "UNAUTHENTICATED" });
});
