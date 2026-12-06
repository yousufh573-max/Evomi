import { publicBrand, proxyProtocolsText } from '@/lib/brand';
import styles from './site.module.css';

export interface Question {
  q: string;
  a: string;
}

/** Questions about proxies themselves, for the home page. */
export const PROXY_QUESTIONS: Question[] = [
  {
    q: 'What is a residential proxy?',
    a: 'A residential proxy routes your requests through an IP address that an internet service provider has assigned to a real household. Target websites see ordinary residential traffic from the location you select rather than traffic from a data centre.',
  },
  {
    q: 'Should I use residential or datacenter proxies?',
    a: 'Datacenter proxies are fast and inexpensive but are easily identified and frequently blocked. Residential proxies carry the reputation of genuine home connections, so they are far less likely to be blocked or challenged. They are the better choice for social platforms, marketplaces, search engines and other sites with strict anti-bot measures.',
  },
  {
    q: 'What is the difference between rotating and sticky sessions?',
    a: 'Rotating sessions assign a new IP to every request, which suits large-scale data collection. Sticky sessions keep the same IP for a period you define, up to 24 hours, which suits account logins and any workflow that should appear as a single visitor.',
  },
  {
    q: 'Which software is supported?',
    a: `Any software that supports proxy configuration, including browsers, anti-detect browsers, automation tools, scrapers and custom scripts. Connections use ${proxyProtocolsText} with standard host, port and credential authentication, in the endpoint format your software expects.`,
  },
  {
    q: 'Can I change the target location after purchase?',
    a: 'Yes. Location and session settings can be changed at any time from your dashboard; your bandwidth balance is unaffected.',
  },
  {
    q: 'Are residential proxies legal to use?',
    a: 'Proxies are a widely used and legitimate technology. Responsibility lies with how they are used: spam, fraud, unauthorised access and any other unlawful activity are prohibited under our terms of service.',
  },
];

/** Questions about paying, for the home and pricing pages. */
export const PAYMENT_QUESTIONS: Question[] = [
  {
    q: 'How is usage billed?',
    a: 'Billing is based on bandwidth: the data your requests send and receive through the proxy, measured in gigabytes. Each request is counted at a minimum of 512 bytes. Your remaining balance is always visible in your dashboard.',
  },
  {
    q: 'Which payment methods are accepted?',
    a: 'Binance Pay (USDT) and recharge codes. At checkout you receive an exact amount to send; once that payment is detected, the bandwidth is credited to your account automatically.',
  },
  {
    q: 'What happens if my payment is not detected automatically?',
    a: 'You will have five minutes to submit your Binance transaction ID or a payment screenshot. Our team will verify it and credit your account.',
  },
  {
    q: 'Do you offer refunds?',
    a: 'Purchased and consumed bandwidth is non-refundable unless otherwise agreed in writing. We recommend starting with 1 GB to evaluate the service.',
  },
];

export function Faq({ questions }: { questions: Question[] }) {
  return (
    <div className={styles.faq}>
      {questions.map((item) => (
        <details key={item.q} className={styles.faqItem}>
          <summary>{item.q}</summary>
          <p>{item.a}</p>
        </details>
      ))}
      <p className={styles.faqMore}>
        Have another question? <a href={publicBrand.supportUrl} target="_blank" rel="noreferrer">{publicBrand.supportLabel}<span className="op-sr"> (opens in a new tab)</span></a>
      </p>
    </div>
  );
}
