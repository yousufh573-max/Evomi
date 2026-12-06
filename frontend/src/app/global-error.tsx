'use client';

import { PauseCircle, RotateCcw } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { api } from '@/lib/api';
import { publicBrand } from '@/lib/brand';
import { isAbort } from '@/lib/http';
import { APP_HOME, BUY_TRAFFIC } from '@/lib/routes';
import { Button } from '@/ui/Button';
import { Skeleton } from '@/ui/Feedback';
import Mark from '@/ui/Mark';
import '@/styles/tokens.css';
import './globals.css';
import styles from './status-page.module.css';

type Mode = 'checking' | 'recharge-maintenance' | 'error';

// This page replaces the root layout, so the deployment's brand colours are set here again.
const brandColours = {
  '--op-brand': publicBrand.colors.primary,
  '--op-brand-strong': publicBrand.colors.primaryHover,
  '--op-mint': publicBrand.colors.accent,
  '--op-mint-pale': publicBrand.colors.markLight,
  '--op-forest': publicBrand.colors.dark,
  '--op-mark-deep': publicBrand.colors.primary,
} as CSSProperties;

/**
 * Last-resort page when the root layout fails. On the buy-traffic page a crash is often maintenance switching
 * purchases off, so that page asks first and explains the pause instead of showing an error.
 */
export default function GlobalError({ reset }: { error: unknown; reset: () => void }) {
  const [mode, setMode] = useState<Mode>('checking');

  useEffect(() => {
    const controller = new AbortController();
    if (window.location.pathname !== BUY_TRAFFIC) {
      queueMicrotask(() => {
        if (!controller.signal.aborted) setMode('error');
      });
      return () => controller.abort();
    }
    api.status.getMaintenance({ signal: controller.signal })
      .then((status) => setMode(status.rechargeMaintenance || status.websiteMaintenance ? 'recharge-maintenance' : 'error'))
      .catch((reason) => {
        if (!isAbort(reason)) setMode('error');
      });
    return () => controller.abort();
  }, []);

  const backToApp = (
    <a className={styles.backLink} href={APP_HOME}>Back to my proxies</a>
  );

  return (
    <html lang="en" style={brandColours}>
      <body>
        <title>{mode === 'recharge-maintenance' ? `Purchases paused | ${publicBrand.name}` : `Something went wrong | ${publicBrand.name}`}</title>
        <main className={`op-root ${styles.page}`}>
          <div className={styles.inner}>
            <span className={styles.brand}><Mark size={28} /> {publicBrand.name}</span>
            {mode === 'checking' ? (
              <div className={styles.waiting} aria-busy="true">
                <p className="op-sr" role="status">Checking whether purchases are paused…</p>
                <Skeleton width="70%" height={32} />
                <Skeleton width="100%" height={16} />
                <Skeleton width="55%" height={16} />
              </div>
            ) : mode === 'recharge-maintenance' ? (
              <div className={styles.message} role="status">
                <PauseCircle className={styles.icon} aria-hidden="true" />
                <h1 className={styles.title}>Purchases are paused for maintenance.</h1>
                <p className={styles.text}>
                  Buying traffic and redeeming recharge codes are switched off for a short while. Your account and the proxies you
                  already have are not affected.
                </p>
                <div className={styles.actions}>
                  <a className={`${styles.backLink} ${styles.primaryLink}`} href={APP_HOME}>Back to my proxies</a>
                </div>
              </div>
            ) : (
              <div className={styles.message} role="alert">
                <h1 className={styles.title}>This page could not be shown.</h1>
                <p className={styles.text}>Something went wrong on our side. Try again, or go back to your proxies.</p>
                <div className={styles.actions}>
                  <Button tone="primary" icon={<RotateCcw aria-hidden="true" size={16} />} onClick={() => reset()}>Try again</Button>
                  {backToApp}
                </div>
              </div>
            )}
          </div>
        </main>
      </body>
    </html>
  );
}
