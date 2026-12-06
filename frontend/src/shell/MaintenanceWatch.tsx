'use client';

import { useEffect } from 'react';
import { api } from '@/lib/api';

const EVERY_MS = 30_000;

/** Sends visitors to the maintenance page if the site is switched off while they are on it. */
export function MaintenanceWatch() {
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      api.status.getMaintenance({ signal: controller.signal })
        .then((status) => {
          if (status.websiteMaintenance) window.location.replace('/maintenance');
        })
        .catch(() => undefined); // A status hiccup must not throw anyone off the page.
    }, EVERY_MS);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, []);
  return null;
}
