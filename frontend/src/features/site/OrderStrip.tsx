'use client';

import { Minus, Plus } from 'lucide-react';
import { useId, useState, type CSSProperties } from 'react';
import { BUY_TRAFFIC } from '@/lib/routes';
import { formatTrafficRate, getTrafficPricing, MAX_TRAFFIC_GB, MIN_TRAFFIC_GB } from '@/lib/trafficPricing';
import { Button, ButtonLink } from '@/ui/Button';
import styles from './site.module.css';

const clamp = (value: number) => Math.min(MAX_TRAFFIC_GB, Math.max(MIN_TRAFFIC_GB, Math.round(Number.isFinite(value) ? value : MIN_TRAFFIC_GB)));

/** Choose an amount, see the exact list price, go to checkout with it. Prices mirror the server's own table. */
export function OrderStrip({ tone = 'dark', initial = 10 }: { tone?: 'dark' | 'light'; initial?: number }) {
  const [amount, setAmount] = useState(initial);
  const inputId = useId();
  const { rate, total } = getTrafficPricing(amount);
  const dark = tone === 'dark';
  return (
    <div className={`${styles.strip} ${dark ? styles.stripDark : styles.stripLight}`}>
      <div className={styles.stripAmount}>
        <label htmlFor={inputId} className={styles.stripLabel}>Traffic</label>
        <div className={styles.stepper}>
          <Button tone={dark ? 'onDark' : 'secondary'} label="One gigabyte less" icon={<Minus aria-hidden="true" size={16} />} still disabled={amount <= MIN_TRAFFIC_GB} onClick={() => setAmount((value) => clamp(value - 1))} />
          <span className={styles.stepValue}>
            <input id={inputId} type="number" inputMode="numeric" min={MIN_TRAFFIC_GB} max={MAX_TRAFFIC_GB} step={1} value={amount} onChange={(event) => setAmount(clamp(Number(event.target.value)))} />
            <span aria-hidden="true">GB</span>
          </span>
          <Button tone={dark ? 'onDark' : 'secondary'} label="One gigabyte more" icon={<Plus aria-hidden="true" size={16} />} still disabled={amount >= MAX_TRAFFIC_GB} onClick={() => setAmount((value) => clamp(value + 1))} />
        </div>
        <input
          className={styles.stripRange}
          style={{ '--fill': `${((amount - MIN_TRAFFIC_GB) / (MAX_TRAFFIC_GB - MIN_TRAFFIC_GB)) * 100}%` } as CSSProperties}
          type="range"
          min={MIN_TRAFFIC_GB}
          max={MAX_TRAFFIC_GB}
          step={1}
          value={amount}
          aria-label="Traffic in GB"
          aria-valuetext={`${amount} GB`}
          onChange={(event) => setAmount(clamp(Number(event.target.value)))}
        />
      </div>
      <dl className={styles.stripPrice} aria-live="polite">
        <div><dt>Per GB</dt><dd>{formatTrafficRate(rate)}</dd></div>
        <div><dt>Total</dt><dd>${total.toFixed(2)} <small>USDT</small></dd></div>
      </dl>
      <ButtonLink href={`${BUY_TRAFFIC}?amountGB=${amount}`} tone={dark ? 'mint' : 'primary'} className={styles.stripBuy}>Buy {amount} GB</ButtonLink>
    </div>
  );
}
