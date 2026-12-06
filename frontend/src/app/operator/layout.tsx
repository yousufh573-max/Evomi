import type { Metadata } from 'next';
import { connection } from 'next/server';
import { OperatorApp } from '@/features/admin/OperatorApp';
import HumanCheckScript from '@/ui/HumanCheckScript';

export const metadata: Metadata = { title: 'Operator console', robots: { index: false, follow: false } };

// Reached only through the configured admin path (see src/proxy.ts); /operator itself answers 404. The console frame
// lives in this layout so moving between views keeps the rail, the session and the inspector in place.
export default async function OperatorLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return (
    <>
      <HumanCheckScript />
      <OperatorApp>{children}</OperatorApp>
    </>
  );
}
