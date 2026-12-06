'use client';

import { Network } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, type ReactNode } from 'react';
import { buildAuthPath } from '@/lib/authRedirect';
import { formatTrafficGb } from '@/lib/format';
import { BUY_TRAFFIC, SIGN_IN } from '@/lib/routes';
import { useSession } from '@/lib/session';
import { ConsoleShell, type RailItem } from '@/shell/ConsoleShell';
import { MaintenanceWatch } from '@/shell/MaintenanceWatch';
import { RouteProgress } from '@/shell/RouteProgress';
import { Skeleton } from '@/ui/Feedback';
import { AccountDataProvider, useAccountData } from './AccountData';
import { ProfileCard } from './ProfileCard';
import styles from './CustomerArea.module.css';

const ITEMS: RailItem[] = [
  { href: '/app', label: 'Proxies', icon: Network },
];
const LOW_GB = 1;

/** The balance in the phone top bar; it leads to buying more. */
function BalanceChip() {
  const { summary } = useAccountData();
  if (!summary) return <Skeleton height={28} width={72} onDark />;
  const gb = Number(summary.balanceGB) || 0;
  const left = formatTrafficGb(gb);
  return (
    <Link href={BUY_TRAFFIC} className={`${styles.chip} ${gb < LOW_GB ? styles.low : ''}`} aria-label={`${left} left. Buy traffic`}>
      {left}
    </Link>
  );
}

function Waiting() {
  return (
    <div className={styles.waiting} role="status" aria-busy="true" aria-label="Loading your account">
      <Skeleton height={30} width={220} />
      <Skeleton height={120} />
      <Skeleton height={360} />
    </div>
  );
}

/** Sends a signed-out visitor to sign in, then back here. Reads the query, so it sits in its own Suspense. */
function SignInRedirect() {
  const { status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const here = `${pathname}${search.size ? `?${search}` : ''}`;

  useEffect(() => {
    if (status === 'signed-out') router.replace(buildAuthPath(SIGN_IN, here));
  }, [status, router, here]);
  return null;
}

/**
 * Everything under /app: signed-in customers only, inside the console frame. The frame does not depend on who is
 * signed in, so the server renders it and it stays put; only the balance, the account row and the page wait.
 */
export function CustomerArea({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const pathname = usePathname();
  const signedIn = status === 'signed-in';
  return (
    <>
      <RouteProgress />
      <MaintenanceWatch />
      <Suspense fallback={null}>
        <SignInRedirect />
      </Suspense>
      <AccountDataProvider enabled={signedIn}>
        <ConsoleShell
          area="Residential"
          homeHref="/app"
          items={ITEMS}
          activeHref={pathname}
          footer={<ProfileCard />}
          barExtra={signedIn ? <BalanceChip /> : null}
        >
          {signedIn ? children : <Waiting />}
        </ConsoleShell>
      </AccountDataProvider>
    </>
  );
}
