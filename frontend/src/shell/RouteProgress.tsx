'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

const START = 'opproxy:navigation-start';
const STOP = 'opproxy:navigation-stop';
const SHOW_AFTER_MS = 120;
const GIVE_UP_MS = 12_000;

export const startNavigation = () => window.dispatchEvent(new Event(START));
export const stopNavigation = () => window.dispatchEvent(new Event(STOP));

function sameDocumentLink(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const anchor = event.target instanceof Element ? event.target.closest('a') : null;
  if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return false;
  const to = new URL(anchor.href, location.href);
  return to.origin === location.origin && (to.pathname !== location.pathname || to.search !== location.search);
}

function Bar() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let showTimer: number | undefined;
    let giveUpTimer: number | undefined;
    const clear = () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(giveUpTimer);
    };
    const start = () => {
      clear();
      showTimer = window.setTimeout(() => setVisible(true), SHOW_AFTER_MS);
      giveUpTimer = window.setTimeout(() => setVisible(false), GIVE_UP_MS);
    };
    const stop = () => {
      clear();
      setVisible(false);
    };
    const onClick = (event: MouseEvent) => {
      if (sameDocumentLink(event)) start();
    };
    window.addEventListener(START, start);
    window.addEventListener(STOP, stop);
    document.addEventListener('click', onClick, true);
    return () => {
      clear();
      window.removeEventListener(START, start);
      window.removeEventListener(STOP, stop);
      document.removeEventListener('click', onClick, true);
    };
  }, []);

  // Arriving at the new address ends the wait.
  useEffect(() => {
    stopNavigation();
  }, [pathname, search]);

  return (
    <div
      role="progressbar"
      aria-label="Loading page"
      aria-hidden={!visible}
      style={{
        position: 'fixed', zIndex: 4000, inset: '0 0 auto 0', height: 3, pointerEvents: 'none',
        background: 'var(--op-mint)', transformOrigin: 'left',
        opacity: visible ? 1 : 0, scale: visible ? '0.85 1' : '0 1',
        transition: visible ? 'scale 8s cubic-bezier(0.1, 0.6, 0.2, 1), opacity 120ms' : 'opacity 200ms',
      }}
    />
  );
}

/** A thin bar at the top while a page change is under way. */
export function RouteProgress() {
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}
