'use client';

import { CheckCircle2, RefreshCw } from 'lucide-react';
import { useCallback, useState } from 'react';
import { adminApi, type OverviewData, type ReviewWrite, type Tx } from '@/lib/adminApi';
import { countOf, formatTrafficGb } from '@/lib/format';
import { PageFrame, Panel } from '@/shell/ConsoleShell';
import { Button } from '@/ui/Button';
import { Banner, EmptyState, Skeleton, StatusPill } from '@/ui/Feedback';
import { openableRow, Table, tableStyles } from '@/ui/Table';
import { useOperator } from '../OperatorContext';
import { PaymentsTable, stamp, who } from '../parts';
import { useLoad, usePolling } from '../usePolling';
import { VIEWS } from '../views';
import styles from '../operator.module.css';

const INFO = VIEWS.find((view) => view.key === 'overview')!;

type Waiting =
  | { kind: 'payment'; at: string; tx: Tx }
  | { kind: 'write'; at: string; write: ReviewWrite };

const mbToGb = (mb: number) => formatTrafficGb(mb / 1000);

/** The headline figures as cards: each a label, one large value, and a line of context. Hidden if they failed to load. */
function Totals({ overview, failed }: { overview: OverviewData | null; failed: boolean }) {
  const totals = overview?.totals;
  const balance = overview?.resellerBalance?.balance;
  const known = balance != null && Number.isFinite(balance);
  const cards = totals ? [
    { label: 'Customers', value: totals.users.toLocaleString(), note: `${totals.provisionedUsers.toLocaleString()} with proxy access` },
    { label: 'Traffic sold', value: formatTrafficGb(totals.completedTrafficGB), note: `in ${countOf(totals.completedTopUps, 'payment')}` },
    { label: 'Reseller balance', value: known ? formatTrafficGb(balance) : 'Unavailable', note: known ? 'Left to sell' : 'The provider could not be reached' },
    { label: 'Awaiting payment', value: totals.pendingTopUps.toLocaleString(), note: `${totals.pendingTopUps === 1 ? 'payment is' : 'payments are'} waiting for money` },
  ] : null;
  if (!cards && failed) return null;
  return (
    <dl className={styles.stats} aria-busy={!cards}>
      {cards ? cards.map((card) => (
        <div key={card.label} className={styles.stat}>
          <dt>{card.label}</dt>
          <dd>
            <span className={styles.statValue}>{card.value}</span>
            <span className={styles.statNote}>{card.note}</span>
          </dd>
        </div>
      )) : Array.from({ length: 4 }, (_, index) => <div key={index} className={styles.stat}><Skeleton height={64} /></div>)}
    </dl>
  );
}

/** Leads with what needs a decision: payments stuck in review and provider writes with an unknown result. */
export function OverviewView() {
  const { failure, revision, inspect } = useOperator();
  const [data, setData] = useState<{ overview: OverviewData; queue: Waiting[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const [overview, review, unknown, pending] = await Promise.all([
        adminApi.overview({ signal }),
        adminApi.transactions.list({ page: 1, limit: 50, status: 'review_required' }, { signal }),
        adminApi.writes.list({ status: 'UNKNOWN' }, { signal }),
        adminApi.writes.list({ status: 'PENDING' }, { signal }),
      ]);
      const queue: Waiting[] = [
        ...review.transactions.map((tx) => ({ kind: 'payment' as const, at: tx.updatedAt || tx.createdAt, tx })),
        ...[...unknown, ...pending].map((write) => ({ kind: 'write' as const, at: write.createdAt, write })),
      ].sort((a, b) => a.at.localeCompare(b.at));
      setData({ overview, queue });
      setError(null);
    } catch (reason) {
      if (!signal?.aborted) setError(failure(reason, 'The overview could not be loaded.'));
    }
  }, [failure]);

  usePolling(load, { immediate: false });
  useLoad(load, revision);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <PageFrame
      title={INFO.title}
      lede={INFO.lede}
      actions={<Button icon={<RefreshCw aria-hidden="true" size={16} />} busy={refreshing} busyText="Refreshing…" onClick={() => void refresh()}>Refresh</Button>}
    >
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <Totals overview={data?.overview ?? null} failed={Boolean(error)} />
      <Panel title="Needs attention" note="Oldest first. Open a row to decide." flush>
        {!data ? <div className={styles.padded}><Skeleton height={140} /></div> : data.queue.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="Nothing needs a decision">Payments waiting for review and uncertain provider writes appear here.</EmptyState>
        ) : (
          <Table label="Needs attention">
            <thead><tr><th>What</th><th>Customer</th><th>Amount</th><th>Since</th></tr></thead>
            <tbody>
              {data.queue.map((item) => item.kind === 'payment' ? (
                <tr key={`p:${item.tx.id}`} {...openableRow(() => inspect({ kind: 'payment', tx: item.tx }), `Review the payment from ${who(item.tx.user)}`)}>
                  <td data-label="What"><StatusPill tone="warn">Payment review</StatusPill></td>
                  <td data-label="Customer"><span className={tableStyles.primary}>{who(item.tx.user)}</span><span className={tableStyles.secondary}>{item.tx.user?.email}</span></td>
                  <td data-label="Amount">{formatTrafficGb(item.tx.amountGB)}</td>
                  <td data-label="Since">{stamp(item.at)}</td>
                </tr>
              ) : (
                <tr key={`w:${item.write.id}`} {...openableRow(() => inspect({ kind: 'customer', userId: item.write.userId }), `Open ${item.write.email ?? 'the customer'} to check a provider write`)}>
                  <td data-label="What"><StatusPill tone={item.write.status === 'UNKNOWN' ? 'warn' : 'info'}>{item.write.status === 'UNKNOWN' ? 'Provider write unknown' : 'Provider write sending'}</StatusPill></td>
                  <td data-label="Customer"><span className={tableStyles.primary}>{item.write.email ?? item.write.userId}</span><span className={tableStyles.secondary}>{item.write.username}</span></td>
                  <td data-label="Amount">{item.write.kind === 'KEY_RESET' ? 'Key reset' : `${item.write.kind === 'BALANCE_REMOVE' ? '−' : '+'}${mbToGb(item.write.amountMb)}`}</td>
                  <td data-label="Since">{stamp(item.at)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <Panel title="Latest payments" flush>
        {!data ? <div className={styles.padded}><Skeleton height={160} /></div> : data.overview.recentTransactions.length === 0 ? (
          <p className={`${styles.muted} ${styles.padded}`}>No payments yet.</p>
        ) : (
          <PaymentsTable rows={data.overview.recentTransactions} label="Latest payments" onChanged={() => void load()} />
        )}
      </Panel>
    </PageFrame>
  );
}
