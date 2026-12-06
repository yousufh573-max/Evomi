import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, type LegalSection } from '@/features/site/legal/LegalPage';
import { publicBrand } from '@/lib/brand';

const brand = publicBrand.name;

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: `What ${brand} collects when you use the site and your account, why, who else sees it, and how long it is kept.`,
  alternates: { canonical: '/privacy-policy' },
};

const support = (
  <a href={publicBrand.supportUrl} target="_blank" rel="noreferrer">
    {publicBrand.supportLabel}<span className="op-sr"> (opens in a new tab)</span>
  </a>
);

const sections: LegalSection[] = [
  {
    id: 'what-we-collect',
    title: 'What we collect',
    body: (
      <>
        <p>We keep only what we need to run your account, your traffic balance and your proxy access.</p>
        <ul>
          <li><strong>Your account:</strong> your name, email address, password, and the sign-in tokens that keep you signed in.</li>
          <li><strong>Your purchases:</strong> how many GB you chose, the exact USDT amount, Binance transaction IDs, the state of each payment, and any notes from support about it. We never ask for your Binance password and do not collect it.</li>
          <li><strong>Your proxy access:</strong> the proxy username and password created for you, your traffic balance, and the settings you save.</li>
          <li><strong>Your connection choices:</strong> the country, state, city or internet provider you pick, the protocol, and your session settings.</li>
          <li><strong>Security and usage records:</strong> your IP address, browser and user-agent details, the timezone your browser reports, when requests were made, whether sign-ins succeeded, errors from our service, and records we keep to stop abuse.</li>
          <li>
            <strong>Site analytics:</strong> Microsoft Clarity records how pages are used: page changes, clicks, scrolling, layout,
            loading speed and browser errors. We tell it to mask the sign-in and sign-up forms, every page you see after signing in,
            proxy credentials, payments, recharge codes and the operator console, so that content is not recorded.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'how-we-use-it',
    title: 'How we use it',
    body: (
      <p>
        To sign you in, set up and top up your traffic, show your balance, give you your proxy credentials, check payments,
        prevent fraud, look into abuse, answer support requests, watch that the service is working, and make {brand} better.
      </p>
    ),
  },
  {
    id: 'who-else-sees-it',
    title: 'Who else sees it',
    body: (
      <>
        <p>We do not sell personal information.</p>
        <p>
          Some companies help us run {brand}: hosting and infrastructure, sign-in protection, analytics, payment checks, the network
          that carries your proxy traffic, and support tools. They receive information only when they need it to do that work.
        </p>
        <p>
          Microsoft Clarity measures page use, interactions, speed and browser errors across the site, with the masking described
          above. Cloudflare Turnstile looks at browser and network signals to tell real form submissions apart from automated abuse,
          and Cloudflare may also provide permitted web analytics.
        </p>
        <p>
          We may also share information when the law requires it, to enforce our <Link href="/terms-of-service">terms of service</Link>,
          to investigate abuse, or to protect our users and the service.
        </p>
      </>
    ),
  },
  {
    id: 'how-long-we-keep-it',
    title: 'How long we keep it, and how we protect it',
    short: 'How long we keep it',
    body: (
      <>
        <p>
          Each sign-up and sign-in leaves a security record: the IP address, user agent, the timezone your browser reported if
          any, which form was used, and whether it worked. These records are deleted after <strong>90 days</strong>.
        </p>
        <p>
          Everything else about your account, payments and proxy access is kept as long as we need it to run your account, keep
          its history, settle disputes, detect abuse, meet legal duties and keep the service secure.
        </p>
        <p>We protect this information with technical and organisational safeguards suited to a proxy service, but no online service can promise complete security.</p>
      </>
    ),
  },
  {
    id: 'your-choices',
    title: 'Your choices',
    body: (
      <>
        <p>Sign in to see your account details and payment history.</p>
        <p>
          To change your details, delete your account or ask for help, contact us through {support}. We may keep some records after
          that when we need them for security, fraud prevention, legal duties or payment history.
        </p>
      </>
    ),
  },
  {
    id: 'children',
    title: 'Children',
    body: (
      <p>
        {brand} is not meant for children under 13, and we do not knowingly collect information from them. If you think a child has
        given us information, tell us through {support} and we will look into it.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: (
      <p>
        This policy may change when the product, the companies we work with, the law or the way we work changes. The current
        version is always on this page, with the date it was last updated.
      </p>
    ),
  },
];

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      lede={<>What {brand} collects when you browse the site, open an account, buy traffic and use your proxy credentials, and what happens to it.</>}
      updated={{ label: 'October 5, 2026', iso: '2026-10-05' }}
      sections={sections}
    />
  );
}
