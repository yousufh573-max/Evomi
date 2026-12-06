'use client';

import { FileImage, UserRound } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { adminApi, type Tx } from '@/lib/adminApi';
import {
  BINANCE_TX_ID, binanceActions, canCorrect, canRetryProvider, correctionTargets, firstTarget, methodLabel, plainWords, providerOutcomeFor,
  reference, stageLabel, usdFromCents, usdtFromMills, type CorrectionTarget,
} from '@/lib/adminRules';
import { countOf, formatTrafficGb } from '@/lib/format';
import { inputRules, textRuleError } from '@/lib/inputRules';
import { HttpError } from '@/lib/http';
import { Button } from '@/ui/Button';
import { useConfirm } from '@/ui/Confirm';
import { CopyButton } from '@/ui/CopyButton';
import { Dialog } from '@/ui/Dialog';
import { Banner, Skeleton } from '@/ui/Feedback';
import { control, controlMono, Field, Hint } from '@/ui/Field';
import { Inspector } from './Inspector';
import { useOperator } from './OperatorContext';
import { stamp, TxPill, who } from './parts';
import { usePolling } from './usePolling';
import styles from './operator.module.css';

const OUTCOME_TEXT = { UNCHANGED: 'No provider change to record', APPLIED: 'The provider added the traffic', NOT_APPLIED: 'The provider did not add the traffic' } as const;

/** One payment: what happened, and every decision an operator can take on it. */
export function PaymentInspector({ tx: opened, onBack, backLabel }: { tx: Tx; onBack?: () => void; backLabel?: string }) {
  const { failure, changed, closeInspector, inspect } = useOperator();
  const confirm = useConfirm();
  const [tx, setTx] = useState(opened);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad' | 'warn'; text: string } | null>(null);
  const [verifiedId, setVerifiedId] = useState(opened.binancePayment?.providerTransactionId ?? '');
  // Set when Binance's history does not show the ID as this order's full payment; confirming then needs a reason.
  const [unverified, setUnverified] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [reason, setReason] = useState('Payment not received');
  const [fulfilNotes, setFulfilNotes] = useState(opened.adminNotes ?? '');
  const [target, setTarget] = useState<CorrectionTarget>(() => firstTarget(opened));
  const [notes, setNotes] = useState(opened.adminNotes ?? '');
  const [receiptOpen, setReceiptOpen] = useState(false);

  // The payment keeps moving (checks, other operators); keep this view current.
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const { transactions } = await adminApi.transactions.list({ page: 1, limit: 1, transactionId: opened.id }, { signal });
    if (transactions[0]) setTx(transactions[0]);
  }, [opened.id]);
  usePolling(refresh, { immediate: false });

  async function act(key: string, work: () => Promise<string>, fallback: string) {
    setBusy(key);
    setNotice(null);
    try {
      const message = await work();
      setNotice({ tone: message.startsWith('Payment confirmed, but') ? 'warn' : 'ok', text: message });
      changed();
      await refresh().catch(() => undefined);
    } catch (reasonForFailure) {
      setNotice({ tone: 'bad', text: failure(reasonForFailure, fallback) });
    } finally {
      setBusy(null);
    }
  }

  const payment = tx.binancePayment;
  const actions = binanceActions(tx);
  const write = tx.providerActions?.[0];
  const job = write?.reconciliationJob;

  // Confirming needs a Binance transaction ID: typed here, sent by the customer, or found by a late match.
  const knownId = payment?.proofTransactionId || payment?.providerTransactionId || '';

  async function confirmPaid(withReason = false) {
    const id = verifiedId.trim();
    if (!id && !knownId) return setNotice({ tone: 'bad', text: 'Enter the Binance transaction ID you found for this payment.' });
    if (id && !BINANCE_TX_ID.test(id)) return setNotice({ tone: 'bad', text: `Binance transaction ID: ${inputRules.binanceTransactionId.hint}` });
    if (withReason) {
      const problem = textRuleError('Reason', overrideReason, inputRules.adminInvestigationNote);
      if (problem) return setNotice({ tone: 'bad', text: problem });
    }
    const message = withReason
      ? `Binance does not show this ID as the full payment. ${formatTrafficGb(tx.amountGB)} is still added to ${who(tx.user)}, and your reason is saved to the audit log.`
      : `Binance's record is checked first. ${formatTrafficGb(tx.amountGB)} is then added to ${who(tx.user)}.`;
    if (!(await confirm({ title: withReason ? 'Confirm without Binance’s record?' : 'Confirm this payment?', message, confirmLabel: 'Confirm payment', danger: withReason }))) return;
    setBusy('confirm');
    setNotice(null);
    try {
      const result = await adminApi.binance.confirm(payment!.id, id || undefined, withReason ? overrideReason.trim() : undefined);
      setUnverified(null);
      setNotice(result.fulfilment && result.fulfilment !== 'COMPLETED'
        ? { tone: 'warn', text: `Payment confirmed, but the traffic was not added (${plainWords(result.fulfilment)}). Review the payment.` }
        : { tone: 'ok', text: 'Payment confirmed and traffic added.' });
      changed();
      await refresh().catch(() => undefined);
    } catch (reasonForFailure) {
      // Binance does not show it: say what it shows, and offer a reasoned confirmation instead of a silent one.
      if (reasonForFailure instanceof HttpError && reasonForFailure.code === 'BINANCE_UNVERIFIED') setUnverified(reasonForFailure.message);
      else setNotice({ tone: 'bad', text: failure(reasonForFailure, 'The payment could not be confirmed.') });
    } finally {
      setBusy(null);
    }
  }

  async function reject() {
    const problem = textRuleError('Reason', reason, inputRules.binanceRejectionReason);
    if (problem) return setNotice({ tone: 'bad', text: problem });
    if (!(await confirm({ title: 'Reject this payment?', message: `${who(tx.user)} sees this reason: “${reason.trim()}”.`, confirmLabel: 'Reject payment', danger: true }))) return;
    await act('reject', async () => {
      await adminApi.binance.reject(payment!.id, reason.trim());
      return 'Payment rejected.';
    }, 'The payment could not be rejected.');
  }

  async function fulfil() {
    const problem = textRuleError('Investigation notes', fulfilNotes, inputRules.adminInvestigationNote);
    if (problem) return setNotice({ tone: 'bad', text: problem });
    await act('fulfil', async () => {
      await adminApi.binance.fulfil(payment!.id, fulfilNotes.trim());
      return 'The credit was tried again.';
    }, 'The credit could not be retried.');
  }

  async function correct(event: FormEvent) {
    event.preventDefault();
    const problem = textRuleError('Investigation notes', notes, inputRules.adminInvestigationNote);
    if (problem) return setNotice({ tone: 'bad', text: problem });
    if (!(await confirm({
      title: `Set this payment to ${stageLabel(target).toLowerCase()}?`,
      message: 'This records what you found. It does not contact the provider or retry anything.',
      confirmLabel: 'Save status',
    }))) return;
    await act('correct', async () => {
      await adminApi.transactions.correct(tx.id, { status: target, providerOutcome: providerOutcomeFor(tx, target), adminNotes: notes.trim() });
      return 'Investigated status saved.';
    }, 'The status could not be saved.');
  }

  async function retry() {
    const problem = textRuleError('Investigation notes', notes, inputRules.adminInvestigationNote);
    if (problem) return setNotice({ tone: 'bad', text: problem });
    if (!(await confirm({ title: 'Try adding the traffic again?', message: 'The earlier attempt never reached the provider, so this cannot add it twice.', confirmLabel: 'Retry' }))) return;
    await act('retry', async () => {
      await adminApi.transactions.retryProvider(tx.id, notes.trim());
      return 'Retry finished.';
    }, 'The retry failed.');
  }

  const targets = correctionTargets(tx);

  return (
    <Inspector title={`${formatTrafficGb(tx.amountGB)} · ${methodLabel(tx.paymentMethod)}`} onClose={closeInspector} onBack={onBack} backLabel={backLabel} busy={busy !== null}>
      {notice ? <Banner tone={notice.tone} action={<Button size="sm" tone="quiet" onClick={() => setNotice(null)}>Dismiss</Button>}>{notice.text}</Banner> : null}

      <section className={styles.section} aria-label="Payment">
        <div className={styles.row}>
          <TxPill tx={tx} />
          <Button size="sm" tone="quiet" icon={<UserRound aria-hidden="true" size={16} />} onClick={() => inspect({ kind: 'customer', userId: tx.userId }, true)}>{who(tx.user)}</Button>
        </div>
        <dl className={styles.facts}>
          <div><dt>Where it is</dt><dd>{stageLabel(tx.status)}</dd></div>
          <div><dt>Requested</dt><dd>{stamp(tx.createdAt)}</dd></div>
          <div><dt>Provider</dt><dd>{write ? plainWords(write.status) : 'Nothing sent'}</dd></div>
          {tx.failureCategory ? <div><dt>Stopped at</dt><dd>{plainWords(tx.failureCategory)}</dd></div> : null}
        </dl>
        <dl className={styles.facts}>
          <div><dt>Payment ID</dt><dd className={styles.code}>{tx.id} <CopyButton text={tx.id} label="Copy payment ID" tone="quiet" /></dd></div>
          {reference(tx) !== tx.id ? <div><dt>Reference</dt><dd className={styles.code}>{reference(tx)}</dd></div> : null}
        </dl>
        {write?.errorMessage ? <p className={styles.muted}>Provider error: {write.errorMessage}</p> : null}
        {job ? (
          <p className={styles.muted}>
            Automatic check: {plainWords(job.status).toLowerCase()}
            {job.status === 'PENDING' && job.nextRunAt ? `, next at ${stamp(job.nextRunAt)}.` : `, ${countOf(job.attemptCount, 'check')} so far.`}
          </p>
        ) : null}
      </section>

      {payment ? (
        <section className={styles.section} aria-labelledby="binance-title">
          <h3 id="binance-title" className={styles.sectionTitle}>Binance Pay</h3>
          <dl className={styles.facts}>
            <div><dt>Payment state</dt><dd>{plainWords(payment.status)}</dd></div>
            <div><dt>Exact amount</dt><dd className={styles.code}>{usdtFromMills(payment.expectedAmountMills)} USDT</dd></div>
            {payment.couponCodeSnapshot ? (
              <div><dt>Coupon {payment.couponCodeSnapshot}</dt><dd>{usdFromCents(payment.listAmountCents)} − {usdFromCents(payment.discountAmountCents)} = {usdFromCents(payment.baseAmountCents)}</dd></div>
            ) : null}
            {payment.providerTransactionId ? <div><dt>Binance transaction</dt><dd className={styles.code}>{payment.providerTransactionId}</dd></div> : null}
            {payment.proofType === 'TRANSACTION_ID' ? <div><dt>Customer’s transaction ID</dt><dd className={styles.code}>{payment.proofTransactionId}</dd></div> : null}
          </dl>
          {payment.proofType === 'SCREENSHOT' ? (
            <div className={styles.row}><Button size="sm" icon={<FileImage aria-hidden="true" size={16} />} onClick={() => setReceiptOpen(true)}>View the customer’s screenshot</Button></div>
          ) : null}
          {payment.reviewReason ? <p className={styles.muted}>Review note: {payment.reviewReason}</p> : null}
          {actions.claimed ? <Banner tone="info" live={false}>Another process is working on this payment. Decisions open again when it finishes or comes back for review.</Banner> : null}

          {actions.decide ? (
            <div className={styles.form}>
              {actions.recheck ? (
                <div className={styles.row}>
                  <span className={styles.muted}>Look at the Binance history once more before deciding by hand.</span>
                  <Button size="sm" busy={busy === 'recheck'} busyText="Checking…" disabled={busy !== null} onClick={() => void act('recheck', async () => {
                    await adminApi.binance.recheck(payment.id);
                    return 'Binance checked again.';
                  }, 'Binance could not be checked.')}>Check Binance again</Button>
                </div>
              ) : null}
              <Field
                label={<>Verified Binance transaction ID <Hint id="hint-binance-txid" text={`Optional when the customer gave one. ${inputRules.binanceTransactionId.hint}`} /></>}
                htmlFor="verified-id"
                note={knownId ? 'Leave empty to use the ID the customer sent or the one that was matched.' : 'Required: no ID has been sent or matched for this payment yet.'}
              >
                <input id="verified-id" className={controlMono} value={verifiedId} onChange={(event) => setVerifiedId(event.target.value)} maxLength={inputRules.binanceTransactionId.maxLength} aria-describedby="hint-binance-txid" aria-required={!knownId} placeholder={knownId} autoComplete="off" />
              </Field>
              <div className={styles.row}>
                <Button tone="primary" busy={busy === 'confirm' && !unverified} busyText="Checking Binance…" disabled={busy !== null} onClick={() => void confirmPaid()}>Confirm payment</Button>
              </div>
              {unverified ? (
                <>
                  <Banner tone="warn" title="Binance does not show this payment">{unverified}</Banner>
                  <Field label={<>Why confirm it anyway <Hint id="hint-binance-override" text={inputRules.adminInvestigationNote.hint} /></>} htmlFor="override-reason">
                    <textarea id="override-reason" className={control} value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} minLength={inputRules.adminInvestigationNote.minLength} maxLength={inputRules.adminInvestigationNote.maxLength} aria-describedby="hint-binance-override" />
                  </Field>
                  <div className={styles.row}>
                    <Button tone="danger" busy={busy === 'confirm'} busyText="Confirming…" disabled={busy !== null || overrideReason.trim().length < inputRules.adminInvestigationNote.minLength} onClick={() => void confirmPaid(true)}>Confirm without Binance’s record</Button>
                  </div>
                </>
              ) : null}
              {actions.reject ? (
                <>
                  <Field label={<>Reason for rejecting <Hint id="hint-binance-reason" text={inputRules.binanceRejectionReason.hint} /></>} htmlFor="reject-reason">
                    <textarea id="reject-reason" className={control} value={reason} onChange={(event) => setReason(event.target.value)} minLength={inputRules.binanceRejectionReason.minLength} maxLength={inputRules.binanceRejectionReason.maxLength} aria-describedby="hint-binance-reason" />
                  </Field>
                  <div className={styles.row}>
                    <Button tone="danger" busy={busy === 'reject'} busyText="Rejecting…" disabled={busy !== null || reason.trim().length < inputRules.binanceRejectionReason.minLength} onClick={() => void reject()}>Reject payment</Button>
                  </div>
                </>
              ) : null}
            </div>
          ) : null}

          {actions.fulfil ? (
            <div className={styles.form}>
              <p className={styles.muted}>The money arrived but no traffic was sent, so the credit can be tried again. If a provider write exists, settle it with the status below instead.</p>
              <Field label={<>Investigation notes <Hint id="hint-binance-fulfil-notes" text={inputRules.adminInvestigationNote.hint} /></>} htmlFor="fulfil-notes">
                <textarea id="fulfil-notes" className={control} value={fulfilNotes} onChange={(event) => setFulfilNotes(event.target.value)} minLength={inputRules.adminInvestigationNote.minLength} maxLength={inputRules.adminInvestigationNote.maxLength} aria-describedby="hint-binance-fulfil-notes" />
              </Field>
              <div className={styles.row}>
                <Button tone="primary" busy={busy === 'fulfil'} busyText="Retrying…" disabled={busy !== null || fulfilNotes.trim().length < inputRules.adminInvestigationNote.minLength} onClick={() => void fulfil()}>Retry the credit</Button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {canCorrect(tx) ? (
        <form className={styles.section} onSubmit={correct} aria-labelledby="correct-title">
          <h3 id="correct-title" className={styles.sectionTitle}>Record what you found</h3>
          <p className={styles.muted}>Changes this payment’s status after you checked the provider. Nothing is sent or retried.</p>
          <div className={styles.pair}>
            <Field label="New status" htmlFor="correct-status">
              <select id="correct-status" className={control} value={target} onChange={(event) => setTarget(event.target.value as CorrectionTarget)}>
                {targets.map((status) => <option key={status} value={status}>{stageLabel(status)}</option>)}
              </select>
            </Field>
            <dl className={styles.facts}>
              <div><dt>Provider outcome recorded</dt><dd>{OUTCOME_TEXT[providerOutcomeFor(tx, target)]}</dd></div>
            </dl>
          </div>
          <Field label={<>Investigation notes <Hint id="hint-resolution-notes" text={inputRules.adminInvestigationNote.hint} /></>} htmlFor="correct-notes">
            <textarea id="correct-notes" className={control} value={notes} onChange={(event) => setNotes(event.target.value)} minLength={inputRules.adminInvestigationNote.minLength} maxLength={inputRules.adminInvestigationNote.maxLength} aria-describedby="hint-resolution-notes" />
          </Field>
          <div className={styles.row}>
            <Button type="submit" tone="primary" busy={busy === 'correct'} busyText="Saving…" disabled={busy !== null}>Save status</Button>
            {canRetryProvider(tx) ? <Button busy={busy === 'retry'} busyText="Retrying…" disabled={busy !== null} onClick={() => void retry()}>Retry with the provider</Button> : null}
          </div>
        </form>
      ) : payment || tx.paymentMethod === 'CDK' ? (
        <p className={styles.muted}>
          {tx.paymentMethod === 'CDK'
            ? 'Recharge-code payments can be corrected only while the code is waiting for review.'
            : 'Binance payments are decided above until the money is confirmed; after that the status can be corrected here.'}
        </p>
      ) : null}

      {payment && receiptOpen ? <Receipt paymentId={payment.id} onClose={() => setReceiptOpen(false)} /> : null}
    </Inspector>
  );
}

/** The customer's payment screenshot, fetched only when asked for and released on close. */
function Receipt({ paymentId, onClose }: { paymentId: string; onClose(): void }) {
  const { failure } = useOperator();
  const [image, setImage] = useState<{ url: string } | { error: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    adminApi.binance.proof(paymentId, { signal: controller.signal })
      .then((blob) => {
        url = URL.createObjectURL(blob);
        setImage({ url });
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setImage({ error: failure(reason, 'The screenshot could not be loaded.') });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [paymentId, attempt, failure]);

  return (
    <Dialog open onClose={onClose} wide title="Customer’s screenshot" footer={<Button onClick={onClose}>Close</Button>}>
      {!image ? <Skeleton height={320} /> : 'error' in image ? (
        <Banner tone="bad" action={<Button size="sm" onClick={() => { setImage(null); setAttempt((count) => count + 1); }}>Try again</Button>}>{image.error}</Banner>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- a private blob URL, not an optimisable asset
        <img src={image.url} alt="Payment screenshot sent by the customer" className={styles.receipt} />
      )}
    </Dialog>
  );
}
