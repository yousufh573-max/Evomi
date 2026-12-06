import type { Metadata } from 'next';
import { PricingPage } from '@/features/site/PricingPage';
import { publicBrand } from '@/lib/brand';

const description = 'Residential proxy traffic from 1 to 100 GB per order. $1.00 per GB at every size; pay with Binance Pay in USDT.';

export const metadata: Metadata = {
  title: 'Pricing',
  description,
  alternates: { canonical: '/pricing' },
  openGraph: { url: '/pricing', title: `Pricing | ${publicBrand.name}`, description },
};

export default function Page() {
  return <PricingPage />;
}
