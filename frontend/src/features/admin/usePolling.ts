'use client';

import { useEffect, useRef } from 'react';

const EVERY_MS = 10_000;

/**
 * Runs `refresh` now (unless `immediate` is false, for views that load on their own), every 10 seconds, and when the tab comes back into view. Ticks are skipped while the tab is
 * hidden or the previous refresh is still running, so slow answers never pile up.
 */
export function usePolling(
  refresh: (signal: AbortSignal) => Promise<unknown>,
  { enabled = true, immediate = true }: { enabled?: boolean; immediate?: boolean } = {},
) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  }, [refresh]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let running = false;
    const tick = () => {
      if (running || document.visibilityState === 'hidden') return;
      running = true;
      latest.current(controller.signal).catch(() => undefined).finally(() => {
        running = false;
      });
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    if (immediate) tick();
    const timer = window.setInterval(tick, EVERY_MS);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, immediate]);
}

/**
 * Loads once, then again whenever `load` changes (its inputs changed) or `again` changes; a newer load aborts the
 * one before it. The work starts just after the effect, so state is only ever set from the finished request.
 */
export function useLoad(load: (signal: AbortSignal) => Promise<unknown>, again?: unknown) {
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load(controller.signal);
    });
    return () => controller.abort();
  }, [load, again]);
}
