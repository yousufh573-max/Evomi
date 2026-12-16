'use client';

import { Check, Copy, Snowflake, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ADMIN_INTERNAL_PATH, ADMIN_PATH, isUnder } from '@/lib/adminPath';
import { takeJustSignedIn } from '@/lib/promoFlag';
import styles from './WinterPromo.module.css';

// The winter sale: 10% off every GB at Binance checkout with this coupon, until the end of 4 January 2027 (Dhaka time).
const CODE = 'WINTER10';
const ENDS_AT = Date.parse('2027-01-04T23:59:59+06:00');
const SHOWN_KEY = 'op-winter10-shown';
const MAX_PER_DAY = 2;
const SHOW_AFTER_MS = 1200;

const today = () => new Date().toISOString().slice(0, 10);

/** How many times this browser has shown the popup today, stored as "YYYY-MM-DD:n". */
function shownToday(): number {
  try {
    const [day, count] = (window.localStorage.getItem(SHOWN_KEY) ?? '').split(':');
    return day === today() ? Number(count) || 0 : 0;
  } catch {
    return 0;
  }
}

function countShown() {
  try { window.localStorage.setItem(SHOWN_KEY, `${today()}:${shownToday() + 1}`); } catch { /* nothing to remember */ }
}

/**
 * The winter sale popup, in the middle of the screen while the sale runs: once a day on a visit, and once more right
 * after a sign-in or sign-up, so never more than twice a day per browser.
 * Never on the operator console, maintenance, sign-in or sign-up pages; closes with the button, Escape or a click outside.
 */
export function WinterPromo() {
  const pathname = usePathname() ?? '/';
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  // Not over the console, maintenance, or the sign-in and sign-up forms (it greets the customer after they finish).
  const hidden = [ADMIN_PATH, ADMIN_INTERNAL_PATH, '/maintenance', '/sign-in', '/sign-up'].some((base) => isUnder(pathname, base));

  useEffect(() => {
    if (hidden || Date.now() > ENDS_AT) return;
    // At most twice a day per browser: once on a visit, and once more right after a sign-in.
    const limit = takeJustSignedIn() ? MAX_PER_DAY : 1;
    if (shownToday() >= limit) return;
    const timer = window.setTimeout(() => {
      countShown();
      setOpen(true);
    }, SHOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [hidden, pathname]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const close = () => setOpen(false);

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
