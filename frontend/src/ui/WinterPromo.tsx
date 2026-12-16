'use client';

import { Check, Copy, Snowflake, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ADMIN_INTERNAL_PATH, ADMIN_PATH, isUnder } from '@/lib/adminPath';
import styles from './WinterPromo.module.css';

// The winter sale: 10% off every GB at Binance checkout with this coupon, until the end of 4 January 2027 (Dhaka time).
const CODE = 'WINTER10';
const ENDS_AT = Date.parse('2027-01-04T23:59:59+06:00');
const SEEN_KEY = 'op-winter10-seen';
const SHOW_AFTER_MS = 1200;

const today = () => new Date().toISOString().slice(0, 10);

/**
 * The winter sale popup, in the middle of the screen once a day per browser while the sale runs.
 * Never on the operator console or the maintenance page; closes with the button, Escape or a click outside.
 */
export function WinterPromo() {
  const pathname = usePathname() ?? '/';
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const hidden = isUnder(pathname, ADMIN_PATH) || isUnder(pathname, ADMIN_INTERNAL_PATH) || isUnder(pathname, '/maintenance');

  useEffect(() => {
    if (hidden || Date.now() > ENDS_AT) return;
    let seen: string | null = null;
    try { seen = window.localStorage.getItem(SEEN_KEY); } catch { /* storage blocked: show it */ }
    if (seen === today()) return;
    const timer = window.setTimeout(() => setOpen(true), SHOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [hidden]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const close = () => {
    setOpen(false);
    try { window.localStorage.setItem(SEEN_KEY, today()); } catch { /* nothing to remember */ }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(CODE);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { /* the code stays visible to copy by hand */ }
  };

  if (hidden) return null;

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="winter-promo-title"
      onCancel={(event) => { event.preventDefault(); close(); }}
      onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}
    >
      <div className={styles.card}>
        <button type="button" className={styles.close} onClick={close} aria-label="Close">
          <X size={20} aria-hidden="true" />
        </button>

        <div className={styles.main}>
          <span className={styles.tag}><Snowflake size={15} aria-hidden="true" /> Winter sale</span>
          <h2 id="winter-promo-title" className={styles.title}>Residential proxies for less, all winter.</h2>
          <p className={styles.lede}>Rotating or sticky IPs in 204 countries. Use the code at checkout for 10% off every GB.</p>
          <div className={styles.actions}>
            <Link href="/app/billing" className={styles.cta} onClick={close}>Buy traffic</Link>
            <button type="button" className={styles.code} onClick={copy} aria-label={`Copy code ${CODE}`}>
              <span className={styles.codeLabel}>Code</span>
              <span className={styles.codeValue}>{CODE}</span>
              {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            </button>
          </div>
          <p className={styles.ends}>{copied ? 'Code copied. ' : ''}Ends 4 January 2027.</p>
        </div>

        <div className={styles.offer} aria-hidden="true">
          <Snowflake size={56} strokeWidth={1.4} className={styles.flake} />
          <span className={styles.save}>Save</span>
          <span className={styles.percent}>10%</span>
          <span className={styles.per}>on every GB</span>
          <span className={styles.list}>List price $1.00/GB</span>
        </div>
      </div>
    </dialog>
  );
}
