import assert from "node:assert/strict";
import { test } from "node:test";
import { EvomiError } from "../src/provider/evomi-error.ts";
import { createEvomiScheduler, retryAfterMs } from "../src/provider/evomi-scheduler.ts";

// A virtual clock: sleeping advances time instantly, so spacing is measured exactly.
function virtualTime() {
  let current = 1_000_000;
  return { now: () => current, sleep: async (ms: number) => { current += ms; }, advance: (ms: number) => { current += ms; } };
}

test("requests run one at a time with the minimum gap between starts", async () => {
  const time = virtualTime();
  const scheduler = createEvomiScheduler({ minIntervalMs: 250, now: time.now, sleep: time.sleep });
  const starts: number[] = [];
  let running = 0;
  let maxRunning = 0;
  const task = async () => {
    starts.push(time.now());
    running += 1;
    maxRunning = Math.max(maxRunning, running);
    await Promise.resolve();
    running -= 1;
  };
  await Promise.all([scheduler.schedule("read", task), scheduler.schedule("read", task), scheduler.schedule("read", task)]);
  assert.equal(maxRunning, 1);
  assert.deepEqual(starts.map((start) => start - starts[0]), [0, 250, 500]);
});

test("queued writes go ahead of queued reads", async () => {
  const time = virtualTime();
  const scheduler = createEvomiScheduler({ minIntervalMs: 10, now: time.now, sleep: time.sleep });
  const order: string[] = [];
  const record = (name: string) => async () => { order.push(name); };
  await Promise.all([
    scheduler.schedule("read", record("first read")),
    scheduler.schedule("read", record("second read")),
    scheduler.schedule("write", record("write")),
  ]);
  // The first read was already running; the write overtakes the read still waiting.
  assert.deepEqual(order, ["first read", "write", "second read"]);
});

test("a rate limit pauses the next request for the provider's Retry-After", async () => {
  const time = virtualTime();
  const scheduler = createEvomiScheduler({ minIntervalMs: 10, maxWaitMs: 120_000, now: time.now, sleep: time.sleep });
  let limitedAt = 0;
  const limited = scheduler.schedule("read", async () => { limitedAt = time.now(); throw new EvomiError("Slow down.", 429, "EVOMI_RATE_LIMITED", "30"); });
  let startedAt = 0;
  const after = scheduler.schedule("read", async () => { startedAt = time.now(); return "ok"; });
  await assert.rejects(limited, { code: "EVOMI_RATE_LIMITED" });
  assert.equal(await after, "ok");
  assert.ok(startedAt - limitedAt >= 30_000 - 10, `waited ${startedAt - limitedAt}ms`);
});

test("a request that would wait too long fails as busy and is never sent", async () => {
  const time = virtualTime();
  const scheduler = createEvomiScheduler({ minIntervalMs: 10, maxWaitMs: 5_000, cooldownFallbackMs: 60_000, now: time.now, sleep: time.sleep });
  await assert.rejects(scheduler.schedule("read", async () => { throw new EvomiError("Slow down.", 429, "EVOMI_RATE_LIMITED"); }), { code: "EVOMI_RATE_LIMITED" });
  let sent = false;
  await assert.rejects(scheduler.schedule("write", async () => { sent = true; }), { code: "EVOMI_QUEUE_BUSY", status: 503 });
  assert.equal(sent, false);
  // Once the cooldown has passed, requests flow again.
  time.advance(60_000);
  assert.equal(await scheduler.schedule("read", async () => "ok"), "ok");
});

test("failures other than rate limits do not pause the queue", async () => {
  const time = virtualTime();
  const scheduler = createEvomiScheduler({ minIntervalMs: 10, now: time.now, sleep: time.sleep });
  await assert.rejects(scheduler.schedule("read", async () => { throw new EvomiError("down", 502, "EVOMI_UPSTREAM_ERROR"); }));
  assert.equal(scheduler.cooldownRemainingMs(), 0);
});

test("Retry-After accepts seconds or an HTTP date and is capped", () => {
  const now = Date.parse("2026-10-18T12:00:00Z");
  assert.equal(retryAfterMs("17", now, 60_000), 17_000);
  assert.equal(retryAfterMs(undefined, now, 60_000), 60_000);
  assert.equal(retryAfterMs("soon", now, 60_000), 60_000);
  assert.equal(retryAfterMs("Sun, 18 Oct 2026 12:00:45 GMT", now, 60_000), 45_000);
  assert.equal(retryAfterMs("999999", now, 60_000), 15 * 60 * 1000);
});
