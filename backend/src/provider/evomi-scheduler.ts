import { EvomiError } from "./evomi-error.ts";

// Serialises calls to the Evomi API: one request at a time, a minimum gap between request
// starts, a shared cooldown after a 429, and writes ahead of reads. A request that waits too
// long fails fast with EVOMI_QUEUE_BUSY; it was never sent, so retrying it is always safe.

export type RequestPriority = "write" | "read";

export type SchedulerOptions = {
  minIntervalMs?: number;
  maxWaitMs?: number;
  cooldownFallbackMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

type Job = {
  priority: RequestPriority;
  enqueuedAt: number;
  task: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
};

/** Retry-After may be seconds or an HTTP date; anything unreadable uses the fallback. */
export function retryAfterMs(retryAfter: string | undefined, now: number, fallbackMs: number) {
  if (!retryAfter) return fallbackMs;
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 15 * 60 * 1000);
  const date = Date.parse(retryAfter);
  return Number.isFinite(date) ? Math.max(0, Math.min(date - now, 15 * 60 * 1000)) : fallbackMs;
}

export function createEvomiScheduler(options: SchedulerOptions = {}) {
  const minIntervalMs = options.minIntervalMs ?? 250;
  const maxWaitMs = options.maxWaitMs ?? 30_000;
  const cooldownFallbackMs = options.cooldownFallbackMs ?? 60_000;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  const queue: Job[] = [];
  let draining = false;
  let lastStartAt = Number.NEGATIVE_INFINITY;
  let cooldownUntil = 0;

  const busy = () => new EvomiError("The provider request queue is busy. Try again shortly.", 503, "EVOMI_QUEUE_BUSY");

  function next(): Job | undefined {
    const index = queue.findIndex((job) => job.priority === "write");
    return queue.splice(index >= 0 ? index : 0, 1)[0];
  }

  async function drain() {
    if (draining) return;
    draining = true;
    try {
      for (let job = next(); job; job = next()) {
        const startAt = Math.max(lastStartAt + minIntervalMs, cooldownUntil);
        if (startAt - job.enqueuedAt > maxWaitMs) {
          job.reject(busy());
          continue;
        }
        const waitMs = startAt - now();
        if (waitMs > 0) await sleep(waitMs);
        lastStartAt = now();
        try {
          job.resolve(await job.task());
        } catch (error) {
          // One 429 pauses everyone, so the next caller does not spend its own request on it.
          if (error instanceof EvomiError && error.code === "EVOMI_RATE_LIMITED") {
            cooldownUntil = now() + retryAfterMs(error.retryAfter, now(), cooldownFallbackMs);
          }
          job.reject(error);
        }
      }
    } finally {
      draining = false;
    }
  }

  function schedule<T>(priority: RequestPriority, task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push({ priority, enqueuedAt: now(), task, resolve: resolve as (value: unknown) => void, reject });
      void drain();
    });
  }

  return { schedule, pending: () => queue.length, cooldownRemainingMs: () => Math.max(0, cooldownUntil - now()) };
}

export type EvomiScheduler = ReturnType<typeof createEvomiScheduler>;
