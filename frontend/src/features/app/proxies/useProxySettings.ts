'use client';

import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, makeSeed, readSettings, SEED, seedKey, settingsKey, settingsProblem, type ProxySettings } from '@/lib/proxyConfig';

const SAVE_AFTER_MS = 400;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Private windows can refuse storage; the settings then last for this visit.
  }
}

/**
 * The customer's proxy settings and sticky seed, remembered in this browser per account. Valid settings are saved
 * shortly after each change; the seed changes only when the customer asks for new IPs.
 */
export function useProxySettings(userId: string) {
  const [state, setState] = useState<{ settings: ProxySettings; seed: string; loaded: boolean }>({ settings: DEFAULT_SETTINGS, seed: '', loaded: false });

  useEffect(() => {
    let settings = DEFAULT_SETTINGS;
    try {
      const stored = read(settingsKey(userId));
      if (stored) settings = readSettings(JSON.parse(stored));
    } catch {
      write(settingsKey(userId), null);
    }
    const storedSeed = read(seedKey(userId));
    const seed = storedSeed && SEED.test(storedSeed) ? storedSeed : makeSeed();
    if (seed !== storedSeed) write(seedKey(userId), seed);
    // Storage is only readable in the browser, so the remembered values arrive one tick after the first render.
    const timer = window.setTimeout(() => setState({ settings, seed, loaded: true }), 0);
    return () => window.clearTimeout(timer);
  }, [userId]);

  useEffect(() => {
    if (!state.loaded || settingsProblem(state.settings)) return;
    const timer = window.setTimeout(() => write(settingsKey(userId), JSON.stringify(state.settings)), SAVE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [state.loaded, state.settings, userId]);

  const update = useCallback((change: Partial<ProxySettings> | ((current: ProxySettings) => ProxySettings)) => {
    setState((current) => ({
      ...current,
      settings: typeof change === 'function' ? change(current.settings) : { ...current.settings, ...change },
    }));
  }, []);

  const replaceSeed = useCallback((seed: string) => {
    write(seedKey(userId), seed);
    setState((current) => ({ ...current, seed }));
  }, [userId]);

  const reset = useCallback((country: string) => {
    write(settingsKey(userId), null);
    setState((current) => ({ ...current, settings: { ...DEFAULT_SETTINGS, country } }));
  }, [userId]);

  return { ...state, update, replaceSeed, reset };
}
