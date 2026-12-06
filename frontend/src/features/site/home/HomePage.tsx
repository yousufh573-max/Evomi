import { Clock, Download, Gauge, Globe, MapPin, RefreshCw, Shuffle, Wallet } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { proxyProtocolsText } from '@/lib/brand';
import { SIGN_UP } from '@/lib/routes';
import { formatTrafficRate, getTrafficRate, MAX_TRAFFIC_GB, MIN_TRAFFIC_GB } from '@/lib/trafficPricing';
import { ButtonLink } from '@/ui/Button';
import { ExampleLine } from '../ExampleLine';
import { Faq, PAYMENT_QUESTIONS, PROXY_QUESTIONS } from '../Faq';
import { networkFacts } from '../network';
import { OrderStrip } from '../OrderStrip';
import styles from '../site.module.css';

const rate = formatTrafficRate(getTrafficRate(MIN_TRAFFIC_GB));

const icon = { 'aria-hidden': true, size: 20 } as const;

const FEATURES: { icon: ReactNode; title: string; text: ReactNode }[] = [
  { icon: <Shuffle {...icon} />, title: 'Rotating sessions', text: 'A new IP on every request, spread across the whole network.' },
  { icon: <Clock {...icon} />, title: 'Sticky sessions', text: 'Keep one IP from 1 minute to 24 hours for logins and checkouts.' },
  { icon: <MapPin {...icon} />, title: 'Geo-targeting', text: 'Target a country, state, city or internet provider.' },
  { icon: <RefreshCw {...icon} />, title: 'New IPs on demand', text: 'Refresh every sticky session at once from your dashboard.' },
  { icon: <Globe {...icon} />, title: 'Protocols', text: proxyProtocolsText },
  { icon: <Download {...icon} />, title: 'Endpoint export', text: <>Up to 100 lines as <code>host:port:login:pass</code> or <code>login:pass@host:port</code>.</> },
  { icon: <Gauge {...icon} />, title: 'Usage reports', text: 'Hourly and daily bandwidth next to your remaining balance.' },
  { icon: <Wallet {...icon} />, title: 'Pay per GB', text: <>{rate} per GB at every order size. No subscription, no minimum.</> },
];

const USES: [string, string][] = [
  ['Social media management', 'Run multiple accounts, each from a consistent residential IP and location.'],
  ['E-commerce intelligence', 'Monitor prices, stock and listings exactly as local shoppers see them.'],
  ['Ad verification', 'Check placements, creatives and landing pages in every region.'],
  ['SEO monitoring', 'Track local search rankings by country and city.'],
  ['Market research', 'Collect public data from sites that block datacenter traffic.'],
  ['Travel and pricing data', 'Compare fares and rates that change with the visitor’s location.'],
];

const STEPS: [string, string][] = [
  ['Create an account', `Sign up and buy ${MIN_TRAFFIC_GB} to ${MAX_TRAFFIC_GB} GB with Binance Pay or a recharge code. Bandwidth is added as soon as the payment is confirmed.`],
  ['Configure your proxies', 'Pick a location, session type and protocol in your dashboard.'],
  ['Connect your tools', 'Paste the generated lines into your browser, app or script, and check them with the included test command.'],
];

export async function HomePage() {
  const network = await networkFacts();
  const largest = network?.top[0]?.count ?? 0;
  return (
    <main id="main">
      <section className={styles.lead} aria-labelledby="lead-title">
        <div className={`${styles.inner} ${styles.hero}`}>
          <div className={styles.heroCopy}>
            <h1 id="lead-title" className={styles.leadTitle}>Residential proxies for reliable, geo&#8209;targeted access.</h1>
            <p className={styles.leadText}>
              Route traffic through real household IPs. Choose rotating or sticky sessions, target any country, state or city, and pay only for the bandwidth you use.
            </p>
            <div className={styles.heroActions}>
              <ButtonLink href={SIGN_UP} tone="mint" className={styles.heroButton}>Create an account</ButtonLink>
              <ButtonLink href="/pricing" tone="onDark" className={styles.heroButton}>See pricing</ButtonLink>
            </div>
            <ul className={styles.facts} aria-label="At a glance">
              {network ? <li><strong>{network.countries.toLocaleString()}</strong> countries</li> : null}
              <li><strong>{proxyProtocolsText}</strong></li>
              <li>Sticky up to <strong>24 h</strong></li>
              <li><strong>{rate}</strong>/GB</li>
            </ul>
          </div>
          <div className={styles.heroPanel}>
            <ExampleLine />
          </div>
        </div>
      </section>

      <section className={styles.band} aria-labelledby="price-title">
        <div className={`${styles.inner} ${styles.stack}`}>
          <div className={styles.sectionHead}>
            <h2 id="price-title" className={styles.bandTitle}>Choose an amount, see the price</h2>
            <p className={styles.bandText}>One price for every order: {rate} per GB. Coupons are applied at checkout.</p>
          </div>
          <OrderStrip tone="light" />
        </div>
      </section>

      <section className={`${styles.band} ${styles.bandMuted}`} aria-labelledby="features-title">
        <div className={`${styles.inner} ${styles.stack}`}>
          <div className={styles.sectionHead}>
            <h2 id="features-title" className={styles.bandTitle}>Everything included</h2>
            <p className={styles.bandText}>Every purchase gets the full platform. No add-ons or tiers.</p>
          </div>
          <ul className={styles.featureGrid}>
            {FEATURES.map((feature) => (
              <li key={feature.title}>
                <span className={styles.featureIcon}>{feature.icon}</span>
                <h3 className={styles.featureTitle}>{feature.title}</h3>
                <p className={styles.featureText}>{feature.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {network && network.top.length >= 4 ? (
        <section className={styles.band} aria-labelledby="locations-title">
          <div className={`${styles.inner} ${styles.split}`}>
            <div className={styles.splitHead}>
              <h2 id="locations-title" className={styles.bandTitle}>Top locations</h2>
              <p className={styles.bandText}>Available IPs in our largest markets, out of {network.countries.toLocaleString()} countries.</p>
            </div>
            <ul className={styles.locations}>
              {network.top.map((country) => (
                <li key={country.code} style={{ '--share': `${Math.max(4, (country.count / largest) * 100)}%` } as CSSProperties}>
                  <span className={styles.locationName}>{country.name}</span>
                  <span className={styles.locationCount}>{country.count.toLocaleString()} IPs</span>
                  <span className={styles.locationBar} aria-hidden="true" />
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <section className={`${styles.band} ${network && network.top.length >= 4 ? styles.bandMuted : ''}`} aria-labelledby="uses-title">
        <div className={`${styles.inner} ${styles.stack}`}>
          <div className={styles.sectionHead}>
            <h2 id="uses-title" className={styles.bandTitle}>What people use it for</h2>
            <p className={styles.bandText}>Work that depends on traffic looking like a real visitor.</p>
          </div>
          <dl className={styles.uses}>
            {USES.map(([term, value]) => (
              <div key={term}><dt>{term}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        </div>
      </section>

      <section className={styles.band} aria-labelledby="steps-title">
        <div className={`${styles.inner} ${styles.stack}`}>
          <div className={styles.sectionHead}>
            <h2 id="steps-title" className={styles.bandTitle}>Up and running in three steps</h2>
          </div>
          <ol className={styles.steps}>
            {STEPS.map(([title, text]) => (
              <li key={title}>
                <span className={styles.stepTitle}>{title}</span>
                <span className={styles.stepText}>{text}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className={`${styles.band} ${styles.bandMuted}`} aria-labelledby="faq-title">
        <div className={`${styles.inner} ${styles.split}`}>
          <div className={styles.splitHead}>
            <h2 id="faq-title" className={styles.bandTitle}>Questions</h2>
          </div>
          <Faq questions={[...PROXY_QUESTIONS, ...PAYMENT_QUESTIONS]} />
        </div>
      </section>

      <section className={styles.close} aria-labelledby="close-title">
        <div className={`${styles.inner} ${styles.closeInner}`}>
          <div className={styles.closeCopy}>
            <h2 id="close-title" className={styles.closeTitle}>Start with 1 GB for {rate}.</h2>
            <p className={styles.closeText}>No subscription or minimum commitment. Pay with Binance Pay or a recharge code.</p>
          </div>
          <ButtonLink href={SIGN_UP} tone="mint" className={styles.heroButton}>Create an account</ButtonLink>
        </div>
      </section>
    </main>
  );
}
