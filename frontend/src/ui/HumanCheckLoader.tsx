'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { SCRIPT_FAILED, SCRIPT_LOADING, SCRIPT_READY } from '@/lib/humanCheck';

const SOURCE = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const RETRY_AFTER_MS = 3_000;
const AUTO_RETRIES = 2;

const say = (event: string) => window.dispatchEvent(new Event(event));

/** Loads Cloudflare's script once per page, retrying twice with a cache-busting URL before giving up. */
export function HumanCheckLoader({ nonce }: { nonce?: string }) {
  const [attempt, setAttempt] = useState({ count: 0, stamp: 0 });
  const retries = useRef(0);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const loaded = () => {
    retries.current = 0;
    say(SCRIPT_READY);
  };

  return (
    <Script
      key={attempt.count}
      id={`human-check-script-${attempt.count}`}
      src={attempt.count === 0 ? SOURCE : `${SOURCE}&opproxy_retry=${attempt.stamp}-${attempt.count}`}
      strategy="afterInteractive"
      nonce={nonce}
      onReady={loaded}
      onError={() => {
        if (window.turnstile) return loaded();
        if (retries.current >= AUTO_RETRIES) return say(SCRIPT_FAILED);
        retries.current += 1;
        say(SCRIPT_LOADING);
        timer.current = window.setTimeout(() => {
          try {
            window.turnstile = undefined;
          } catch {
            // Some browsers lock the global; the fresh URL still forces a new download.
          }
          setAttempt((current) => ({ count: current.count + 1, stamp: Date.now() }));
        }, RETRY_AFTER_MS);
      }}
    />
  );
}
