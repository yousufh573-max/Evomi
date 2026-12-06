'use client';

import { Download, Search, Users } from 'lucide-react';
import { useCallback, useState, type FormEvent } from 'react';
import { adminApi, type Customer, type Page } from '@/lib/adminApi';
import { formatTrafficGb } from '@/lib/format';
import { PageFrame, Panel } from '@/shell/ConsoleShell';
import { Button } from '@/ui/Button';
import { Banner, EmptyState, Skeleton, StatusPill } from '@/ui/Feedback';
import { control, Field } from '@/ui/Field';
import { Pagination } from '@/ui/Pagination';
import { openableRow, Table, tableStyles } from '@/ui/Table';
import { useOperator } from '../OperatorContext';
import { saveFile, stamp, today } from '../parts';
import { useLoad, usePolling } from '../usePolling';
import { VIEWS } from '../views';
import styles from '../operator.module.css';

const INFO = VIEWS.find((view) => view.key === 'users')!;

export function CustomersView() {
  const { failure, revision, inspect } = useOperator();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ rows: Customer[]; page: Page } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await adminApi.customers.list({ page, limit, search: search || undefined }, { signal });
      if (data.pagination.totalPages > 0 && page > data.pagination.totalPages) return setPage(data.pagination.totalPages);
      setResult({ rows: data.users, page: data.pagination });
      setError(null);
    } catch (reason) {
      if (!signal?.aborted) setError(failure(reason, 'Customers could not be loaded.'));
    }
  }, [page, limit, search, failure]);

  usePolling(load, { immediate: false });
  useLoad(load, `${revision}:${attempt}`);

  function find(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(typed.trim());
    setAttempt((count) => count + 1);
  }

  async function exportCsv() {
    setExporting(true);
    try {
      saveFile(await adminApi.exports.customers(), `users-${today()}.csv`);
    } catch (reason) {
      setError(failure(reason, 'The export failed.'));
    } finally {
      setExporting(false);
    }
  }

  return (
    <PageFrame
      title={INFO.title}
      lede={INFO.lede}
      actions={<Button icon={<Download aria-hidden="true" size={16} />} busy={exporting} busyText="Exporting…" onClick={() => void exportCsv()}>Export CSV</Button>}
    >
      <form className={styles.search} onSubmit={find} role="search">
        <Field label="Find a customer" htmlFor="find-customer" className={styles.grow}>
          <input id="find-customer" className={control} value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Name or email" autoComplete="off" />
        </Field>
        <Button type="submit" icon={<Search aria-hidden="true" size={16} />} className={styles.alignEnd}>Find</Button>
        {search ? <Button tone="quiet" className={styles.alignEnd} onClick={() => { setTyped(''); setSearch(''); setPage(1); }}>Clear</Button> : null}
      </form>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <Panel flush>
        {!result ? <div className={styles.padded}><Skeleton height={220} /></div> : result.rows.length === 0 ? (
          <EmptyState icon={Users} title={search ? 'Nobody matches that search' : 'No customers yet'}>{search ? 'Try part of the email address.' : 'People who sign up appear here.'}</EmptyState>
        ) : (
          <>
            <Table label="Customers">
              <thead><tr><th>Customer</th><th>Proxy access</th><th className={tableStyles.end}>Traffic left</th><th>Joined</th></tr></thead>
              <tbody>
                {result.rows.map((customer) => (
                  <tr key={customer.id} {...openableRow(() => inspect({ kind: 'customer', userId: customer.id }), `Open ${customer.email}`)}>
                    <td data-label="Customer">
                      <span className={tableStyles.primary}>{customer.fullName || customer.email}</span>
                      <span className={tableStyles.secondary}>{customer.email}</span>
                    </td>
                    <td data-label="Proxy access">{customer.subUser ? <StatusPill tone="ok">Active</StatusPill> : <StatusPill tone="neutral">Not created</StatusPill>}</td>
                    <td data-label="Traffic left" className={tableStyles.end}>{customer.subUser ? formatTrafficGb(customer.subUser.trafficBalanceGB) : '—'}</td>
                    <td data-label="Joined">{stamp(customer.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={page} totalPages={result.page.totalPages} total={result.page.total} pageSize={limit} noun="customers" onPage={setPage} pageSizes={[10, 20, 50]} onPageSize={(size) => { setLimit(size); setPage(1); }} />
          </>
        )}
      </Panel>
    </PageFrame>
  );
}
