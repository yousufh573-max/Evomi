import assert from "node:assert/strict";
import { test } from "node:test";
import { turnstileVerifyUrl, verifyTurnstile } from "../src/auth/turnstile.ts";
import { loadConfig } from "../src/config.ts";

const token = "t".repeat(32);

function deps(env: NodeJS.ProcessEnv, respond: (body: URLSearchParams) => Response | Promise<Response> = () => Response.json({ success: true, hostname: "app.example.test" })) {
  const requests: Array<{ url: string; body: URLSearchParams }> = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    const body = init?.body as URLSearchParams;
    requests.push({ url: String(url), body });
    return respond(body);
  }) as typeof fetch;
  const fullEnv = { NODE_ENV: "production", TURNSTILE_SECRET_KEY: "secret", FRONTEND_ORIGIN: "https://app.example.test", ...env };
  return { requests, deps: { env: fullEnv, fetch: fetchImpl, config: loadConfig(fullEnv) } };
}

test("verification is skipped outside production unless explicitly enabled", async () => {
  const skipped = deps({ NODE_ENV: "development" });
  await verifyTurnstile(skipped.deps, undefined);
  assert.equal(skipped.requests.length, 0);
  const enabled = deps({ NODE_ENV: "development", TURNSTILE_DISABLED: "false" });
  await assert.rejects(verifyTurnstile(enabled.deps, undefined), { code: "TURNSTILE_REQUIRED" });
});

test("production verification without a secret fails closed", async () => {
  const { deps: missing, requests } = deps({ TURNSTILE_SECRET_KEY: "" });
  await assert.rejects(verifyTurnstile(missing, token), { code: "TURNSTILE_NOT_CONFIGURED", status: 503 });
  assert.equal(requests.length, 0);
});

test("malformed tokens are rejected before contacting the verifier", async () => {
  const { deps: production, requests } = deps({});
  for (const bad of [undefined, 42, "", "short", "x".repeat(2049)]) {
    await assert.rejects(verifyTurnstile(production, bad), { code: "TURNSTILE_REQUIRED", status: 400 });
  }
  await verifyTurnstile(production, "x".repeat(10));
  await verifyTurnstile(production, "x".repeat(2048));
  assert.equal(requests.length, 2);
});

test("a successful verification posts the secret, token, and client IP", async () => {
  const { deps: production, requests } = deps({});
  await verifyTurnstile(production, token, "203.0.113.9");
  assert.equal(requests[0].url, turnstileVerifyUrl);
  assert.equal(requests[0].body.get("secret"), "secret");
  assert.equal(requests[0].body.get("response"), token);
  assert.equal(requests[0].body.get("remoteip"), "203.0.113.9");
  await verifyTurnstile(production, token);
  assert.equal(requests[1].body.has("remoteip"), false);
});

test("failed challenges and foreign hostnames are rejected", async () => {
  const failed = deps({}, () => Response.json({ success: false, hostname: "app.example.test" }));
  await assert.rejects(verifyTurnstile(failed.deps, token), { code: "TURNSTILE_FAILED", status: 400 });
  const foreign = deps({}, () => Response.json({ success: true, hostname: "evil.example.test" }));
  await assert.rejects(verifyTurnstile(foreign.deps, token), { code: "TURNSTILE_FAILED" });
  const missingHost = deps({}, () => Response.json({ success: true }));
  await assert.rejects(verifyTurnstile(missingHost.deps, token), { code: "TURNSTILE_FAILED" });
});

test("allowed hostnames are a case-insensitive list that overrides the frontend origin", async () => {
  const listed = deps({ TURNSTILE_ALLOWED_HOSTNAMES: " a.example.test , B.Example.Test " }, () => Response.json({ success: true, hostname: "b.example.TEST" }));
  await verifyTurnstile(listed.deps, token);
  const origin = deps({ TURNSTILE_ALLOWED_HOSTNAMES: "a.example.test" });
  await assert.rejects(verifyTurnstile(origin.deps, token), { code: "TURNSTILE_FAILED" });
  const blank = deps({ TURNSTILE_ALLOWED_HOSTNAMES: "   " });
  await verifyTurnstile(blank.deps, token);
});

test("verifier outages fail closed as temporarily unavailable", async () => {
  const outcomes: Array<() => Response | Promise<Response>> = [
    () => { throw new TypeError("network down"); },
    () => new Response("busy", { status: 500 }),
    () => new Response("not json", { status: 200 }),
  ];
  for (const respond of outcomes) {
    await assert.rejects(verifyTurnstile(deps({}, respond).deps, token), { code: "TURNSTILE_UNAVAILABLE", status: 503 });
  }
});
