'use client';

import { Fragment, useState } from 'react';
import { proxyExample } from '@/lib/brand';
import { Segmented } from '@/ui/Segmented';
import styles from './site.module.css';

// Each option is its own labelled part; the parts are joined with underscores when shown.
const PLACES = [
  { value: 'us', label: 'United States', options: [['Country', 'country-US']] },
  { value: 'de', label: 'Germany', options: [['Country', 'country-DE']] },
  { value: 'ny', label: 'New York', options: [['Country', 'country-US'], ['City', 'city-new.york']] },
  { value: 'ca', label: 'California', options: [['State', 'region-california']] },
] as const;

type Place = (typeof PLACES)[number]['value'];

/**
 * An example proxy line, part by part. Picking a place or session changes the matching part, the way the real
 * Proxies page does. Every value here is illustrative and labelled so.
 */
export function ExampleLine() {
  const [place, setPlace] = useState<Place>('us');
  const [sticky, setSticky] = useState(false);
  const chosen = PLACES.find((item) => item.value === place)!;
  const parts = [
    { label: 'Host', value: proxyExample.host, joiner: '' },
    { label: 'Port', value: proxyExample.port, joiner: ':' },
    { label: 'Login', value: proxyExample.username, joiner: ':' },
    { label: 'Password', value: 'k7Qp2xW9', joiner: ':' },
    ...chosen.options.map(([label, value]) => ({ label, value, joiner: '_', key: `${chosen.value}:${label}` })),
    ...(sticky ? [
      { label: 'Session', value: 'session-4f9c2a1b', joiner: '_', key: 'session' },
      { label: 'Minutes', value: 'lifetime-30', joiner: '_', key: 'minutes' },
    ] : []),
  ];
  return (
    <figure className={styles.example}>
      <figcaption className={styles.exampleCaption}>Example endpoint, as generated in your dashboard</figcaption>
      <ol className={styles.exampleLine} aria-label="Example proxy line, part by part">
        {parts.map((part) => {
          const key = `${part.label}:${'key' in part ? part.key : part.value}`;
          return (
            <Fragment key={key}>
              {part.joiner ? <li className={styles.exampleJoin} aria-hidden="true">{part.joiner}</li> : null}
              <li className={styles.examplePart}>
                <span className={styles.exampleValue}>{part.value}</span>
                <span className={styles.exampleLabel}>{part.label}</span>
              </li>
            </Fragment>
          );
        })}
      </ol>
      <div className={styles.exampleControls}>
        <Segmented<Place> legend="Location" size="sm" onDark value={place} options={PLACES.map(({ value, label }) => ({ value, label }))} onChange={setPlace} />
        <Segmented<'rotating' | 'sticky'>
          legend="Session"
          size="sm"
          onDark
          value={sticky ? 'sticky' : 'rotating'}
          options={[{ value: 'rotating', label: 'Rotating' }, { value: 'sticky', label: 'Sticky, 30 min' }]}
          onChange={(value) => setSticky(value === 'sticky')}
        />
      </div>
    </figure>
  );
}
