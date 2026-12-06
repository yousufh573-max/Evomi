'use client';

import { ReceiptText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatTrafficGb } from '@/lib/format';
import { isAbort } from '@/lib/http';
import { BUY_TRAFFIC } from '@/lib/routes';
import type { Transaction, TransactionPage } from '@/lib/types';
import { PageFrame, Panel } from '@/shell/ConsoleShell';
import { Button, ButtonLink } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Banner, EmptyState, Skeleton, StatusPill } from '@/ui/Feedback';
import { Pagination } from '@/ui/Pagination';
import { openableRow, Table, tableStyles } from '@/ui/Table';
import { methodName, outcomeOf, stageOf, when } from './describe';
import styles from './history.module.css';

const PAGE_SIZE = 10;

function Details({ transaction }: { transaction: Transaction }) {
  const outcome = outcomeOf(transaction);
  const rows: [string, React.ReactNode][] = [
    ['Amount', formatTrafficGb(transaction.amountGB)],
    ['Paid with', methodName(transaction.paymentMethod)],
    ['Status', <StatusPill key="status" tone={outcome.tone}>{outcome.label}</StatusPill>],
    ['Where it is', stageOf(transaction)],
    ['Created', when(transaction.createdAt)],
    ['Last change', transaction.updatedAt ? when(transaction.updatedAt) : 'No changes yet'],
    ['Reference', <code key="ref">{transaction.id}</code>],
  ];
  if (transaction.proofReference) rows.push(['Proof you sent', <code key="proof">{transaction.proofReference}</code>]);
  if (transaction.status === 'rejected' && transaction.rejectionReason) rows.push(['Why it was rejected', transaction.rejectionReason]);
  if (transaction.approvedAt) rows.push(['Approved', when(transaction.approvedAt)]);
  return (
    <dl className={styles.details}>
      {rows.map(([term, value]) => (
        <div key={term}><dt>{term}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

export function HistoryPage() {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: TransactionPage } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [open, setOpen] = useState<Transaction | null>(null);
  const key = `${page}:${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    api.user.getTransactions({ page, limit: PAGE_SIZE }, { signal: controller.signal })
      .then((data) => setResult({ key, data }))
      .catch((reason) => {
        if (!isAbort(reason)) setError({ key, message: reason instanceof Error ? reason.message : 'Your payments could not be loaded.' });
      });
    return () => controller.abort();
  }, [key, page]);

  const data = result?.key === key ? result.data : null;
  const failed = error?.key === key ? error.message : null;
  const list = data?.transactions ?? result?.data.transactions ?? [];

  return (
    <PageFrame title="Payments" lede="Every order and recharge code, newest first. Open one to see its details.">
      {failed ? <Banner tone="bad" action={<Button size="sm" onClick={() => setAttempt((count) => count + 1)}>Try again</Button>}>{failed}</Banner> : null}
      <Panel flush>
        {!result && !failed ? (
          <div className={styles.loading}>{[0, 1, 2, 3].map((row) => <Skeleton key={row} height={36} />)}</div>
        ) : null}
        {data && data.pagination.total === 0 ? (
          <EmptyState icon={ReceiptText} title="No payments yet" action={<ButtonLink href={BUY_TRAFFIC} tone="primary">Buy traffic</ButtonLink>}>
            Orders and recharge codes you use will be listed here.
          </EmptyState>
        ) : null}
        {list.length > 0 ? (
          <div aria-busy={!data}>
            <Table label="Payments">
              <thead>
                <tr><th>Date</th><th>Traffic</th><th>Paid with</th><th>Status</th><th>Reference</th></tr>
              </thead>
              <tbody>
                {list.map((transaction) => {
                  const outcome = outcomeOf(transaction);
                  return (
                    <tr key={transaction.id} {...openableRow(() => setOpen(transaction), `${formatTrafficGb(transaction.amountGB)} on ${when(transaction.createdAt)}, ${outcome.label}. Show details`)}>
                      <td data-label="Date">{when(transaction.createdAt)}</td>
                      <td data-label="Traffic" className={tableStyles.primary}>{formatTrafficGb(transaction.amountGB)}</td>
                      <td data-label="Paid with">{methodName(transaction.paymentMethod)}</td>
                      <td data-label="Status"><StatusPill tone={outcome.tone}>{outcome.label}</StatusPill></td>
                      <td data-label="Reference"><code className={tableStyles.mono}>{transaction.id.slice(-10)}</code></td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination
              page={page}
              totalPages={result!.data.pagination.totalPages}
              total={result!.data.pagination.total}
              pageSize={PAGE_SIZE}
              noun="payments"
              busy={!data}
              onPage={setPage}
            />
          </div>
        ) : null}
      </Panel>
      <Dialog open={open !== null} onClose={() => setOpen(null)} title="Payment details" footer={<Button onClick={() => setOpen(null)}>Close</Button>}>
        {open ? <Details transaction={open} /> : null}
      </Dialog>
    </PageFrame>
  );
}
