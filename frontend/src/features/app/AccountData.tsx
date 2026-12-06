'use client';

// The signed-in customer's summary (balance, whether the proxy account exists), loaded once for every app page.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { isAbort } from '@/lib/http';
import type { DashboardSummary } from '@/lib/types';

interface AccountData {
  summary: DashboardSummary | null;
  error: string | null;
  /** Fetches the summary again, e.g. after traffic was added. */
  refresh(): void;
}

const Context = createContext<AccountData | null>(null);

/** Loads only while `enabled` (someone is signed in); otherwise it holds nothing, so a new sign-in starts clean. */
export function AccountDataProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const [wasEnabled, setWasEnabled] = useState(enabled);
  if (wasEnabled !== enabled) {
    setWasEnabled(enabled);
    if (!enabled) {
      setSummary(null);
      setError(null);
    }
  }

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    api.user.getDashboard({ signal: controller.signal })
      .then((data) => {
        setSummary(data);
        setError(null);
      })
      .catch((reason) => {
        if (!isAbort(reason)) setError(reason instanceof Error ? reason.message : 'Your account could not be loaded. Refresh the page.');
      });
    return () => controller.abort();
  }, [enabled, version]);

  const refresh = useCallback(() => setVersion((current) => current + 1), []);
  const value = useMemo(() => ({ summary, error, refresh }), [summary, error, refresh]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAccountData(): AccountData {
  const value = useContext(Context);
  if (!value) throw new Error('useAccountData needs an AccountDataProvider above it');
  return value;
}
