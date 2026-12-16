'use client';

// Who is signed in, for every page. The session itself is an HttpOnly cookie; this only mirrors /auth/me.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from './api';
import { isAbort } from './http';
import { getBrowserTimezone } from './browserContext';
import type { User } from './types';
import { markJustSignedIn } from './promoFlag';

export type SessionStatus = 'checking' | 'signed-in' | 'signed-out';

interface Credentials {
  email: string;
  password: string;
  turnstileToken: string;
}

interface Session {
  status: SessionStatus;
  user: User | null;
  signIn(credentials: Credentials): Promise<User>;
  signUp(details: Credentials & { fullName: string }): Promise<User>;
  signOut(): Promise<void>;
}

const SessionContext = createContext<Session | null>(null);
const ME_TIMEOUT_MS = 10_000;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<SessionStatus>('checking');

  useEffect(() => {
    const controller = new AbortController();
    // A stalled API must not leave every page waiting on the account check.
    api.auth.me({ signal: AbortSignal.any([controller.signal, AbortSignal.timeout(ME_TIMEOUT_MS)]) })
      .then((me) => {
        setUser(me);
        setStatus('signed-in');
      })
      .catch((error) => {
        if (controller.signal.aborted && isAbort(error)) return;
        setUser(null);
        setStatus('signed-out');
      });
    return () => controller.abort();
  }, []);

  const signIn = useCallback(async ({ email, password, turnstileToken }: Credentials) => {
    const { user: signedIn } = await api.auth.login({ email, password, turnstileToken, timezone: getBrowserTimezone() });
    setUser(signedIn);
    setStatus('signed-in');
    markJustSignedIn();
    return signedIn;
  }, []);

  const signUp = useCallback(async ({ fullName, email, password, turnstileToken }: Credentials & { fullName: string }) => {
    const { user: created } = await api.auth.register({ fullName, email, password, turnstileToken, timezone: getBrowserTimezone() });
    setUser(created);
    setStatus('signed-in');
    markJustSignedIn();
    return created;
  }, []);

  const signOut = useCallback(async () => {
    // Ends every session of this account; the local state clears even if the server cannot be reached.
    await api.auth.logoutAll().catch(() => undefined);
    setUser(null);
    setStatus('signed-out');
  }, []);

  const value = useMemo(() => ({ status, user, signIn, signUp, signOut }), [status, user, signIn, signUp, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession needs a SessionProvider above it');
  return session;
}
