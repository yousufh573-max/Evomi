import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { HomePage } from '@/features/site/home/HomePage';
import { publicBrand, proxyProtocolsText } from '@/lib/brand';

const title = `Rotating residential proxies | ${publicBrand.name}`;
const description = `Buy 1 to 100 GB of residential proxy traffic with Binance Pay. Country, state and city targeting, rotating or kept IPs, over ${proxyProtocolsText}.`;

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: '/' },
  openGraph: { type: 'website', url: '/', siteName: publicBrand.name, title, description },
  twitter: { card: 'summary', title, description },
};

export default async function Page() {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001';
  const structured = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': `${site}/#organization`, name: publicBrand.name, url: site, sameAs: [publicBrand.supportUrl] },
      { '@type': 'WebSite', '@id': `${site}/#website`, name: publicBrand.name, url: site, publisher: { '@id': `${site}/#organization` } },
      { '@type': 'Service', name: `${publicBrand.name} residential proxies`, serviceType: 'Residential proxy traffic', provider: { '@id': `${site}/#organization` }, description },
    ],
  };
  return (
    <>
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</gu, '\\u003c') }} />
      <HomePage />
    </>
  );
}
