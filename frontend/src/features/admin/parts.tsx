'use client';

import { Check, X } from 'lucide-react';
import { adminApi, type PersonRef, type Tx } from '@/lib/adminApi';
import { methodLabel, needsReview, reference } from '@/lib/adminRules';
import { formatTrafficGb } from '@/lib/format';
import { notifyError, notifySuccess } from '@/lib/notify';
import { Button } from '@/ui/Button';
import { useConfirm } from '@/ui/Confirm';
import { StatusPill, type Tone } from '@/ui/Feedback';
import { openableRow, Table, tableStyles } from '@/ui/Table';
import { useOperator } from './OperatorContext';
import styles from './operator.module.css';

const STAMP = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** "20 Oct 2026, 14:05", or the fallback when there is no date. */
export const stamp = (iso: string | null | undefined, fallback = 'Not set') => (iso ? STAMP.format(new Date(iso)) : fallback);

export const who = (person?: PersonRef | null) => person?.fullName || person?.email || 'Unknown customer';

const STATUS: Record<Tx['status'], { label: string; tone: Tone }> = {
  waiting_payment: { label: 'Waiting for payment', tone: 'warn' },
  processing: { label: 'Adding traffic', tone: 'info' },
  review_required: { label: 'Needs review', tone: 'warn' },
  completed: { label: 'Completed', tone: 'ok' },
  rejected: { label: 'Rejected', tone: 'bad' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  failed: { label: 'Failed', tone: 'bad' },
};

export function TxPill({ tx }: { tx: Pick<Tx, 'status' | 'paymentMethod' | 'amountGB'> }) {
  if (tx.status === 'completed' && tx.paymentMethod === 'ADMIN_MANUAL' && tx.amountGB < 0) return <StatusPill tone="info">Reversed</StatusPill>;
  const { label, tone } = STATUS[tx.status];
  return <StatusPill tone={tone}>{label}</StatusPill>;
}

/** Saves a downloaded file; the address is released a minute later so slow browsers still finish. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const today = () => new Date().toISOString().slice(0, 10);

/** Old-style manual requests still waiting: approve adds the traffic, reject closes the request. */
function ManualDecision({ tx, onDone }: { tx: Tx; onDone(): void }) {
  const { failure, changed } = useOperator();
  const confirm = useConfirm();
  const decide = async (decision: 'approve' | 'reject') => {
    const ok = await confirm(decision === 'approve'
      ? { title: 'Approve this request?', message: `${formatTrafficGb(tx.amountGB)} is added to ${who(tx.user)} right away.`, confirmLabel: 'Approve' }
      : { title: 'Reject this request?', message: `${who(tx.user)} gets no traffic for it.`, confirmLabel: 'Reject', danger: true });
    if (!ok) return;
    try {
      await adminApi.transactions.decide(tx.id, decision, decision === 'reject' ? 'Rejected from the operator console.' : undefined);
      notifySuccess(decision === 'approve' ? 'Request approved.' : 'Request rejected.');
      changed();
      onDone();
    } catch (error) {
      notifyError(failure(error, `The request could not be ${decision === 'approve' ? 'approved' : 'rejected'}.`), 'manual-decision');
    }
  };
  return (
    <span className={styles.decide}>
      <Button size="sm" tone="primary" label="Approve request" icon={<Check aria-hidden="true" size={16} />} onClick={(event) => { event.stopPropagation(); void decide('approve'); }} />
      <Button size="sm" tone="secondary" label="Reject request" icon={<X aria-hidden="true" size={16} />} onClick={(event) => { event.stopPropagation(); void decide('reject'); }} />
    </span>
  );
}

/** Payments as a dense list; opening a row reviews it in the inspector. */
export function PaymentsTable({ rows, label, onChanged, selectedId }: { rows: Tx[]; label: string; onChanged(): void; selectedId?: string }) {
  const { inspect, inspecting } = useOperator();
  // Beside the docked inspector there is less room: the reference and date move under the amount.
  const full = !inspecting;
  return (
    <Table label={label}>
      <thead>
        <tr><th>Customer</th><th>Traffic</th><th>Method</th><th>Status</th>{full ? <><th>Reference</th><th>Last change</th></> : null}<th><span className="op-sr">Actions</span></th></tr>
      </thead>
      <tbody>
        {rows.map((tx) => (
          <tr key={tx.id} {...openableRow(() => inspect({ kind: 'payment', tx }), `Review ${formatTrafficGb(tx.amountGB)} for ${who(tx.user)}`, tx.id === selectedId)}>
            <td data-label="Customer">
              <span className={tableStyles.primary}>{who(tx.user)}</span>
              <span className={tableStyles.secondary}>{tx.user?.email ?? tx.userId}</span>
            </td>
            <td data-label="Traffic">
              <span className={tableStyles.primary}>{formatTrafficGb(tx.amountGB)}</span>
              {full ? null : <span className={tableStyles.secondary}>{stamp(tx.updatedAt || tx.createdAt)}</span>}
            </td>
            <td data-label="Method">{methodLabel(tx.paymentMethod)}</td>
            <td data-label="Status">
              <TxPill tx={tx} />
              {needsReview(tx) && tx.status !== 'review_required' ? <span className={tableStyles.secondary}>Needs review</span> : null}
            </td>
            {full ? (
              <>
                <td data-label="Reference"><code className={tableStyles.mono}>{reference(tx).slice(-12)}</code></td>
                <td data-label="Last change">{stamp(tx.updatedAt || tx.createdAt)}</td>
              </>
            ) : null}
            <td data-label="Actions" className={tableStyles.end}>
              {tx.paymentMethod === 'MANUAL' && tx.status === 'waiting_payment' ? <ManualDecision tx={tx} onDone={onChanged} /> : null}
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
