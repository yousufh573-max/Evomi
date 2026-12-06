'use client';

import { ArrowUpRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatTrafficGb } from '@/lib/format';
import { isAbort } from '@/lib/http';
import type { GatewayUsageHistory, Transaction } from '@/lib/types';
import { usageBars } from '@/lib/usageSeries';
import { Panel } from '@/shell/ConsoleShell';
import { ButtonLink } from '@/ui/Button';
import { Skeleton, StatusPill } from '@/ui/Feedback';
import { methodName, outcomeOf } from '../history/describe';
import styles from './proxies.module.css';

const USAGE_PAGE = '/app/usage';
const PAYMENTS_PAGE = '/app/history';
// Small amounts read in MB so a little traffic never shows as "0 GB".
const amount = (gb: number) => (gb > 0 && gb < 0.1 ? `${Math.max(1, Math.round(gb * 1000)).toLocaleString()} MB` : formatTrafficGb(gb));
const SHORT_DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

const viewAll = (href: string, label: string) => (
  <ButtonLink href={href} tone="quiet" size="sm" className={styles.sideLink}>
    {label}
    <ArrowUpRight aria-hidden="true" size={15} />
  </ButtonLink>
);

/** The last seven days of traffic, as a small bar chart beside the proxy settings. */
export function UsageCard() {
  const [data, setData] = useState<GatewayUsageHistory | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api.user.getGatewayUsageHistory('7d', { signal: controller.signal })
      .then(setData)
      .catch((reason) => {
        if (!isAbort(reason)) setFailed(reason instanceof Error ? reason.message : 'Usage could not be loaded.');
      });
    return () => controller.abort();
  }, []);

  const bars = data ? usageBars(data.history, '7d', new Date()) : [];
  const peak = Math.max(0, ...bars.map((bar) => bar.usedGB));

  return (
    <Panel title="Usage" note="Last 7 days" actions={viewAll(USAGE_PAGE, 'Details')}>
      {failed ? <p className={styles.sideEmpty}>{failed}</p> : null}
      {!data && !failed ? <Skeleton height={150} /> : null}
      {data ? (
        <div className={styles.usage}>
          <dl className={styles.usageTotals}>
            <div><dt>Used</dt><dd>{amount(data.usedGB)}</dd></div>
            <div><dt>Left</dt><dd>{formatTrafficGb(data.balanceGB)}</dd></div>
          </dl>
          {peak > 0 ? (
            <div className={styles.usageBars} role="img" aria-label={`Busiest day: ${amount(peak)}`}>
              {bars.map((bar, index) => (
                <span key={`${bar.label}:${index}`} className={styles.usageColumn} title={`${bar.label}: ${amount(bar.usedGB)}`}>
                  <span style={{ height: `${bar.usedGB > 0 ? Math.max((bar.usedGB / peak) * 100, 3) : 0}%` }} />
                </span>
              ))}
            </div>
          ) : (
            <p className={styles.sideEmpty}>No traffic used in the last 7 days.</p>
          )}
        </div>
      ) : null}
    </Panel>
  );
}

/** The newest payments and recharge codes, with a link to the full list. */
export function PaymentsCard() {
  const [list, setList] = useState<Transaction[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api.user.getTransactions({ page: 1, limit: 6 }, { signal: controller.signal })
      .then((data) => setList(data.transactions))
      .catch((reason) => {
        if (!isAbort(reason)) setFailed(reason instanceof Error ? reason.message : 'Your payments could not be loaded.');
      });
    return () => controller.abort();
  }, []);

  return (
    <Panel title="Payments" note="Newest first" actions={viewAll(PAYMENTS_PAGE, 'View all')}>
      {failed ? <p className={styles.sideEmpty}>{failed}</p> : null}
      {!list && !failed ? <Skeleton height={150} /> : null}
      {list && list.length === 0 ? <p className={styles.sideEmpty}>No payments yet. Orders and recharge codes show up here.</p> : null}
      {list && list.length > 0 ? (
        <ul className={styles.payments}>
          {list.map((transaction) => {
            const outcome = outcomeOf(transaction);
            return (
              <li key={transaction.id} className={styles.payment}>
                <div className={styles.paymentMain}>
                  <strong>{formatTrafficGb(transaction.amountGB)}</strong>
                  <span>{methodName(transaction.paymentMethod)}, {SHORT_DATE.format(new Date(transaction.createdAt))}</span>
                </div>
                <StatusPill tone={outcome.tone}>{outcome.label}</StatusPill>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Panel>
  );
}
