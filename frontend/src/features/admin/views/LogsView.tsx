'use client';

// Server errors and warnings, read from the backend's daily archives. Loaded on demand; nothing polls.
import { Archive, RefreshCw, ScrollText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { adminApi, type LogEntry, type LogLevel } from '@/lib/adminApi';
import { isAbort } from '@/lib/http';
import { PageFrame, Panel } from '@/shell/ConsoleShell';
import { Button } from '@/ui/Button';
import { Field, controlSmall } from '@/ui/Field';
import { Banner, EmptyState, Skeleton, StatusPill } from '@/ui/Feedback';
import { Table, tableStyles } from '@/ui/Table';
import { useOperator } from '../OperatorContext';
import { VIEWS } from '../views';
import shared from '../operator.module.css';
import styles from './logs.module.css';

const VIEW = VIEWS.find((view) => view.key === 'logs')!;
const LIMIT = 200;

type LevelFilter = 'all' | LogLevel;

const LEVELS: { value: LevelFilter; label: string }[] = [
  { value: 'all', label: 'All levels' },
  { value: 'error', label: 'Errors' },
  { value: 'warn', label: 'Warnings' },
];

const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const timeOf = (value: string) => clock.format(new Date(value));

function LevelPill({ level }: { level: LogLevel }) {
  return level === 'error' ? <StatusPill tone="bad">Error</StatusPill> : <StatusPill tone="warn">Warning</StatusPill>;
}

export function LogsView() {
  const { failure } = useOperator();
  const [attempt, setAttempt] = useState(0);
  const [days, setDays] = useState<{ attempt: number; dates: string[] } | null>(null);
  const [daysError, setDaysError] = useState<{ attempt: number; message: string } | null>(null);
  const [date, setDate] = useState('');
  const [level, setLevel] = useState<LevelFilter>('all');
  const [entries, setEntries] = useState<{ key: string; list: LogEntry[] } | null>(null);
  const [entriesError, setEntriesError] = useState<{ key: string; message: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    adminApi.logs.dates({ signal: controller.signal })
      .then(({ dates }) => {
        // Keep the chosen day while it is still archived; otherwise show the first one listed.
        setDate((current) => (current && dates.includes(current) ? current : (dates[0] ?? '')));
        setDays({ attempt, dates });
      })
      .catch((error) => {
        if (!isAbort(error)) setDaysError({ attempt, message: failure(error, 'The log archive list could not be loaded.') });
      });
    return () => controller.abort();
  }, [attempt, failure]);

  // Entries load once the day list for this refresh has arrived, so a refresh asks for them only once.
  const ready = days?.attempt === attempt;
  const entriesKey = `${days?.attempt ?? -1}:${date}:${level}`;

  useEffect(() => {
    if (!ready || !date) return;
    const controller = new AbortController();
    adminApi.logs.entries({ date, limit: LIMIT, ...(level === 'all' ? {} : { level }) }, { signal: controller.signal })
      .then((data) => setEntries({ key: entriesKey, list: data.entries }))
      .catch((error) => {
        if (!isAbort(error)) setEntriesError({ key: entriesKey, message: failure(error, 'Log entries could not be loaded.') });
      });
    return () => controller.abort();
  }, [ready, date, level, entriesKey, failure]);

  const dates = days?.dates ?? [];
  const datesFailed = daysError?.attempt === attempt ? daysError.message : null;
  const entriesFailed = entriesError?.key === entriesKey ? entriesError.message : null;
  const datesLoading = !ready && !datesFailed;
  const noArchives = ready && dates.length === 0;
  const entriesLoading = !datesFailed && !noArchives && entries?.key !== entriesKey && !entriesFailed;
  const list = noArchives ? [] : (entries?.list ?? []);
  const shown = entries !== null || noArchives;

  return (
    <PageFrame
      title={VIEW.title}
      lede={VIEW.lede}
      actions={(
        <Button
          icon={<RefreshCw aria-hidden="true" size={16} />}
          busy={(datesLoading || entriesLoading) && shown}
          busyText="Refreshing"
          disabled={datesLoading || entriesLoading}
          onClick={() => setAttempt((count) => count + 1)}
        >
          Refresh logs
        </Button>
      )}
    >
      <Panel flush>
        <div className={styles.filters}>
          <Field label="Day" htmlFor="logs-date" className={styles.filter}>
            <select
              id="logs-date"
              className={`${controlSmall} ${styles.mono}`}
              value={date}
              disabled={dates.length === 0}
              onChange={(event) => setDate(event.target.value)}
            >
              {dates.length === 0 ? <option value="">No archives</option> : dates.map((day) => <option key={day} value={day}>{day}</option>)}
            </select>
          </Field>
          <Field label="Level" htmlFor="logs-level" className={styles.filter}>
            <select
              id="logs-level"
              className={controlSmall}
              value={level}
              onChange={(event) => setLevel(event.target.value as LevelFilter)}
            >
              {LEVELS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </Field>
          <p className={`${shared.muted} ${styles.limit}`}>Up to {LIMIT} entries per day.</p>
        </div>

        {datesFailed || entriesFailed ? (
          <div className={styles.banner}>
            <Banner tone="bad" action={<Button size="sm" onClick={() => setAttempt((count) => count + 1)}>Try again</Button>}>
              {datesFailed ?? entriesFailed}
            </Banner>
          </div>
        ) : null}

        {!shown && (datesLoading || entriesLoading) ? (
          <div className={styles.loading} role="status" aria-busy="true" aria-label="Loading log entries">
            {[0, 1, 2, 3, 4].map((row) => <Skeleton key={row} height={40} />)}
          </div>
        ) : null}

        {noArchives ? (
          <EmptyState icon={Archive} title="No log archives yet">
            The server writes a new archive the first day it records an error or warning.
          </EmptyState>
        ) : shown && !entriesLoading && !entriesFailed && list.length === 0 ? (
          <EmptyState icon={ScrollText} title="Nothing logged">
            No {level === 'error' ? 'errors' : level === 'warn' ? 'warnings' : 'errors or warnings'} were recorded on {date}.
          </EmptyState>
        ) : null}

        {list.length > 0 ? (
          <div aria-busy={entriesLoading}>
            <Table label={`Log entries for ${date}`}>
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Level</th>
                  <th scope="col">Request</th>
                  <th scope="col">Source</th>
                  <th scope="col">Message</th>
                </tr>
              </thead>
              <tbody>
                {list.map((entry, index) => (
                  <tr key={`${entry.timestamp}:${entry.requestId ?? '-'}:${entry.source}:${index}`}>
                    <td data-label="Time">
                      <span className={`${tableStyles.primary} ${styles.mono}`}>{timeOf(entry.timestamp)}</span>
                      <span className={`${tableStyles.secondary} ${entry.requestId ? styles.mono : ''}`}>{entry.requestId ?? 'No request id'}</span>
                    </td>
                    <td data-label="Level"><LevelPill level={entry.level} /></td>
                    <td data-label="Request" className={styles.request}>
                      <span className={`${tableStyles.primary} ${styles.mono}`}>{entry.method ?? 'Background'}</span>
                      <span className={`${tableStyles.secondary} ${entry.path ? styles.mono : ''} ${styles.wrap}`}>{entry.path ?? 'No route context'}</span>
                      {entry.statusCode ? <span className={`${tableStyles.secondary} ${styles.num}`}>Status {entry.statusCode}</span> : null}
                    </td>
                    <td data-label="Source">
                      <code className={`${tableStyles.mono} ${styles.wrap}`}>{entry.source}</code>
                      {entry.errorName ? <span className={tableStyles.secondary}>{entry.errorName}</span> : null}
                    </td>
                    <td data-label="Message" className={styles.message}>{entry.message}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        ) : null}
      </Panel>
    </PageFrame>
  );
}
