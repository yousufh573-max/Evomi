'use client';

// Provider writes whose result was uncertain (a timeout, a crash mid-request) wait here for an operator.
// Balance writes are decided on this page; key resets settle from the current key on the customer's page.
import { CheckCheck, RefreshCw, Inbox } from 'lucide-react';
import { useEffect, useState } from 'react';
import { adminApi, type ReviewWrite, type WriteOutcome } from '@/lib/adminApi';
import { formatTrafficGb } from '@/lib/format';
import { isAbort } from '@/lib/http';
import { inputRules, textRuleError } from '@/lib/inputRules';
import { notifySuccess } from '@/lib/notify';
import { PageFrame, Panel } from '@/shell/ConsoleShell';
import { Button } from '@/ui/Button';
import { useConfirm } from '@/ui/Confirm';
import { Field, control } from '@/ui/Field';
import { Banner, EmptyState, Skeleton, StatusPill, type Tone } from '@/ui/Feedback';
import { Segmented } from '@/ui/Segmented';
import { Table, tableStyles } from '@/ui/Table';
import { useOperator } from '../OperatorContext';
import { VIEWS } from '../views';
import shared from '../operator.module.css';
import styles from './review.module.css';

type Filter = 'open' | 'settled' | 'all';
type Decision = Extract<WriteOutcome, 'APPLIED' | 'NOT_APPLIED'>;

const VIEW = VIEWS.find((view) => view.key === 'provider')!;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'open', label: 'Needs review' },
  { value: 'settled', label: 'Settled' },
  { value: 'all', label: 'All' },
];

const STATUS: Record<WriteOutcome, { label: string; tone: Tone }> = {
  PENDING: { label: 'Sending', tone: 'info' },
  UNKNOWN: { label: 'Needs review', tone: 'warn' },
  APPLIED: { label: 'Applied', tone: 'ok' },
  NOT_APPLIED: { label: 'Not applied', tone: 'neutral' },
};

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const when = (value: string) => dateTime.format(new Date(value));

/** Megabytes as GB, or "unknown" when the check could not read a number. */
const gb = (mb?: number | null) => (typeof mb === 'number' && Number.isFinite(mb) ? formatTrafficGb(mb / 1000) : 'unknown');

const isOpen = (write: ReviewWrite) => write.status === 'PENDING' || write.status === 'UNKNOWN';

function describeChange(write: ReviewWrite) {
  if (write.kind === 'KEY_RESET') return 'Proxy key reset';
  return `${write.kind === 'BALANCE_ADD' ? 'Add' : 'Remove'} ${gb(write.amountMb)}`;
}

async function fetchWrites(filter: Filter, signal: AbortSignal): Promise<ReviewWrite[]> {
  // Open writes are asked for by status, so an old one is never pushed off the list by newer settled ones.
  const list = filter === 'open'
    ? (await Promise.all([
      adminApi.writes.list({ status: 'UNKNOWN' }, { signal }),
      adminApi.writes.list({ status: 'PENDING' }, { signal }),
    ])).flat()
    : (await adminApi.writes.list({}, { signal })).filter((write) => filter === 'all' || !isOpen(write));
  return list.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

function Evidence({ write }: { write: ReviewWrite }) {
  if (!isOpen(write)) {
    return <span>Settled. Balance afterwards: <span className={styles.num}>{gb(write.balanceMb)}</span></span>;
  }
  const evidence = write.evidence;
  if (!evidence) {
    return <span className={shared.muted}>{write.nextCheckAt ? `Next automatic check ${when(write.nextCheckAt)}` : 'Waiting for an operator'}</span>;
  }
  if (evidence.reason) return <span>{evidence.reason}</span>;
  return (
    <div className={styles.evidence}>
      <dl className={styles.balances}>
        <div><dt>Before</dt><dd>{gb(evidence.balanceBeforeMb)}</dd></div>
        <div><dt>If applied</dt><dd>{gb(evidence.expectedIfAppliedMb)}</dd></div>
        <div><dt>At check</dt><dd>{gb(evidence.currentMb)}</dd></div>
      </dl>
      {evidence.matchesApplied ? <span className={styles.match}>The balance at the check matches &ldquo;applied&rdquo;.</span> : null}
      {evidence.matchesNotApplied ? <span className={styles.match}>The balance at the check matches &ldquo;not applied&rdquo;.</span> : null}
      {evidence.note ? <span>{evidence.note}</span> : null}
      {evidence.checkedAt ? <span className={tableStyles.secondary}>Checked {when(evidence.checkedAt)}</span> : null}
    </div>
  );
}

function LoadingRows() {
  return (
    <div className={styles.loading} role="status" aria-busy="true" aria-label="Loading provider writes">
      {[0, 1, 2, 3].map((row) => <Skeleton key={row} height={44} />)}
    </div>
  );
}

export function ProviderReviewView() {
  const { inspect, failure, changed, revision } = useOperator();
  const confirm = useConfirm();
  const [filter, setFilter] = useState<Filter>('open');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; writes: ReviewWrite[] } | null>(null);
  const [loadError, setLoadError] = useState<{ key: string; message: string } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [active, setActive] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const key = `${filter}:${attempt}:${revision}`;

  useEffect(() => {
    const controller = new AbortController();
    fetchWrites(filter, controller.signal)
      .then((writes) => setResult({ key, writes }))
      .catch((error) => {
        if (!isAbort(error)) setLoadError({ key, message: failure(error, 'Provider writes could not be loaded. Refresh to try again.') });
      });
    return () => controller.abort();
  }, [filter, key, failure]);

  const failed = loadError?.key === key ? loadError.message : null;
  const loading = result?.key !== key && !failed;
  // Rows from another filter are not shown while the new filter loads; the same filter keeps its rows on refresh.
  const writes = result && result.key.startsWith(`${filter}:`) ? result.writes : null;

  async function decide(write: ReviewWrite, outcome: Decision) {
    const note = notes[write.id] ?? '';
    const invalid = textRuleError('Resolution note', note, inputRules.adminInvestigationNote);
    if (invalid) {
      setNotice({ tone: 'bad', text: invalid });
      return;
    }
    const change = describeChange(write);
    const verdict = outcome === 'APPLIED' ? 'went through' : 'did not go through';
    const confirmed = await confirm({
      title: outcome === 'APPLIED' ? 'Record as applied?' : 'Record as not applied?',
      message: `Record that "${change}" for ${write.email ?? write.userId} ${verdict}? Check the provider's records first.`,
      confirmLabel: outcome === 'APPLIED' ? 'Mark applied' : 'Mark not applied',
    });
    if (!confirmed) return;
    setActive(`${outcome}:${write.id}`);
    setNotice(null);
    try {
      const response = await adminApi.writes.resolve(write.id, outcome, note.trim());
      const balance = typeof response.balance === 'number' ? `; the customer now has ${formatTrafficGb(response.balance)}` : '';
      const text = `Recorded as ${STATUS[outcome].label.toLowerCase()}${balance}.`;
      setNotice({ tone: 'ok', text });
      notifySuccess(text);
      setNotes((current) => ({ ...current, [write.id]: '' }));
      setAttempt((count) => count + 1);
      changed();
    } catch (error) {
      setNotice({ tone: 'bad', text: failure(error, 'The outcome could not be recorded. Try again.') });
    } finally {
      setActive(null);
    }
  }

  const openCustomer = (userId: string) => inspect({ kind: 'customer', userId });

  return (
    <PageFrame title={VIEW.title} lede={VIEW.lede}>
      <Panel
        flush
        title="Provider writes"
        note="Check the provider's records, then record what happened. The customer's balance is read again when you do."
        actions={(
          <div className={styles.controls}>
            <Segmented<Filter> legend="Show" hideLegend size="sm" value={filter} options={FILTERS} onChange={setFilter} />
            <Button
              size="sm"
              icon={<RefreshCw aria-hidden="true" size={16} />}
              busy={loading && writes !== null}
              busyText="Refreshing"
              disabled={loading}
              onClick={() => setAttempt((count) => count + 1)}
            >
              Refresh
            </Button>
          </div>
        )}
      >
        {failed || notice ? (
          <div className={styles.banners} aria-live="polite">
            {failed ? (
              <Banner tone="bad" action={<Button size="sm" onClick={() => setAttempt((count) => count + 1)}>Try again</Button>}>{failed}</Banner>
            ) : null}
            {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
          </div>
        ) : null}

        {writes === null && !failed ? <LoadingRows /> : null}

        {writes && writes.length === 0 ? (
          filter === 'open' ? (
            <EmptyState icon={CheckCheck} title="Nothing needs review">
              Every traffic change and key reset has a known result.
            </EmptyState>
          ) : (
            <EmptyState icon={Inbox} title={filter === 'settled' ? 'No settled writes' : 'No provider writes recorded'}>
              Traffic changes and proxy key resets are listed here once they are sent.
            </EmptyState>
          )
        ) : null}

        {writes && writes.length > 0 ? (
          <div aria-busy={loading || active !== null}>
            <Table label="Provider writes">
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col">Change</th>
                  <th scope="col">Status</th>
                  <th scope="col">What the check found</th>
                  <th scope="col">Decision</th>
                </tr>
              </thead>
              <tbody>
                {writes.map((write) => {
                  const status = STATUS[write.status];
                  const noteId = `review-note-${write.id}`;
                  return (
                    <tr key={write.id}>
                      <td data-label="Customer">
                        <button type="button" className={styles.person} onClick={() => openCustomer(write.userId)}>
                          {write.email ?? write.userId}
                        </button>
                        {write.username ? <span className={`${tableStyles.secondary} ${tableStyles.mono}`}>{write.username}</span> : null}
                        <span className={tableStyles.secondary}>{when(write.createdAt)}</span>
                      </td>
                      <td data-label="Change">
                        <span className={`${tableStyles.primary} ${styles.num}`}>{describeChange(write)}</span>
                        {write.transactionId ? (
                          <span className={tableStyles.secondary}>Payment <code className={tableStyles.mono}>{write.transactionId}</code></span>
                        ) : null}
                      </td>
                      <td data-label="Status"><StatusPill tone={status.tone}>{status.label}</StatusPill></td>
                      <td data-label="Found" className={styles.evidenceCell}><Evidence write={write} /></td>
                      <td data-label="Decision" className={styles.decisionCell}>
                        {!isOpen(write) ? (
                          <span className={shared.muted}>Settled</span>
                        ) : write.kind === 'KEY_RESET' ? (
                          <Button size="sm" onClick={() => openCustomer(write.userId)}>Check on customer page</Button>
                        ) : (
                          <div className={styles.decision}>
                            <Field
                              label="Resolution note"
                              htmlFor={noteId}
                              hint={{ id: `${noteId}-hint`, text: inputRules.adminInvestigationNote.hint, below: true }}
                            >
                              <textarea
                                id={noteId}
                                className={`${control} ${styles.note}`}
                                required
                                minLength={inputRules.adminInvestigationNote.minLength}
                                maxLength={inputRules.adminInvestigationNote.maxLength}
                                aria-describedby={`${noteId}-hint`}
                                value={notes[write.id] ?? ''}
                                disabled={active !== null}
                                placeholder="What you found in the provider's records"
                                onChange={(event) => setNotes((current) => ({ ...current, [write.id]: event.target.value }))}
                              />
                            </Field>
                            <div className={shared.row}>
                              <Button
                                size="sm"
                                tone="primary"
                                busy={active === `APPLIED:${write.id}`}
                                busyText="Recording"
                                disabled={active !== null}
                                onClick={() => void decide(write, 'APPLIED')}
                              >
                                Mark applied
                              </Button>
                              <Button
                                size="sm"
                                busy={active === `NOT_APPLIED:${write.id}`}
                                busyText="Recording"
                                disabled={active !== null}
                                onClick={() => void decide(write, 'NOT_APPLIED')}
                              >
                                Mark not applied
                              </Button>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        ) : null}
      </Panel>
    </PageFrame>
  );
}
