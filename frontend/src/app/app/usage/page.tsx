import type { Metadata } from 'next';
import { UsagePage } from '@/features/app/usage/UsagePage';

export const metadata: Metadata = { title: 'Usage' };

export default function Page() {
  return <UsagePage />;
}
