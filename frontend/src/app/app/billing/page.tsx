import type { Metadata } from 'next';
import { BillingPage } from '@/features/app/billing/BillingPage';
import { amountFromQuery } from '@/lib/payment';

export const metadata: Metadata = { title: 'Buy traffic' };

export default async function Page({ searchParams }: { searchParams: Promise<{ amountGB?: string | string[] }> }) {
  const { amountGB } = await searchParams;
  const amount = amountFromQuery(Array.isArray(amountGB) ? amountGB[0] : amountGB);
  return <BillingPage key={amount} initialAmount={amount} />;
}
