'use client';

import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { adminApi, type CustomerDetail, type ProxyKeyResetResult, type SignInActivity, type TrafficDirection } from '@/lib/adminApi';
import { plainWords, trafficCeiling, trafficKey } from '@/lib/adminRules';
import { formatTrafficGb } from '@/lib/format';
import { inputRules, numberRuleError, textRuleError } from '@/lib/inputRules';
import { notifySuccess } from '@/lib/notify';
import { isValidPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@/lib/passwordPolicy';
import { Button } from '@/ui/Button';
import { useConfirm } from '@/ui/Confirm';
import { CopyButton } from '@/ui/CopyButton';
import { Dialog } from '@/ui/Dialog';
import { Banner, Skeleton, StatusPill } from '@/ui/Feedback';
import { control, controlMono, Field, Hint } from '@/ui/Field';
import { Pagination } from '@/ui/Pagination';
import { Segmented } from '@/ui/Segmented';
import { openableRow, Table, tableStyles } from '@/ui/Table';
import { Inspector } from './Inspector';
import { useOperator } from './OperatorContext';
import { useLoad } from './usePolling';
import { stamp, TxPill } from './parts';
import styles from './operator.module.css';

type Tab = 'account' | 'security';
type Notice = { tone: 'ok' | 'bad'; text: string } | null;

/** One customer: proxy access, traffic, payments, and account security. */
export function CustomerInspector({ userId, onBack, backLabel }: { userId: string; onBack?: () => void; backLabel?: string }) {
  const { failure, changed, closeInspector, inspect, revision } = useOperator();
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('account');
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(async (signal?: AbortSignal) => {
    try {
      setDetail(await adminApi.customers.get(userId, { signal }));
      setLoadError(null);
    } catch (reason) {
      if (!signal?.aborted) setLoadError(failure(reason, 'This customer could not be loaded.'));
    }
  }, [userId, failure]);

  useLoad(reload, revision);

  const title = detail ? detail.fullName || detail.email : 'Customer';
  return (
    <Inspector title={title} onClose={closeInspector} onBack={onBack} backLabel={backLabel} busy={busy !== null}>
      {loadError ? <Banner tone="bad">{loadError}</Banner> : null}
      {!detail ? (loadError ? null : <><Skeleton height={60} /><Skeleton height={180} /></>) : (
        <>
          <p className={styles.muted}>{detail.email} · joined {stamp(detail.createdAt)}</p>
          <Segmented<Tab>
            legend="Customer section"
            hideLegend
            value={tab}
            options={[{ value: 'account', label: 'Account and traffic' }, { value: 'security', label: 'Security' }]}
            onChange={setTab}
          />
          {tab === 'account' ? (
            <AccountTab detail={detail} busy={busy} setBusy={setBusy} reload={reload} changed={changed} failure={failure} openPayment={(tx) => inspect({ kind: 'payment', tx }, true)} />
          ) : (
            <SecurityTab detail={detail} setDetail={setDetail} busy={busy} setBusy={setBusy} reload={reload} failure={failure} />
          )}
        </>
      )}
    </Inspector>
  );
}

interface TabProps {
  detail: CustomerDetail;
  busy: string | null;
  setBusy(value: string | null): void;
  reload(): Promise<void>;
  failure(error: unknown, fallback: string): string;
}

function AccountTab({ detail, busy, setBusy, reload, changed, failure, openPayment }: TabProps & { changed(): void; openPayment(tx: CustomerDetail['transactions'][number]): void }) {
  const confirm = useConfirm();
  const account = detail.subUser;
  const [notice, setNotice] = useState<Notice>(null);
  const [direction, setDirection] = useState<TrafficDirection>('add');
  const [amount, setAmount] = useState('1');
  const [note, setNote] = useState('');
  const [resolution, setResolution] = useState<'CONFIRM_NOT_CREATED' | 'LINK_CREATED'>('CONFIRM_NOT_CREATED');
  const [findings, setFindings] = useState('');
  const [linked, setLinked] = useState({ id: '', login: '', password: '' });

  const balance = account?.trafficBalanceGB ?? 0;
  const ceiling = trafficCeiling(direction, balance);

  async function provision() {
    const ok = await confirm({ title: 'Create proxy access?', message: `A proxy login is created for ${detail.email} with the provider.`, confirmLabel: 'Create access' });
    if (!ok) return;
    setBusy('provision');
    setNotice(null);
    try {
      await adminApi.customers.provision(detail.id);
      await reload();
      changed();
      setNotice({ tone: 'ok', text: 'Proxy access created.' });
    } catch (reason) {
      setNotice({ tone: 'bad', text: failure(reason, 'Proxy access could not be created.') });
      await reload();
    } finally {
      setBusy(null);
    }
  }

  async function settleProvisioning(event: FormEvent) {
    event.preventDefault();
    const problem = textRuleError('Investigation notes', findings, inputRules.adminInvestigationNote)
      ?? (resolution === 'LINK_CREATED' && (!linked.id.trim() || !linked.login.trim() || !linked.password)
        ? 'To link an existing account, enter its provider ID, login and password.' : null);
    if (problem) return setNotice({ tone: 'bad', text: problem });
    const ok = await confirm({
      title: resolution === 'LINK_CREATED' ? 'Link the existing provider account?' : 'Record that no account was created?',
      message: 'Only do this after checking the provider’s own records. It is saved to the audit log.',
      confirmLabel: 'Save outcome',
    });
    if (!ok) return;
    setBusy('settle');
    setNotice(null);
    try {
      await adminApi.customers.resolveProvisioning(detail.id, {
        resolution,
        adminNotes: findings.trim(),
        ...(resolution === 'LINK_CREATED' ? { providerId: linked.id.trim(), username: linked.login.trim(), password: linked.password } : {}),
      });
      setLinked({ id: '', login: '', password: '' });
      await reload();
      changed();
      setNotice({ tone: 'ok', text: 'Provider account outcome saved.' });
    } catch (reason) {
      setNotice({ tone: 'bad', text: failure(reason, 'The outcome could not be saved.') });
    } finally {
      setBusy(null);
    }
  }

  async function changeTraffic(event: FormEvent) {
    event.preventDefault();
    const gb = Number(amount);
    const removing = direction === 'remove';
    const problem = numberRuleError(removing ? 'Traffic to remove' : 'Traffic to add', gb, inputRules.trafficAdjustment)
      ?? (removing && gb > balance ? `The customer has ${formatTrafficGb(balance)} left; remove at most that.` : null)
      ?? textRuleError('Note', note, inputRules.adminNote);
    if (problem) return setNotice({ tone: 'bad', text: problem });
    // Taking traffic away cannot be undone by another click, so it is confirmed first.
    if (removing && !(await confirm({
      title: `Remove ${formatTrafficGb(gb)}?`,
      message: `${detail.email} loses this traffic at once.`,
      confirmLabel: 'Remove traffic',
      danger: true,
    }))) return;
    setBusy('traffic');
    setNotice(null);
    try {
      const result = await adminApi.customers.changeTraffic(detail.id, direction, { amountGB: gb, adminNotes: note, idempotencyKey: trafficKey(detail.id, crypto.randomUUID()) });
      setNote('');
      await reload();
      changed();
      setNotice({ tone: 'ok', text: `${removing ? 'Removed' : 'Added'} ${formatTrafficGb(gb)}. The customer now has ${formatTrafficGb(result.balance)}.` });
    } catch (reason) {
      setNotice({ tone: 'bad', text: failure(reason, 'The traffic could not be changed.') });
      await reload();
    } finally {
      setBusy(null);
    }
  }

  const stuck = !account && detail.provisioningAction;
  // A credit stopped by the account setup waits in review (an operator's credit) or as failed (a code, retried later).
  const stuckPayment = detail.transactions.find((tx) => (tx.status === 'review_required' || tx.status === 'failed') && tx.failureCategory === 'ACCOUNT_PROVISIONING');

  return (
    <>
      {notice ? <Banner tone={notice.tone} action={<Button size="sm" tone="quiet" onClick={() => setNotice(null)}>Dismiss</Button>}>{notice.text}</Banner> : null}
      <section className={styles.section} aria-label="Proxy access">
        <dl className={styles.facts}>
          <div><dt>Proxy access</dt><dd>{account ? <StatusPill tone="ok">Active</StatusPill> : <StatusPill tone="neutral">Not created</StatusPill>}</dd></div>
          <div><dt>Traffic left</dt><dd>{account ? formatTrafficGb(balance) : '—'}</dd></div>
          <div><dt>Balance checked</dt><dd>{account ? stamp(account.lastSyncAt, 'Not yet') : '—'}</dd></div>
          {account ? <div><dt>Provider login</dt><dd className={styles.code}>{account.username}</dd></div> : null}
          {account ? <div><dt>Provider ID</dt><dd className={styles.code}>{account.providerId ?? 'Pending'}</dd></div> : null}
        </dl>
        {!account && !stuck ? (
          <div className={styles.row}>
            <Button tone="primary" busy={busy === 'provision'} busyText="Creating access…" disabled={busy !== null} onClick={() => void provision()}>Create proxy access</Button>
          </div>
        ) : null}
      </section>

      {stuck ? (
        <form className={styles.section} onSubmit={settleProvisioning} aria-labelledby="settle-title">
          <h3 id="settle-title" className={styles.sectionTitle}>Account creation needs a check</h3>
          <p className={styles.muted}>
            The last attempt ended as {plainWords(stuck.status)}{stuck.errorMessage ? `: ${stuck.errorMessage}` : ''}. Check the provider, then record what you found.
          </p>
          {stuckPayment ? <Button size="sm" onClick={() => openPayment(stuckPayment)}>Open the waiting payment</Button> : null}
          <Field label="What you found" htmlFor="settle-outcome">
            <select id="settle-outcome" className={control} value={resolution} onChange={(event) => setResolution(event.target.value as typeof resolution)}>
              <option value="CONFIRM_NOT_CREATED">No account was created</option>
              <option value="LINK_CREATED">An account exists; link it</option>
            </select>
          </Field>
          {resolution === 'LINK_CREATED' ? (
            <div className={styles.form}>
              <Field label="Provider account ID" htmlFor="link-id"><input id="link-id" className={controlMono} value={linked.id} onChange={(event) => setLinked({ ...linked, id: event.target.value })} autoComplete="off" /></Field>
              <Field label="Provider login" htmlFor="link-login"><input id="link-login" className={controlMono} value={linked.login} onChange={(event) => setLinked({ ...linked, login: event.target.value })} autoComplete="off" /></Field>
              <Field label="Provider password" htmlFor="link-password"><input id="link-password" type="password" className={controlMono} value={linked.password} onChange={(event) => setLinked({ ...linked, password: event.target.value })} autoComplete="off" /></Field>
            </div>
          ) : null}
          <Field label={<>Investigation notes <Hint id="hint-provision-notes" text={inputRules.adminInvestigationNote.hint} /></>} htmlFor="settle-notes">
            <textarea id="settle-notes" className={control} aria-describedby="hint-provision-notes" minLength={inputRules.adminInvestigationNote.minLength} maxLength={inputRules.adminInvestigationNote.maxLength} value={findings} onChange={(event) => setFindings(event.target.value)} />
          </Field>
          <div className={styles.row}><Button type="submit" tone="primary" busy={busy === 'settle'} busyText="Saving…" disabled={busy !== null}>Save outcome</Button></div>
        </form>
      ) : null}

      {account ? (
        <form className={styles.section} onSubmit={changeTraffic} aria-labelledby="traffic-title">
          <h3 id="traffic-title" className={styles.sectionTitle}>Change traffic</h3>
          <Segmented<TrafficDirection>
            legend="Direction"
            hideLegend
            value={direction}
            options={[{ value: 'add', label: 'Add' }, { value: 'remove', label: 'Remove', disabled: balance < 1 }]}
            onChange={(next) => {
              setDirection(next);
              setAmount((current) => String(Math.min(Number(current) || 1, Math.max(trafficCeiling(next, balance), 1))));
            }}
          />
          <div className={styles.pair}>
            <Field label={<>Amount (GB) <Hint id="hint-traffic-amount" text={direction === 'remove' ? `Whole GB from 1 to ${ceiling}: never more than the customer has left.` : inputRules.trafficAdjustment.hint} /></>} htmlFor="traffic-amount">
              <input id="traffic-amount" className={control} type="number" inputMode="numeric" min={1} max={Math.max(ceiling, 1)} step={1} value={amount} onChange={(event) => setAmount(event.target.value)} aria-describedby="hint-traffic-amount" />
            </Field>
            <Field label={<>Note <Hint id="hint-traffic-note" text={inputRules.adminNote.hint} /></>} htmlFor="traffic-note">
              <input id="traffic-note" className={control} value={note} onChange={(event) => setNote(event.target.value)} minLength={inputRules.adminNote.minLength} maxLength={inputRules.adminNote.maxLength} aria-describedby="hint-traffic-note" />
            </Field>
          </div>
          <div className={styles.row}>
            <Button type="submit" tone={direction === 'remove' ? 'danger' : 'primary'} busy={busy === 'traffic'} busyText={direction === 'remove' ? 'Removing…' : 'Adding…'} disabled={busy !== null}>
              {direction === 'remove' ? 'Remove traffic' : 'Add traffic'}
            </Button>
          </div>
        </form>
      ) : null}

      <section className={styles.section} aria-labelledby="customer-payments">
        <h3 id="customer-payments" className={styles.sectionTitle}>Payments</h3>
        {detail.transactions.length === 0 ? <p className={styles.muted}>No payments yet.</p> : (
          <Table label="Customer payments" stack={false}>
            <thead><tr><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              {detail.transactions.map((tx) => (
                <tr key={tx.id} {...openableRow(() => openPayment(tx), `Review ${formatTrafficGb(tx.amountGB)} from ${stamp(tx.createdAt)}`)}>
                  <td className={tableStyles.primary}>{formatTrafficGb(tx.amountGB)}</td>
                  <td><TxPill tx={tx} /></td>
                  <td>{stamp(tx.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
    </>
  );
}

const SIGN_IN_PAGE_SIZES = [10, 20, 50];

function SecurityTab({ detail, setDetail, busy, setBusy, reload, failure }: TabProps & { setDetail(update: (current: CustomerDetail | null) => CustomerDetail | null): void }) {
  const [notice, setNotice] = useState<Notice>(null);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [keyDialog, setKeyDialog] = useState<{ requestId: string; result: ProxyKeyResetResult | null; error: string | null } | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [activity, setActivity] = useState<{ rows: SignInActivity[]; total: number; totalPages: number } | null>(null);
  const [activityPage, setActivityPage] = useState(1);
  const [activityLimit, setActivityLimit] = useState(10);
  const [activityError, setActivityError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    adminApi.customers.signIns({ page: activityPage, limit: activityLimit, userId: detail.id }, { signal: controller.signal })
      .then((data) => {
        setActivity({ rows: data.activity, total: data.pagination.total, totalPages: data.pagination.totalPages });
        setActivityError(null);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setActivityError(failure(reason, 'Sign-in history could not be loaded.'));
      });
    return () => controller.abort();
  }, [detail.id, activityPage, activityLimit, failure]);

  async function resetPassword(event: FormEvent) {
    event.preventDefault();
    const next = password.trim();
    if (!isValidPassword(next)) return setNotice({ tone: 'bad', text: `The new password needs ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters.` });
    if (next !== again.trim()) return setNotice({ tone: 'bad', text: 'The two passwords do not match.' });
    setBusy('password');
    setNotice(null);
    try {
      await adminApi.customers.resetPassword(detail.id, next);
      setPassword('');
      setAgain('');
      setNotice({ tone: 'ok', text: `Password changed for ${detail.email}. Their other sessions were signed out.` });
    } catch (reason) {
      setNotice({ tone: 'bad', text: failure(reason, 'The password could not be changed.') });
    } finally {
      setBusy(null);
    }
  }

  function remember(result: ProxyKeyResetResult) {
    setDetail((current) => current && {
      ...current,
      subUser: result.success && current.subUser ? { ...current.subUser, username: result.credentials.username } : current.subUser,
      proxyPasswordReset: {
        providerActionId: result.providerActionId,
        status: result.status,
        updatedAt: result.success ? result.resetAt : new Date().toISOString(),
        retryAfter: result.success ? null : result.retryAfter,
      },
    });
  }

  async function resetKey() {
    if (!keyDialog) return;
    setBusy('key');
    try {
      const result = await adminApi.customers.resetProxyKey(detail.id, keyDialog.requestId);
      remember(result);
      setKeyDialog({ ...keyDialog, result, error: null });
      if (result.success) notifySuccess('Proxy key reset. The customer needs new lines.', 'key-reset');
    } catch (reason) {
      // The reset may have been recorded before the failure; reload to show its real state.
      setKeyDialog({ ...keyDialog, error: failure(reason, 'The proxy key could not be reset.') });
      await reload();
    } finally {
      setBusy(null);
    }
  }

  async function checkKey() {
    const pending = detail.proxyPasswordReset;
    if (!pending) return;
    setShowKey(false);
    setKeyDialog({ requestId: crypto.randomUUID(), result: { success: false, status: 'UNCERTAIN', providerActionId: pending.providerActionId, retryAfter: pending.retryAfter ?? new Date().toISOString() }, error: null });
    setBusy('key');
    try {
      const result = await adminApi.customers.reconcileProxyKey(detail.id, pending.providerActionId);
      remember(result);
      setKeyDialog((current) => current && { ...current, result, error: null });
      if (result.success) notifySuccess('The reset went through. Give the customer the new key.', 'key-reset');
    } catch (reason) {
      setKeyDialog((current) => current && { ...current, error: failure(reason, 'The provider could not be checked.') });
      await reload();
    } finally {
      setBusy(null);
    }
  }

  const keyState = detail.proxyPasswordReset;
  const keyUnsettled = keyState?.status === 'PENDING' || keyState?.status === 'UNCERTAIN';
  const result = keyDialog?.result;

  return (
    <>
      {notice ? <Banner tone={notice.tone} action={<Button size="sm" tone="quiet" onClick={() => setNotice(null)}>Dismiss</Button>}>{notice.text}</Banner> : null}
      <form className={styles.section} onSubmit={resetPassword} aria-labelledby="password-title">
        <h3 id="password-title" className={styles.sectionTitle}>Website password</h3>
        <p className={styles.muted}>Sets a new password for signing in to this site and signs the customer out everywhere.</p>
        <div className={styles.pair}>
          <Field label={<>New password <Hint id="hint-reset-password" text={inputRules.password.hint} /></>} htmlFor="reset-password">
            <input id="reset-password" type="password" className={control} autoComplete="new-password" minLength={PASSWORD_MIN_LENGTH} maxLength={PASSWORD_MAX_LENGTH} aria-describedby="hint-reset-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </Field>
          <Field label="Repeat it" htmlFor="reset-password-again">
            <input id="reset-password-again" type="password" className={control} autoComplete="new-password" minLength={PASSWORD_MIN_LENGTH} maxLength={PASSWORD_MAX_LENGTH} value={again} onChange={(event) => setAgain(event.target.value)} />
          </Field>
        </div>
        <div className={styles.row}><Button type="submit" tone="danger" busy={busy === 'password'} busyText="Changing…" disabled={busy !== null}>Change password</Button></div>
      </form>

      {detail.subUser ? (
        <section className={styles.section} aria-labelledby="key-title">
          <h3 id="key-title" className={styles.sectionTitle}>Proxy key</h3>
          <p className={styles.muted}>A new key stops every proxy line the customer copied before. They have to copy new lines.</p>
          {keyUnsettled ? (
            <Banner tone="warn" title="The last reset has not been confirmed" action={<Button size="sm" disabled={busy !== null} onClick={() => void checkKey()}>Check the provider</Button>}>
              Started {stamp(keyState!.updatedAt)}. Check whether it went through before trying again.
            </Banner>
          ) : null}
          <div className={styles.row}>
            <Button tone="danger" icon={<KeyRound aria-hidden="true" size={16} />} disabled={busy !== null || keyUnsettled} onClick={() => { setShowKey(false); setKeyDialog({ requestId: crypto.randomUUID(), result: null, error: null }); }}>
              Reset proxy key
            </Button>
          </div>
        </section>
      ) : null}

      <section className={styles.section} aria-labelledby="signins-title">
        <h3 id="signins-title" className={styles.sectionTitle}>Sign-in history</h3>
        <p className={styles.muted}>Kept for 90 days.</p>
        {activityError ? <Banner tone="bad">{activityError}</Banner> : null}
        {!activity ? <Skeleton height={120} /> : activity.rows.length === 0 ? <p className={styles.muted}>No sign-ins recorded in the last 90 days.</p> : (
          <>
            <Table label="Sign-in history" stack={false}>
              <thead><tr><th>Result</th><th>IP</th><th>Device</th><th>When</th></tr></thead>
              <tbody>
                {activity.rows.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <StatusPill tone={entry.outcome === 'SUCCESS' ? 'ok' : 'bad'}>{plainWords(entry.outcome)}</StatusPill>
                      <span className={tableStyles.secondary}>{plainWords(entry.event)} · {entry.surface === 'ADMIN' ? 'console' : 'site'}</span>
                    </td>
                    <td><code className={tableStyles.mono}>{entry.ipAddress}</code></td>
                    <td><span title={entry.userAgent ?? undefined} className={styles.clip}>{entry.userAgent ?? 'Unknown browser'}</span><span className={tableStyles.secondary}>{entry.timezone ?? 'No time zone'}</span></td>
                    <td>{stamp(entry.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={activityPage} totalPages={activity.totalPages} total={activity.total} pageSize={activityLimit} noun="sign-ins" onPage={setActivityPage} pageSizes={SIGN_IN_PAGE_SIZES} onPageSize={(size) => { setActivityLimit(size); setActivityPage(1); }} />
          </>
        )}
      </section>

      <Dialog
        open={keyDialog !== null}
        onClose={() => {
          setKeyDialog(null);
          setShowKey(false);
        }}
        dismissible={busy !== 'key'}
        role={result ? 'dialog' : 'alertdialog'}
        title={result?.success ? 'New proxy key' : result ? 'The reset needs a check' : 'Reset the proxy key?'}
        footer={result?.success ? (
          <Button tone="primary" onClick={() => { setKeyDialog(null); setShowKey(false); }}>Done</Button>
        ) : result ? (
          <>
            <Button disabled={busy === 'key'} onClick={() => setKeyDialog(null)}>Close</Button>
            <Button tone="primary" busy={busy === 'key'} busyText="Checking…" onClick={() => void checkKey()}>Check the provider</Button>
          </>
        ) : (
          <>
            <Button disabled={busy === 'key'} onClick={() => setKeyDialog(null)}>Cancel</Button>
            <Button tone="danger" busy={busy === 'key'} busyText="Resetting…" onClick={() => void resetKey()}>Reset key</Button>
          </>
        )}
      >
        {keyDialog?.error ? <Banner tone="bad">{keyDialog.error}</Banner> : null}
        {result?.success ? (
          <>
            <p>Give the customer this key now. It is shown only while this window is open.</p>
            <dl className={styles.facts}>
              <div><dt>Proxy login</dt><dd className={styles.code}>{result.credentials.username}</dd></div>
              <div><dt>New key</dt><dd className={styles.code}>{showKey ? result.credentials.password : '•'.repeat(16)}</dd></div>
            </dl>
            <div className={styles.row}>
              <Button size="sm" icon={showKey ? <EyeOff aria-hidden="true" size={16} /> : <Eye aria-hidden="true" size={16} />} onClick={() => setShowKey((value) => !value)}>{showKey ? 'Hide key' : 'Show key'}</Button>
              <CopyButton text={result.credentials.password} label="Copy the new key">Copy key</CopyButton>
            </div>
          </>
        ) : result ? (
          <p>The provider did not confirm the reset. You can record a definite answer after {stamp(result.retryAfter)}. Check again to see whether the key changed.</p>
        ) : (
          <p>The customer’s current proxy key stops working immediately, along with every line they copied.</p>
        )}
      </Dialog>
    </>
  );
}
