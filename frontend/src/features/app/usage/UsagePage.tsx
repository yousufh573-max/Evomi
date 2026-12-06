'use client';

import { Activity, ShoppingCart } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatTrafficGb } from '@/lib/format';
import { isAbort } from '@/lib/http';
import { BUY_TRAFFIC } from '@/lib/routes';
import type { GatewayUsageHistory, GatewayUsageRange } from '@/lib/types';
import { usageBars } from '@/lib/usageSeries';
import { PageFrame, Panel } from '@/shell/ConsoleShell';
import { ButtonLink } from '@/ui/Button';
import { Banner, EmptyState, Skeleton } from '@/ui/Feedback';
import { Segmented } from '@/ui/Segmented';
import { useAccountData } from '../AccountData';
import styles from './usage.module.css';

const RANGES: { value: GatewayUsageRange; label: string }[] = [
  { value: '24h', label: 'Last 24 hours' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
];

export function UsagePage() {
  const { summary } = useAccountData();
  const [range, setRange] = useState<GatewayUsageRange>('7d');
  const [usage, setUsage] = useState<{ range: GatewayUsageRange; data: GatewayUsageHistory } | null>(null);
  const [error, setError] = useState<{ range: GatewayUsageRange; message: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api.user.getGatewayUsageHistory(range, { signal: controller.signal })
      .then((data) => setUsage({ range, data }))
      .catch((reason) => {
        if (!isAbort(reason)) setError({ range, message: reason instanceof Error ? reason.message : 'Usage could not be loaded.' });
      });
    return () => controller.abort();
  }, [range]);

  const data = usage?.range === range ? usage.data : null;
  const failed = error?.range === range ? error.message : null;
  const bars = data ? usageBars(data.history, range, new Date()) : [];
  const peak = Math.max(0, ...bars.map((bar) => bar.usedGB));

  return (
    <PageFrame
      title="Usage"
      lede="How much traffic your proxies used. Every request counts at least half a kilobyte."
      actions={<Segmented<GatewayUsageRange> legend="Period" hideLegend value={range} options={RANGES} onChange={setRange} />}
    >
      {failed ? <Banner tone="bad">{failed}</Banner> : null}
      {summary && !summary.hasProxyAccount ? (
        <Panel>
          <EmptyState icon={ShoppingCart} title="Nothing used yet" action={<ButtonLink href={BUY_TRAFFIC} tone="primary">Buy traffic</ButtonLink>}>
            Usage shows up here once you have traffic and start sending requests through your proxies.
          </EmptyState>
        </Panel>
      ) : (
        <Panel
          title="Traffic used"
          actions={data ? (
            <dl className={styles.totals}>
              <div><dt>Used in this period</dt><dd>{formatTrafficGb(data.usedGB)}</dd></div>
              <div><dt>Left now</dt><dd>{formatTrafficGb(data.balanceGB)}</dd></div>
            </dl>
          ) : null}
        >
          {!data && !failed ? <Skeleton height={240} /> : null}
          {data && data.history.length === 0 ? (
            <EmptyState icon={Activity} title="No traffic in this period">Requests you send through your proxies are counted here.</EmptyState>
          ) : null}
          {data && data.history.length > 0 && peak === 0 ? (
            <EmptyState icon={Activity} title="No traffic in this period">Requests you send through your proxies are counted here.</EmptyState>
          ) : null}
          {data && data.history.length > 0 && peak > 0 ? (
            <figure className={styles.chart}>
              <div className={styles.plot}>
                <div className={styles.scale} aria-hidden="true">
                  <span>{formatTrafficGb(peak)}</span>
                  <span>{formatTrafficGb(peak / 2)}</span>
                  <span>0 GB</span>
                </div>
                <div className={styles.columns} aria-hidden="true">
                  {bars.map((bar, index) => (
                    <div key={`${bar.label}:${index}`} className={styles.column} title={`${bar.label}: ${formatTrafficGb(bar.usedGB)}`}>
                      <span className={styles.bar} style={{ height: `${peak > 0 && bar.usedGB > 0 ? Math.max((bar.usedGB / peak) * 100, 1.5) : 0}%` }} />
                    </div>
                  ))}
                </div>
                <div className={styles.axis} aria-hidden="true">
                  <span>{bars[0].label}</span>
                  <span>{bars.at(-1)!.label}{bars[0].at ? ' (UTC)' : ''}</span>
                </div>
              </div>
              <figcaption className={styles.caption}>
                Busiest {data.granularity === 'hour' ? 'hour' : 'day'}: {formatTrafficGb(peak)}
              </figcaption>
              <details className={styles.numbers}>
                <summary>Show the numbers</summary>
                <table>
                  <caption className="op-sr">Traffic used per {data.granularity}</caption>
                  <thead><tr><th scope="col">{data.granularity === 'hour' ? 'Hour' : 'Day'}</th><th scope="col">Used</th></tr></thead>
                  <tbody>
                    {bars.map((bar, index) => <tr key={`${bar.label}:${index}`}><th scope="row">{bar.label}</th><td>{formatTrafficGb(bar.usedGB)}</td></tr>)}
                  </tbody>
                </table>
              </details>
            </figure>
          ) : null}
        </Panel>
      )}
    </PageFrame>
  );
}
