'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { showFormError, showValidationError } from '@/lib/formErrors';
import { cancel, isAbort } from '@/lib/http';
import { inputRules } from '@/lib/inputRules';
import { notifySuccess } from '@/lib/notify';
import { canCancel, isOver, keepsChecking, proofProblem } from '@/lib/payment';
import { formatTrafficRate, getTrafficPricing, MAX_TRAFFIC_GB, MIN_TRAFFIC_GB } from '@/lib/trafficPricing';
import type { BinancePayment, CouponQuote } from '@/lib/types';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Banner } from '@/ui/Feedback';
import { control, Field, Hint } from '@/ui/Field';
import { HumanCheck, type HumanCheckHandle } from '@/ui/HumanCheck';
import { useAccountData } from '../AccountData';
import { PaymentProgress, type ProofDraft } from './PaymentProgress';
import styles from './billing.module.css';

const TOAST = 'binance-topup-error';
const POLL_MS = 3_000;

const clampAmount = (value: number) => Math.min(MAX_TRAFFIC_GB, Math.max(MIN_TRAFFIC_GB, Math.round(value || MIN_TRAFFIC_GB)));

/** Order traffic and follow the Binance Pay payment through to delivery. */
export function Checkout({ initialAmount }: { initialAmount: number }) {
  const { refresh } = useAccountData();
  const [amount, setAmount] = useState(initialAmount);
  const [coupon, setCoupon] = useState('');
  const [quote, setQuote] = useState<CouponQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [checkReady, setCheckReady] = useState(false);
  const [starting, setStarting] = useState<'check' | 'create' | null>(null);
  const [payment, setPayment] = useState<BinancePayment | null>(null);
  const [showPayment, setShowPayment] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<'cancel' | 'proof' | null>(null);
  const [proof, setProof] = useState<ProofDraft>({ kind: 'transaction', id: '' });
  const [sendingProof, setSendingProof] = useState(false);
  const [now, setNow] = useState(0);
  const check = useRef<HumanCheckHandle>(null);
  const quoteRequest = useRef<AbortController | null>(null);
  const upload = useRef<AbortController | null>(null);

  const pricing = useMemo(() => getTrafficPricing(amount), [amount]);

  const delivered = useRef<string | null>(null);
  const show = useCallback((next: BinancePayment) => {
    setPayment(next);
    setNow(Date.now());
    // The balance in the rail catches up the moment the traffic lands.
    if (next.transactionStatus === 'completed' && delivered.current !== next.id) {
      delivered.current = next.id;
      refresh();
    }
  }, [refresh]);

  // A payment started earlier (another tab, a reload) opens again.
  useEffect(() => {
    const controller = new AbortController();
    api.user.getActiveBinanceTopup({ signal: controller.signal })
      .then(({ payment: active }) => {
        if (!active) return;
        show(active);
        setShowPayment(true);
      })
      .catch((reason) => {
        if (!isAbort(reason)) showFormError(reason, TOAST, 'Your open payment could not be loaded. Refresh the page.');
      });
    return () => controller.abort();
  }, [show]);

  useEffect(() => () => {
    cancel(quoteRequest.current);
    cancel(upload.current);
  }, []);

  const watching = payment && keepsChecking(payment) ? payment.id : null;
  useEffect(() => {
    if (!watching) return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      api.user.getBinanceTopup(watching, { signal: controller.signal })
        .then(show)
        .catch((reason) => {
          if (!isAbort(reason)) showFormError(reason, TOAST, 'The payment status could not be updated. Trying again.');
        });
    }, POLL_MS);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [watching, show]);

  const ticking = payment && ['AWAITING_PAYMENT', 'CHECKING', 'PROOF_REQUIRED'].includes(payment.status);
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [ticking]);

  function changeAmount(value: number) {
    cancel(quoteRequest.current);
    setQuoting(false);
    setAmount(clampAmount(value));
    setQuote(null);
  }

  function changeCoupon(value: string) {
    cancel(quoteRequest.current);
    setQuoting(false);
    setCoupon(value);
    setQuote(null);
  }

  async function applyCoupon() {
    const code = coupon.trim().toUpperCase();
    if (!code) return showValidationError('Type a coupon code first.', TOAST);
    cancel(quoteRequest.current);
    const controller = new AbortController();
    quoteRequest.current = controller;
    setQuoting(true);
    try {
      const result = await api.user.quoteBinanceTopup(amount, code, { signal: controller.signal });
      setCoupon(result.coupon.code);
      setQuote(result);
    } catch (reason) {
      if (!isAbort(reason)) showFormError(reason, TOAST, 'That coupon could not be applied.');
    } finally {
      if (quoteRequest.current === controller) {
        quoteRequest.current = null;
        setQuoting(false);
      }
    }
  }

  async function start(event: FormEvent) {
    event.preventDefault();
    if (!Number.isInteger(amount) || amount < MIN_TRAFFIC_GB || amount > MAX_TRAFFIC_GB) {
      return showValidationError(`Choose a whole number from ${MIN_TRAFFIC_GB} to ${MAX_TRAFFIC_GB} GB.`, TOAST);
    }
    const typed = coupon.trim().toUpperCase();
    if (typed && (!quote || quote.amountGB !== amount || quote.coupon.code !== typed)) {
      return showValidationError('Apply the coupon again, or clear it, before you continue.', TOAST);
    }
    setStarting('check');
    try {
      const token = await check.current!.verify();
      setStarting('create');
      const created = await api.user.createBinanceTopup(amount, token, quote?.coupon.code);
      setProof({ kind: 'transaction', id: '' });
      setAsking(null);
      show(created);
      setShowPayment(true);
    } catch (reason) {
      showFormError(reason, TOAST, 'The payment could not be started. Try again.');
    } finally {
      setStarting(null);
      check.current?.reset();
    }
  }

  async function markPaid() {
    if (!payment) return;
    setBusy(true);
    try {
      show(await api.user.markBinanceTopupPaid(payment.id));
    } catch (reason) {
      showFormError(reason, TOAST, 'The payment check could not start. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function cancelPayment() {
    if (!payment) return;
    setBusy(true);
    try {
      show(await api.user.cancelBinanceTopup(payment.id));
      setAsking(null);
    } catch (reason) {
      showFormError(reason, TOAST, 'The payment could not be cancelled. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function askToSendProof() {
    const problem = proofProblem(proof);
    if (problem) return showValidationError(problem, TOAST);
    setAsking('proof');
  }

  async function sendProof() {
    setAsking(null);
    if (!payment || payment.status !== 'PROOF_REQUIRED') return;
    const controller = new AbortController();
    upload.current = controller;
    setSendingProof(true);
    try {
      show(proof.kind === 'transaction'
        ? await api.user.submitBinanceTransactionProof(payment.id, proof.id.trim(), { signal: controller.signal })
        : await api.user.submitBinanceScreenshotProof(payment.id, proof.file!, { signal: controller.signal }));
      notifySuccess('Proof sent. We will update this order after checking it.', 'proof-sent');
    } catch (reason) {
      if (!isAbort(reason)) {
        showFormError(reason, TOAST, 'The proof could not be sent. Try again before the timer ends.');
      } else {
        // A stopped upload may still have arrived: ask the server what it has.
        await api.user.getBinanceTopup(payment.id).then(show).catch(() => showValidationError('Refresh the page to see whether your proof arrived.', TOAST));
      }
    } finally {
      upload.current = null;
      setSendingProof(false);
    }
  }

  if (payment && showPayment) {
    return (
      <>
        <PaymentProgress
          payment={payment}
          now={now}
          busy={busy}
          proof={proof}
          sendingProof={sendingProof}
          onProof={setProof}
          onPaid={() => void markPaid()}
          onCancel={() => setAsking('cancel')}
          onSendProof={askToSendProof}
          onStopUpload={() => cancel(upload.current)}
          onLeave={() => setShowPayment(false)}
          onNewOrder={() => {
            setPayment(null);
            setShowPayment(false);
          }}
        />
        <Dialog
          open={asking === 'cancel' && canCancel(payment)}
          onClose={() => setAsking(null)}
          dismissible={!busy}
          role="alertdialog"
          title="Cancel this payment?"
          footer={(
            <>
              <Button disabled={busy} onClick={() => setAsking(null)}>Keep the payment</Button>
              <Button tone="danger" busy={busy} busyText="Cancelling…" onClick={() => void cancelPayment()}>Cancel payment</Button>
            </>
          )}
        >
          <p>Only cancel if you have not sent the USDT. Automatic checking stops for this payment.</p>
        </Dialog>
        <Dialog
          open={asking === 'proof' && payment.status === 'PROOF_REQUIRED'}
          onClose={() => setAsking(null)}
          role="alertdialog"
          title="Send this proof?"
          footer={(
            <>
              <Button onClick={() => setAsking(null)}>Go back</Button>
              <Button tone="primary" onClick={() => void sendProof()}>Send for review</Button>
            </>
          )}
        >
          <p>Your {proof.kind === 'transaction' ? 'transaction ID' : 'screenshot'} cannot be replaced once it is sent.</p>
        </Dialog>
      </>
    );
  }

  const rate = quote ? `$${quote.effectiveRateUsd}` : formatTrafficRate(pricing.rate);
  const total = quote ? quote.payableAmountUsd : pricing.total.toFixed(2);

  return (
    <form className={styles.order} onSubmit={start} noValidate>
      {payment && !isOver(payment) ? (
        <Banner tone="info" title="You have a payment in progress" action={<Button size="sm" onClick={() => setShowPayment(true)}>Open it</Button>} />
      ) : null}

      <div className={styles.amountRow}>
        <label htmlFor="order-amount" className={styles.amountLabel}>Traffic amount</label>
        <div className={styles.amountInput}>
          <input id="order-amount" className={control} type="number" inputMode="numeric" min={MIN_TRAFFIC_GB} max={MAX_TRAFFIC_GB} step={1} value={amount} onChange={(event) => changeAmount(Number(event.target.value))} />
          <span aria-hidden="true">GB</span>
        </div>
      </div>
      <input className={styles.range} type="range" min={MIN_TRAFFIC_GB} max={MAX_TRAFFIC_GB} step={1} value={amount} onChange={(event) => changeAmount(Number(event.target.value))} aria-label="Traffic amount in GB" aria-valuetext={`${amount} GB`} />

      <Field label={<>Coupon code <Hint id="hint-coupon" text={inputRules.couponCode.hint} /></>} htmlFor="order-coupon">
        <div className={styles.couponRow}>
          <input id="order-coupon" className={control} placeholder="Enter coupon code (optional)" value={coupon} onChange={(event) => changeCoupon(event.target.value)} maxLength={inputRules.couponCode.maxLength} autoComplete="off" disabled={quoting} aria-describedby="hint-coupon" />
          {quote
            ? <Button onClick={() => changeCoupon('')}>Remove</Button>
            : <Button busy={quoting} busyText="Checking…" onClick={() => void applyCoupon()}>Apply</Button>}
        </div>
      </Field>

      <dl className={styles.bill} aria-live="polite">
        <div><dt>Price per GB</dt><dd>{rate}</dd></div>
        <div><dt>Traffic</dt><dd>{amount} GB</dd></div>
        {quote ? <div className={styles.discount}><dt>Coupon {quote.coupon.code}</dt><dd>−${quote.discountAmountUsd}</dd></div> : null}
        <div className={styles.billTotal}><dt>Traffic total</dt><dd>${total} <small>USDT</small></dd></div>
      </dl>
      <p className={styles.small}>The final amount adds up to $0.099 so your payment can be matched automatically.</p>

      <HumanCheck ref={check} action="topup_request" onReadyChange={setCheckReady} />
      <Button type="submit" tone="primary" block busy={starting !== null} busyText={starting === 'check' ? 'Checking you are human…' : 'Preparing the payment…'} disabled={!checkReady}>
        Continue to payment
      </Button>
    </form>
  );
}
