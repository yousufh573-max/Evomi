'use client';

import { Check, Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { inputRules } from '@/lib/inputRules';
import { canCancel, canLeave, checksEndAt, clock, isOver, paymentMessage, paymentTitle, secondsUntil, stepOf, type PaymentStep } from '@/lib/payment';
import type { BinancePayment } from '@/lib/types';
import { Button, ButtonLink } from '@/ui/Button';
import { CopyButton } from '@/ui/CopyButton';
import { Banner } from '@/ui/Feedback';
import { control, Field, Hint } from '@/ui/Field';
import { Segmented } from '@/ui/Segmented';
import styles from './billing.module.css';

const STEPS: { id: PaymentStep; label: string }[] = [
  { id: 'send', label: 'Send USDT' },
  { id: 'check', label: 'We check it' },
  { id: 'done', label: 'Traffic added' },
];

export type ProofDraft = { kind: 'transaction'; id: string } | { kind: 'screenshot'; file: File | null };

/** The live view of one Binance Pay payment, from sending the money to the traffic arriving. */
export function PaymentProgress({
  payment, now, busy, proof, sendingProof, onProof, onPaid, onCancel, onSendProof, onStopUpload, onLeave, onNewOrder,
}: {
  payment: BinancePayment;
  now: number;
  busy: boolean;
  proof: ProofDraft;
  sendingProof: boolean;
  onProof(proof: ProofDraft): void;
  onPaid(): void;
  onCancel(): void;
  onSendProof(): void;
  onStopUpload(): void;
  onLeave(): void;
  onNewOrder(): void;
}) {
  const step = stepOf(payment);
  const stepIndex = STEPS.findIndex((item) => item.id === step);
  const [fileKey, setFileKey] = useState(0);
  const checksEnd = checksEndAt(payment);
  const checksLeft = checksEnd === null ? 0 : Math.max(0, Math.ceil((checksEnd - now) / 1000));

  const submitProof = (event: FormEvent) => {
    event.preventDefault();
    onSendProof();
  };

  return (
    <div className={styles.progress}>
      <ol className={styles.steps} aria-label="Payment steps">
        {STEPS.map((item, index) => {
          const state = isOver(payment) && payment.transactionStatus !== 'completed' ? 'idle' : index < stepIndex || step === 'done' ? 'done' : index === stepIndex ? 'now' : 'idle';
          return (
            <li key={item.id} className={styles.step} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
              <span className={styles.stepMark} aria-hidden="true">{state === 'done' ? <Check size={14} strokeWidth={2.5} /> : index + 1}</span>
              {item.label}
            </li>
          );
        })}
      </ol>

      <div className={styles.statusBlock} role="status">
        <h3 className={styles.statusTitle}>{paymentTitle(payment)}</h3>
        <p>{paymentMessage(payment)}</p>
      </div>

      {payment.status === 'REJECTED' && payment.reviewReason ? <Banner tone="bad" title="Reason">{payment.reviewReason}</Banner> : null}

      {payment.coupon ? (
        <dl className={styles.bill}>
          <div><dt>Before coupon</dt><dd>${payment.listAmountUsd}</dd></div>
          <div><dt>Coupon {payment.coupon.code}</dt><dd>−${payment.discountAmountUsd}</dd></div>
          <div className={styles.billTotal}><dt>After coupon</dt><dd>${payment.baseAmountUsd}</dd></div>
        </dl>
      ) : null}

      {payment.status === 'AWAITING_PAYMENT' && payment.transactionStatus !== 'completed' ? (
        <>
          <p className={styles.bengali} lang="bn">যে অ্যামাউন্ট দেখাচ্ছে সেটিই কপি করে পাঠাবেন। বেশি বা কম পাঠালে অটো ভেরিফাই হবে না।</p>
          <div className={styles.payTo}>
            <div className={styles.payValue}>
              <span>Send exactly</span>
              <strong className={styles.amount}>{payment.exactAmountUsdt} <small>USDT</small></strong>
              <CopyButton text={payment.exactAmountUsdt} label="Copy amount">Copy amount</CopyButton>
            </div>
            <div className={styles.payValue}>
              <span>To Binance Pay ID</span>
              <strong className={styles.payId}>{payment.payId}</strong>
              <CopyButton text={payment.payId} label="Copy Pay ID">Copy Pay ID</CopyButton>
            </div>
          </div>
          <p className={styles.timer}>Time left to pay <strong className="op-num">{clock(secondsUntil(payment.expiresAt, now))}</strong></p>
          <p className={styles.small}>The amount includes a few cents that identify your payment. Send it exactly, or it cannot be matched automatically.</p>
          <div className={styles.actions}>
            <Button tone="primary" busy={busy} busyText="Starting the check…" onClick={onPaid}>I have paid</Button>
            {canCancel(payment) ? <Button tone="quiet" disabled={busy} onClick={onCancel}>Cancel payment</Button> : null}
          </div>
        </>
      ) : null}

      {payment.status === 'CHECKING' ? (
        <>
          <p className={styles.checking}><Loader2 className={styles.spin} aria-hidden="true" size={18} /> You can close this page; the checks keep running on our side.</p>
          {checksEnd !== null ? <p className={styles.timer}>Automatic checks finish in <strong className="op-num">{checksLeft > 0 ? clock(checksLeft) : 'a moment'}</strong></p> : null}
          <p className={styles.small}>If the last check cannot find the payment, you get five minutes to send the transaction ID or a screenshot.</p>
        </>
      ) : null}

      {payment.status === 'PROOF_REQUIRED' ? (
        <form className={styles.proof} onSubmit={submitProof} noValidate>
          <p className={styles.timer}>Time left to send proof <strong className="op-num">{clock(secondsUntil(payment.proofDeadline, now))}</strong></p>
          <Segmented
            legend="Proof of payment"
            value={proof.kind}
            options={[
              { value: 'transaction', label: 'Transaction ID' },
              { value: 'screenshot', label: 'Screenshot', disabled: !payment.screenshotUploadAvailable || sendingProof },
            ]}
            onChange={(kind) => {
              setFileKey((key) => key + 1);
              onProof(kind === 'transaction' ? { kind, id: '' } : { kind, file: null });
            }}
          />
          {proof.kind === 'transaction' ? (
            <Field label={<>Binance transaction ID <Hint id="hint-proof-txid" text={inputRules.binanceTransactionId.hint} /></>} htmlFor="proof-txid">
              <input
                id="proof-txid"
                className={control}
                value={proof.id}
                onChange={(event) => onProof({ kind: 'transaction', id: event.target.value })}
                aria-describedby="hint-proof-txid"
                minLength={inputRules.binanceTransactionId.minLength}
                maxLength={inputRules.binanceTransactionId.maxLength}
                autoComplete="off"
                disabled={sendingProof}
              />
            </Field>
          ) : (
            <Field label="Payment screenshot" htmlFor="proof-file" note="JPEG, PNG or WebP up to 5 MB. Up to 3 uploads every 15 minutes.">
              <input key={fileKey} id="proof-file" type="file" className={control} accept="image/jpeg,image/png,image/webp" onChange={(event) => onProof({ kind: 'screenshot', file: event.target.files?.[0] ?? null })} disabled={sendingProof} />
            </Field>
          )}
          {!payment.screenshotUploadAvailable ? <Banner tone="info" live={false}>Screenshot upload is unavailable right now. Use the transaction ID.</Banner> : null}
          <p className={styles.small}>Check it carefully: once sent, proof cannot be replaced.</p>
          <div className={styles.actions}>
            {sendingProof && proof.kind === 'screenshot'
              ? <Button onClick={onStopUpload}>Stop upload</Button>
              : <Button type="submit" tone="primary" busy={sendingProof} busyText="Sending…">Send for review</Button>}
          </div>
        </form>
      ) : null}

      <div className={styles.leave}>
        {payment.transactionStatus === 'completed' ? (
          <>
            <ButtonLink href="/app" tone="primary">Go to my proxies</ButtonLink>
            <Button onClick={onNewOrder}>Buy more</Button>
          </>
        ) : isOver(payment) ? (
          <Button onClick={onNewOrder}>Start a new order</Button>
        ) : canLeave(payment) ? (
          <Button tone="quiet" onClick={onLeave}>Back to the order form</Button>
        ) : null}
      </div>
    </div>
  );
}
