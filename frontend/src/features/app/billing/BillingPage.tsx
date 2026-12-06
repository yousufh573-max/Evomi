'use client';

import { ArrowLeft, ArrowUpRight, PauseCircle } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { publicBrand } from '@/lib/brand';
import { isAbort } from '@/lib/http';
import { PageFrame, Panel } from '@/shell/ConsoleShell';
import { ButtonLink } from '@/ui/Button';
import { EmptyState, Skeleton } from '@/ui/Feedback';
import { Checkout } from './Checkout';
import { RedeemCode } from './RedeemCode';
import styles from './billing.module.css';

const STATUS_EVERY_MS = 30_000;

export function BillingPage({ initialAmount }: { initialAmount: number }) {
  // null until the first answer; purchases pause while recharges or the whole site are in maintenance.
  const [paused, setPaused] = useState<boolean | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const look = () => {
      api.status.getMaintenance({ signal: controller.signal })
        .then((status) => setPaused(status.rechargeMaintenance || status.websiteMaintenance))
        .catch((reason) => {
          if (!isAbort(reason)) setPaused((current) => current ?? false);
        });
    };
    const first = window.setTimeout(look, 0);
    const timer = window.setInterval(look, STATUS_EVERY_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      controller.abort();
    };
  }, []);

  // "Redeem code" links here with #redeem: once the cards are shown, the code box is brought into view and focused.
  useEffect(() => {
    if (paused !== false || window.location.hash !== '#redeem') return;
    const section = document.getElementById('redeem');
    section?.scrollIntoView({ block: 'center' });
    document.getElementById('redeem-code')?.focus({ preventScroll: true });
  }, [paused]);

  return (
    <PageFrame title="Buy traffic" hideTitle>
      <header className={styles.hero}>
        <Link href="/app" className={styles.back}><ArrowLeft aria-hidden="true" size={16} />Back to proxies</Link>
        <h2 className={styles.heroTitle}>Add traffic to your account</h2>
        <p className={styles.heroText}>Redeem a recharge code or buy 1 to 100 GB automatically with Binance Pay.</p>
      </header>

      <aside className={styles.help} aria-label="Support">
        <div>
          <strong>Need help? Contact our support</strong>
          <p>Recharge codes are sold by us and our resellers. For account, payment, code or connection questions, contact our support team.</p>
        </div>
        <ButtonLink href={publicBrand.supportUrl} target="_blank" rel="noreferrer" tone="primary" className={styles.helpButton}>
          {publicBrand.supportLabel}
          <ArrowUpRight aria-hidden="true" size={16} />
          <span className="op-sr"> (opens in a new tab)</span>
        </ButtonLink>
      </aside>

      {paused === null ? (
        <div className={styles.layout}><Skeleton height={360} /><Skeleton height={520} /></div>
      ) : paused ? (
        <Panel>
          <EmptyState icon={PauseCircle} title="Purchases are paused for maintenance">
            Buying traffic and redeeming codes are switched off for a short while. Your proxies keep working. This page checks again every 30 seconds.
          </EmptyState>
        </Panel>
      ) : (
        <div className={styles.layout}>
          <section id="redeem" className={styles.card} aria-labelledby="redeem-title">
            <h3 id="redeem-title" className={styles.cardTitle}>Redeem a recharge code</h3>
            <p className={styles.cardText}>Enter a single-use {publicBrand.name} code bought from us or a reseller to add its traffic.</p>
            <RedeemCode />
          </section>
          <section className={`${styles.card} ${styles.payCard}`} aria-labelledby="pay-title">
            <span className={styles.eyebrow}>Binance Pay, USDT</span>
            <h3 id="pay-title" className={styles.cardTitleLarge}>Add traffic with Binance Pay</h3>
            <p className={styles.cardText}>Choose from 1 to 100 GB. We add your traffic automatically once your payment is confirmed.</p>
            <Checkout initialAmount={initialAmount} />
          </section>
        </div>
      )}
    </PageFrame>
  );
}
