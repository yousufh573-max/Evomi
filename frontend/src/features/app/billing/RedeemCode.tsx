'use client';

import { Check, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type CdkRedemptionResult } from '@/lib/api';
import { publicBrand } from '@/lib/brand';
import { formatTrafficGb } from '@/lib/format';
import { showFormError, showValidationError } from '@/lib/formErrors';
import { isAbort } from '@/lib/http';
import { Button } from '@/ui/Button';
import { Banner, type Tone } from '@/ui/Feedback';
import { controlMono, Field } from '@/ui/Field';
import { HumanCheck, type HumanCheckHandle } from '@/ui/HumanCheck';
import { useAccountData } from '../AccountData';
import styles from './billing.module.css';

const TOAST = 'cdk-redeem-error';
const FIRST_LOOK_MS = 1_000;
const LOOK_AGAIN_MS = 2_000;

type Outcome = { tone: Tone; title: string; text: string };
type Working = { transactionId: string; stage: 'queued' | 'processing'; message: string };

function outcomeOf(result: CdkRedemptionResult): Outcome | null {
  if ('creditedGB' in result) {
    return result.provisionedProxyAccount
      ? { tone: 'ok', title: 'Traffic added', text: `${formatTrafficGb(result.creditedGB)} has been added and your proxy login is ready. Your dashboard will update now.` }
      : { tone: 'ok', title: 'Traffic added', text: `${formatTrafficGb(result.creditedGB)} has been added to your proxy account. Your dashboard will update now.` };
  }
  if (result.status === 'review_required') return { tone: 'warn', title: 'Waiting for a review', text: `${result.message} Reference ${result.transactionId}.` };
  if (result.status === 'cancelled') return { tone: 'bad', title: 'Code not applied', text: `${result.message} Reference ${result.transactionId}.` };
  return null;
}

/** Turns a single-use recharge code into traffic; slow credits are followed until they finish. */
export function RedeemCode() {
  const { refresh } = useAccountData();
  const [code, setCode] = useState('');
  const [checkReady, setCheckReady] = useState(false);
  const [sending, setSending] = useState<'check' | 'send' | null>(null);
  const [working, setWorking] = useState<Working | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const check = useRef<HumanCheckHandle>(null);

  const finish = (next: Outcome) => {
    setWorking(null);
    setOutcome(next);
    // Even a redemption waiting for review may have set up the proxy account, so the account is read again.
    refresh();
  };

  const followed = working?.transactionId;
  useEffect(() => {
    if (!followed) return;
    const controller = new AbortController();
    let timer = 0;
    const look = () => {
      api.user.getCdkRedemption(followed, { signal: controller.signal })
        .then((result) => {
          const done = outcomeOf(result);
          if (done) return finish(done);
          if ('stage' in result) setWorking({ transactionId: result.transactionId, stage: result.stage as Working['stage'], message: result.message });
          timer = window.setTimeout(look, LOOK_AGAIN_MS);
        })
        .catch((reason) => {
          if (isAbort(reason)) return;
          setWorking((current) => (current ? { ...current, message: 'Still queued. We keep checking automatically.' } : current));
          timer = window.setTimeout(look, LOOK_AGAIN_MS);
        });
    };
    timer = window.setTimeout(look, FIRST_LOOK_MS);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
    // finish only refreshes the account; following restarts only for a new transaction.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followed]);

  async function redeem(event: FormEvent) {
    event.preventDefault();
    setOutcome(null);
    if (!code.trim()) {
      showValidationError('Type your recharge code.', TOAST);
      input.current?.focus();
      return;
    }
    setSending('check');
    try {
      const token = await check.current!.verify();
      setSending('send');
      const result = await api.user.redeemCdk(code, token);
      setCode('');
      const done = outcomeOf(result);
      if (done) finish(done);
      else if ('stage' in result) setWorking({ transactionId: result.transactionId, stage: result.stage as Working['stage'], message: result.message });
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : '';
      if (message.toLowerCase().includes('administrator review')) {
        setCode('');
        finish({ tone: 'warn', title: 'Waiting for a review', text: 'We have your code, but adding its traffic needs a check by our team. Do not enter it again.' });
      } else {
        showFormError(reason, TOAST, 'That code cannot be used.');
      }
    } finally {
      setSending(null);
      check.current?.reset();
    }
  }

  const label = sending === 'check' ? 'Checking you are human…' : working?.stage === 'queued' ? 'Queued' : working ? 'Adding traffic…' : 'Sending…';

  return (
    <form className={styles.redeem} onSubmit={redeem} noValidate>
      <Field label="Recharge code" htmlFor="redeem-code" note={`A single-use code issued for ${publicBrand.name}. Spaces and capital letters do not matter.`}>
        <input
          ref={input}
          id="redeem-code"
          className={controlMono}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="OP25-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
          autoComplete="off"
          spellCheck={false}
          disabled={sending !== null || working !== null}
        />
      </Field>
      {working ? (
        <p className={styles.working} role="status">
          <Loader2 className={styles.spin} aria-hidden="true" size={18} />
          <span>
            <strong>{working.stage === 'queued' ? 'Queued' : 'Adding traffic'}</strong> {working.message} You can leave this page; it finishes on its own.
          </span>
        </p>
      ) : null}
      {outcome?.tone === 'ok' ? <AddedDialog text={outcome.text} onClose={() => setOutcome(null)} /> : null}
      {outcome && outcome.tone !== 'ok' ? (
        <Banner tone={outcome.tone} title={outcome.title} action={<Button size="sm" tone="quiet" onClick={() => setOutcome(null)}>Dismiss</Button>}>
          {outcome.text}
        </Banner>
      ) : null}
      <HumanCheck ref={check} action="cdk_redeem" onReadyChange={setCheckReady} />
      <Button type="submit" tone="primary" block busy={sending !== null || working !== null} busyText={label} disabled={!checkReady}>Redeem code</Button>
    </form>
  );
}

/** A centred confirmation once a code's traffic is in the account. */
function AddedDialog({ text, onClose }: { text: string; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.added}
      aria-labelledby="added-title"
      aria-describedby="added-text"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <span className={styles.addedMark} aria-hidden="true"><Check size={30} strokeWidth={2.5} /></span>
      <h2 id="added-title" className={styles.addedTitle}>Traffic added</h2>
      <p id="added-text" className={styles.addedText}>{text}</p>
      <Button tone="primary" onClick={onClose}>Got it</Button>
    </dialog>
  );
}
