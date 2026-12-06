import assert from "node:assert/strict";
import { test } from "node:test";
import type { Request, Response } from "express";
import { logDates, logEntries, logFailure, logRequest } from "../src/logger.ts";

test("error logs use route patterns and never print query strings or exception messages", () => {
  const lines: string[] = [];
  const original = console.error;
  console.error = (value: unknown) => { lines.push(String(value)); };
  try {
    const request = { method: "GET", originalUrl: "/api/user/balance?apikey=secret-value", route: { path: "/balance" }, baseUrl: "/api/user" } as unknown as Request;
    const response = { statusCode: 502, locals: {} } as Response;
    logRequest(request, response, Date.now() - 5, "test-id");
    logFailure("test-id", "PROVIDER_ERROR", new Error("secret-value"), { method: "GET", route: "/api/user/balance", status: 502 });
    assert.equal(lines.length, 2);
    assert.match(lines[0], /GET \/api\/user\/balance 502/);
    assert.match(lines[1], /code=PROVIDER_ERROR kind=Error/);
    assert.ok(lines.every((line) => !line.includes("secret-value") && !line.includes("apikey=")));
  } finally {
    console.error = original;
  }
});

function capture(run: () => void) {
  const lines: string[] = [];
  const originals = { error: console.error, log: console.log };
  console.error = (value: unknown) => { lines.push(String(value)); };
  console.log = (value: unknown) => { lines.push(String(value)); };
  try { run(); } finally { Object.assign(console, originals); }
  return lines;
}

const request = (path = "/balance") => ({ method: "POST", route: { path }, baseUrl: "/api/user", headers: { cookie: "opproxy_session=cookie-secret", authorization: "Bearer bearer-secret" }, body: { password: "body-secret" } }) as unknown as Request;

test("successful and client-error requests stay quiet unless request logging is enabled", () => {
  assert.deepEqual(capture(() => logRequest(request(), { statusCode: 200, locals: {} } as Response, Date.now(), "quiet-200")), []);
  assert.deepEqual(capture(() => logRequest(request(), { statusCode: 404, locals: {} } as Response, Date.now(), "quiet-404")), []);
  const throttled = capture(() => logRequest(request(), { statusCode: 429, locals: {} } as Response, Date.now(), "warn-429"));
  assert.match(throttled[0], /WARN .*429/u);
  process.env.LOG_REQUESTS = "true";
  try {
    assert.equal(capture(() => logRequest(request(), { statusCode: 200, locals: {} } as Response, Date.now(), "info-200")).length, 1);
  } finally { delete process.env.LOG_REQUESTS; }
});

test("a request already logged by the error handler is not logged twice", () => {
  assert.deepEqual(capture(() => logRequest(request(), { statusCode: 500, locals: { failureLogged: true } } as unknown as Response, Date.now(), "dup")), []);
});

test("failure logs name Prisma error codes but never messages, cookies, or bodies", () => {
  const prismaError = Object.assign(new Error("password=body-secret"), { name: "PrismaClientKnownRequestError", code: "P2002" });
  const lines = capture(() => {
    logFailure("prisma-id", "INTERNAL_ERROR", prismaError);
    logFailure("unknown-id", "INTERNAL_ERROR", "a thrown string with cookie-secret");
    logRequest(request(), { statusCode: 503, locals: {} } as Response, Date.now(), "secret-check");
  });
  assert.match(lines[0], /kind=PrismaClientKnownRequestError:P2002/u);
  assert.match(lines[1], /kind=UnknownError/u);
  const everything = JSON.stringify([lines, logEntries(new Date().toISOString().slice(0, 10))]);
  for (const secret of ["body-secret", "cookie-secret", "bearer-secret"]) assert.equal(everything.includes(secret), false, secret);
});

test("the operator log view filters by date and level, newest first, and keeps a bounded buffer", () => {
  const today = new Date().toISOString().slice(0, 10);
  capture(() => {
    for (let index = 0; index < 520; index += 1) logFailure(`bulk-${index}`, "BULK", new Error("x"));
    logRequest(request(), { statusCode: 429, locals: {} } as Response, Date.now(), "latest-warn");
  });
  assert.ok(logDates().includes(today));
  const all = logEntries(today);
  assert.equal(all.length, 200);
  assert.equal(all[0].requestId, "latest-warn");
  assert.equal(all[1].requestId, "bulk-519");
  assert.ok(logEntries(today, "error").every((entry) => entry.level === "error"));
  assert.equal(logEntries(today, "warn")[0].requestId, "latest-warn");
  assert.ok(logEntries(today, "error").every((entry) => entry.requestId !== "bulk-0"), "oldest entries are evicted after 500");
  assert.deepEqual(logEntries("1999-01-01"), []);
});

test("provider failures log the upstream HTTP status", () => {
  const providerError = Object.assign(new Error("Evomi rejected the reseller API key."), { name: "EvomiError", upstreamStatus: 401 });
  const lines = capture(() => logFailure("upstream-id", "EVOMI_AUTH_REJECTED", providerError, { method: "GET", route: "/api/proxy/countries", status: 503 }));
  assert.match(lines[0], /code=EVOMI_AUTH_REJECTED kind=EvomiError upstream=401$/u);
  assert.equal(lines[0].includes("reseller API key"), false);
});
