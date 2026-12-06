'use client';

import { LogOut } from 'lucide-react';
import { useSelectedLayoutSegments } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { adminApi, type Operator } from '@/lib/adminApi';
import { ADMIN_PATH } from '@/lib/adminPath';
import { sessionLost } from '@/lib/adminRules';
import { isAbort } from '@/lib/http';
import { ConsoleShell, type RailItem } from '@/shell/ConsoleShell';
import { RouteProgress } from '@/shell/RouteProgress';
import { Button } from '@/ui/Button';
import { Skeleton } from '@/ui/Feedback';
import { CustomerInspector } from './CustomerInspector';
import { OperatorContext, type Inspected, type OperatorTools } from './OperatorContext';
import { PaymentInspector } from './PaymentInspector';
import { SignIn } from './SignIn';
import { usePolling } from './usePolling';
import { VIEWS, viewFromSlug, type ViewKey } from './views';
import { CodesView } from './views/CodesView';
import { CouponsView } from './views/CouponsView';
import { CustomersView } from './views/CustomersView';
import { LogsView } from './views/LogsView';
import { OverviewView } from './views/OverviewView';
import { PaymentsView } from './views/PaymentsView';
import { ProviderReviewView } from './views/ProviderReviewView';
import { SettingsView } from './views/SettingsView';
import styles from './operator.module.css';

const SCREENS: Record<ViewKey, ComponentType> = {
  overview: OverviewView,
  topups: PaymentsView,
  users: CustomersView,
  provider: ProviderReviewView,
  coupons: CouponsView,
  cdks: CodesView,
  settings: SettingsView,
  logs: LogsView,
};

const hrefOf = (slug: string) => (slug ? `${ADMIN_PATH}/${slug}` : ADMIN_PATH);

type SessionState = { status: 'checking' } | { status: 'out' } | { status: 'in'; operator: Operator };

/** The view a console address names; the route's page renders it inside the frame below. */
export function OperatorScreen({ slug }: { slug?: string }) {
  const view = viewFromSlug(slug);
  const Screen = SCREENS[view];
  return <Screen key={view} />;
}

/**
 * The operator console at the configured admin path: sign-in, then the rail, the current view and the inspector.
 * It sits in the route's layout, so changing views swaps only `children` (the page's OperatorScreen).
 */
export function OperatorApp({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: 'checking' });

  useEffect(() => {
    const controller = new AbortController();
    adminApi.session.me({ signal: controller.signal })
      .then((me) => setSession(me.role === 'ADMIN' ? { status: 'in', operator: me } : { status: 'out' }))
      .catch((reason) => {
        if (!isAbort(reason)) setSession({ status: 'out' });
      });
    return () => controller.abort();
  }, []);

  if (session.status === 'checking') {
    return <div className={`op-root ${styles.loadingConsole}`} role="status" aria-busy="true" aria-label="Loading the console"><Skeleton width={240} height={20} /></div>;
  }
  if (session.status === 'out') return <SignIn onSignedIn={(operator) => setSession({ status: 'in', operator })} />;
  return <Console operator={session.operator} onSignedOut={() => setSession({ status: 'out' })}>{children}</Console>;
}

function Console({ operator, onSignedOut, children }: { operator: Operator; onSignedOut(): void; children: ReactNode }) {
  const view = viewFromSlug(useSelectedLayoutSegments()[0]);
  const [trail, setTrail] = useState<Inspected[]>([]);
  const [revision, setRevision] = useState(0);
  const [counts, setCounts] = useState({ payments: 0, writes: 0 });

  const signOut = useCallback(async () => {
    await adminApi.session.signOut().catch(() => undefined);
    onSignedOut();
  }, [onSignedOut]);

  const failure = useCallback((error: unknown, fallback: string) => {
    if (sessionLost(error)) {
      onSignedOut();
      return 'Your session ended. Sign in again.';
    }
    return error instanceof Error && error.message ? error.message : fallback;
  }, [onSignedOut]);

  // The rail shows how much is waiting, refreshed with everything else.
  usePolling(async (signal) => {
    const [overview, unknown, pending] = await Promise.all([
      adminApi.overview({ signal }),
      adminApi.writes.list({ status: 'UNKNOWN' }, { signal }),
      adminApi.writes.list({ status: 'PENDING' }, { signal }),
    ]).catch((error) => {
      if (sessionLost(error)) onSignedOut();
      throw error;
    });
    setCounts({ payments: overview.totals.pendingTopUps, writes: unknown.length + pending.length });
  });

  const tools = useMemo<OperatorTools>(() => ({
    operator,
    inspect: (target, fromHere) => setTrail((current) => (fromHere ? [...current, target] : [target])),
    closeInspector: () => setTrail([]),
    inspecting: trail.length > 0,
    revision,
    changed: () => setRevision((value) => value + 1),
    failure,
    signOut,
  }), [operator, trail.length, revision, failure, signOut]);

  const items: RailItem[] = VIEWS.map((item) => ({
    href: hrefOf(item.slug),
    label: item.label,
    icon: item.icon,
    badge: item.key === 'topups' ? counts.payments : item.key === 'provider' ? counts.writes : undefined,
  }));
  const current = VIEWS.find((item) => item.key === view)!;
  const shown = trail.at(-1);
  const back = trail.length > 1 ? () => setTrail((list) => list.slice(0, -1)) : undefined;
  const backLabel = trail.length > 1 ? (trail.at(-2)!.kind === 'customer' ? 'Back to customer' : 'Back to payment') : undefined;

  return (
    <OperatorContext.Provider value={tools}>
      <RouteProgress />
      <ConsoleShell
        area="Operator"
        homeHref={ADMIN_PATH}
        items={items}
        activeHref={hrefOf(current.slug)}
        footer={(
          <div className={styles.railFoot}>
            <span className={styles.railWho}>Signed in as {operator.fullName || operator.email}</span>
            <Button tone="onDark" size="sm" icon={<LogOut aria-hidden="true" size={16} />} onClick={() => void signOut()}>Sign out</Button>
          </div>
        )}
      >
        {children}
        {shown?.kind === 'customer' ? <CustomerInspector key={`c:${shown.userId}`} userId={shown.userId} onBack={back} backLabel={backLabel} /> : null}
        {shown?.kind === 'payment' ? <PaymentInspector key={`p:${shown.tx.id}`} tx={shown.tx} onBack={back} backLabel={backLabel} /> : null}
      </ConsoleShell>
    </OperatorContext.Provider>
  );
}
