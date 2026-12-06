import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, type LegalSection } from '@/features/site/legal/LegalPage';
import { proxyProtocolsText, publicBrand } from '@/lib/brand';

const brand = publicBrand.name;

export const metadata: Metadata = {
  title: 'Terms of service',
  description: `The rules for using ${brand}: accounts, proxy credentials, acceptable use, payments and refunds.`,
  alternates: { canonical: '/terms-of-service' },
};

const sections: LegalSection[] = [
  {
    id: 'agreeing',
    title: 'Agreeing to these terms',
    body: (
      <p>
        When you visit {brand}, open an account, ask to top up, buy traffic or use your proxy credentials, you agree to these terms
        and to our <Link href="/privacy-policy">privacy policy</Link>. If you do not agree, do not use {brand}.
      </p>
    ),
  },
  {
    id: 'the-service',
    title: 'What the service is',
    body: (
      <p>
        {brand} sells residential proxy traffic and gives you the tools to use it: a traffic balance, your account pages, proxy
        credentials, connection settings and ready-made proxy lines. Whether a connection works at a given moment can depend on the
        proxy network being available, the state of your account, your remaining traffic, the location you picked, and any
        review we are carrying out.
      </p>
    ),
  },
  {
    id: 'accounts',
    title: 'Your account and credentials',
    short: 'Your account',
    body: (
      <>
        <p>
          Keep your account password, sign-in tokens, proxy username and proxy password safe. Do not resell, publish, share or
          expose your credentials unless {brand} has agreed to it.
        </p>
        <p>You are responsible for everything done through your account or with your proxy credentials.</p>
      </>
    ),
  },
  {
    id: 'acceptable-use',
    title: 'What you may not do',
    body: (
      <>
        <p>
          Use {brand} only for lawful purposes, and never in a way that harms people, networks, websites, our providers or the
          service itself. In particular, do not use it for:
        </p>
        <ul>
          <li>spam, phishing, credential attacks, malware, botnets, or getting into systems without permission;</li>
          <li>fraud, payment abuse, taking over other people’s accounts, scraping that breaks the law or other people’s rights, or getting around security controls;</li>
          <li>harassment, illegal content, abuse of intellectual property, or anything that disrupts a network;</li>
          <li>anything else that breaks the law, our providers’ rules, or website terms that can be enforced against you.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'payments',
    title: 'Traffic, payments and refunds',
    short: 'Payments and refunds',
    body: (
      <>
        <p>Your traffic balance is shown in your account.</p>
        <p>
          Traffic bought with Binance Pay is added once the exact payment has been confirmed. If a payment is unclear, or the same
          payment seems to be claimed twice, an operator checks it before any traffic is added.
        </p>
        <p>Prices, the way traffic is counted, and our own costs can change.</p>
        <p>
          <strong>Completed purchases and used traffic are not refunded</strong>, unless a separate written agreement with {brand}
          says otherwise.
        </p>
      </>
    ),
  },
  {
    id: 'availability',
    title: 'Availability',
    body: (
      <p>
        {brand} is provided as available, without a promise that it will always be up. The locations on offer (countries, regions,
        cities and internet providers), the protocols ({proxyProtocolsText}), sticky sessions and port behaviour can change because of
        provider availability, maintenance, abuse controls or network conditions.
      </p>
    ),
  },
  {
    id: 'suspension',
    title: 'Suspending or closing accounts',
    short: 'Suspension',
    body: (
      <p>
        We may limit, suspend or close an account if we believe it breaks these terms, puts others at risk, abuses our providers’
        networks, has payment problems, or exposes {brand} to legal or security trouble. To protect the service we may also remove
        or change proxy credentials.
      </p>
    ),
  },
  {
    id: 'liability',
    title: 'Disclaimers and liability',
    body: (
      <>
        <p>
          As far as the law allows, {brand} gives no implied warranties and is not liable for indirect, incidental, consequential,
          special or punitive damages, or for lost profits.
        </p>
        <p>If you are unhappy with the service, your only remedy is to stop using it, unless a separate written agreement gives you another.</p>
      </>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to these terms',
    body: (
      <p>
        These terms may change when the product, our providers, the law or the way we work changes. If you keep using {brand} after
        a change, you accept the new terms.
      </p>
    ),
  },
];

export default function TermsOfServicePage() {
  return (
    <LegalPage
      title="Terms of service"
      lede={<>The rules for using {brand}: your account and credentials, what you may use the traffic for, and how payments work.</>}
      updated={{ label: 'June 5, 2026', iso: '2026-06-05' }}
      sections={sections}
    />
  );
}
