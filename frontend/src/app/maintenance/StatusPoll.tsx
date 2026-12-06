'use client';

import { useEffect } from 'react';
import { api } from '@/lib/api';

const EVERY_MS = 30_000;

/** Asks every 30 seconds whether the site is back, and opens it when it is. An unanswered check keeps this page. */
export function StatusPoll() {
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      api.status.getMaintenance({ signal: controller.signal })
        .then((status) => {
          if (!status.websiteMaintenance) window.location.replace('/');
        })
        .catch(() => undefined);
    }, EVERY_MS);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, []);

  return null;
}
