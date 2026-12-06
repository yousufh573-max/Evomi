import type { Metadata } from 'next';
import { HistoryPage } from '@/features/app/history/HistoryPage';

export const metadata: Metadata = { title: 'Payments' };

export default function Page() {
  return <HistoryPage />;
}
