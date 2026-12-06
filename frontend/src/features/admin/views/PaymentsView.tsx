'use client';

import { Download, ReceiptText, Search } from 'lucide-react';
import { useCallback, useId, useState, type FormEvent } from 'react';
import { adminApi, type Page, type Tx, type TxStatus } from '@/lib/adminApi';
import { formatTrafficGb } from '@/lib/format';
import { PageFrame, Panel } from '@/shell/ConsoleShell';
import { Button } from '@/ui/Button';
import { Banner, EmptyState, Skeleton } from '@/ui/Feedback';
import { control, controlSmall, Field } from '@/ui/Field';
import { Pagination } from '@/ui/Pagination';
import { useOperator } from '../OperatorContext';
import { PaymentsTable, saveFile, today } from '../parts';
import { useLoad, usePolling } from '../usePolling';
import { VIEWS } from '../views';
import styles from '../operator.module.css';

const INFO = VIEWS.find((view) => view.key === 'topups')!;
const STATUSES: { value: TxStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'waiting_payment', label: 'Waiting for payment' },
  { value: 'processing', label: 'Adding traffic' },
  { value: 'review_required', label: 'Needs review' },
  { value: 'completed', label: 'Completed' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'failed', label: 'Failed' },
];

export function PaymentsView() {
  const { failure, revision } = useOperator();
  const statusId = useId();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [status, setStatus] = useState<TxStatus | 'all'>('all');
  const [typed, setTyped] = useState('');
  const [txId, setTxId] = useState('');
  const [result, setResult] = useState<{ rows: Tx[]; page: Page } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await adminApi.transactions.list({ page, limit, status: status === 'all' ? undefined : status, transactionId: txId || undefined }, { signal });
      // A page past the end (rows were settled meanwhile) moves back to the last one.
      if (data.pagination.totalPages > 0 && page > data.pagination.totalPages) return setPage(data.pagination.totalPages);
      setResult({ rows: data.transactions, page: data.pagination });
      setError(null);
    } catch (reason) {
      if (!signal?.aborted) setError(failure(reason, 'Payments could not be loaded.'));
    }
  }, [page, limit, status, txId, failure]);

  usePolling(load, { immediate: false });
  useLoad(load, revision);

  function find(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setStatus('all');
    setTxId(typed.trim());
  }

  async function exportCsv() {
    setExporting(true);
    try {
      saveFile(await adminApi.exports.transactions({ status: status === 'all' ? undefined : status }), `transactions-${today()}.csv`);
    } catch (reason) {
      setError(failure(reason, 'The export failed.'));
    } finally {
      setExporting(false);
    }
  }

  const rows = result?.rows ?? [];
  const waiting = rows.filter((tx) => tx.status === 'waiting_payment').length;
  const traffic = rows.reduce((sum, tx) => sum + tx.amountGB, 0);

  return (
    <PageFrame
      title={INFO.title}
      lede={INFO.lede}
      actions={<Button icon={<Download aria-hidden="true" size={16} />} busy={exporting} busyText="Exporting…" onClick={() => void exportCsv()}>Export CSV</Button>}
    >
      <div className={styles.toolbar}>
        <form className={styles.search} onSubmit={find} role="search">
          <Field label="Find a payment" htmlFor="find-payment" className={styles.grow}>
            <input id="find-payment" className={control} value={typed} onChange={(event) => setTyped(event.target.value)} maxLength={128} placeholder="Payment ID" autoComplete="off" spellCheck={false} />
          </Field>
          <Button type="submit" icon={<Search aria-hidden="true" size={16} />} className={styles.alignEnd}>Find</Button>
          {txId ? <Button tone="quiet" className={styles.alignEnd} onClick={() => { setTyped(''); setTxId(''); setPage(1); }}>Clear</Button> : null}
        </form>
        <Field label="Status" htmlFor={statusId}>
          <select id={statusId} className={controlSmall} value={status} disabled={Boolean(txId)} onChange={(event) => { setStatus(event.target.value as TxStatus | 'all'); setPage(1); }}>
            {STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </Field>
      </div>
      <p className={styles.muted}>Exports cover the last 31 days for the chosen status. On this page: {waiting} waiting, {formatTrafficGb(traffic)} of traffic.</p>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <Panel flush>
        {!result ? <div className={styles.padded}><Skeleton height={220} /></div> : rows.length === 0 ? (
          <EmptyState icon={ReceiptText} title={txId ? 'No payment with that ID' : 'No payments match'}>Change the status filter, or clear the search.</EmptyState>
        ) : (
          <>
            <PaymentsTable rows={rows} label="Payments" onChanged={() => void load()} />
            <Pagination page={page} totalPages={result.page.totalPages} total={result.page.total} pageSize={limit} noun="payments" onPage={setPage} pageSizes={[10, 20, 50]} onPageSize={(size) => { setLimit(size); setPage(1); }} />
          </>
        )}
      </Panel>
    </PageFrame>
  );
}
