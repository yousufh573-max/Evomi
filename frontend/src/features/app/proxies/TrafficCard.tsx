'use client';

import { useState } from 'react';
import { formatTrafficGb } from '@/lib/format';
import { BUY_TRAFFIC } from '@/lib/routes';
import { ButtonLink } from '@/ui/Button';
import { Skeleton } from '@/ui/Feedback';
import { Segmented } from '@/ui/Segmented';
import { useAccountData } from '../AccountData';
import styles from './proxies.module.css';

type Unit = 'GB' | 'MB';

/** Traffic left on the Proxies page, in GB or MB, with the way to buy more. */
export function TrafficCard() {
  const { summary } = useAccountData();
  const [unit, setUnit] = useState<Unit>('GB');
  const gb = Number(summary?.balanceGB) || 0;
  const shown = unit === 'GB' ? formatTrafficGb(gb) : `${Math.round(gb * 1000).toLocaleString()} MB`;
  return (
    <section className={styles.traffic} aria-labelledby="traffic-title">
      <div className={styles.trafficHead}>
        <div className={styles.trafficTitles}>
          <span className={styles.trafficEyebrow}>Usage</span>
          <h2 id="traffic-title" className={styles.trafficTitle}>Traffic left</h2>
        </div>
        <Segmented<Unit>
          legend="Balance unit"
          hideLegend
          size="sm"
          onDark
          value={unit}
          options={[{ value: 'GB', label: 'GB' }, { value: 'MB', label: 'MB' }]}
          onChange={setUnit}
        />
      </div>
      {summary ? <p className={styles.trafficAmount} aria-live="polite">{shown}</p> : <Skeleton height={48} width="50%" onDark />}
      <p className={styles.trafficNote}>
        {summary?.cached ? 'Last known balance; refreshing soon.' : 'available residential traffic'}
      </p>
      <div className={styles.trafficUnit}>
        <span>Balance unit</span>
        <strong>{unit}</strong>
      </div>
      <ButtonLink href={BUY_TRAFFIC} tone="mint" className={styles.trafficBuy}>Buy traffic</ButtonLink>
    </section>
  );
}
