import type { Metadata } from 'next';
import { connection } from 'next/server';
import { MaintenanceWatch } from '@/shell/MaintenanceWatch';
import { RouteProgress } from '@/shell/RouteProgress';
import HumanCheckScript from '@/ui/HumanCheckScript';

// Account pages sit outside the site frame. They are rendered per request so the human check gets this request's nonce.
export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return (
    <>
      <HumanCheckScript />
      <RouteProgress />
      <MaintenanceWatch />
      {children}
    </>
  );
}
