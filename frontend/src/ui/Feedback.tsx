import { AlertTriangle, CheckCircle2, CircleDashed, Info, XCircle, type LucideIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import styles from './Feedback.module.css';

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'neutral';

const TONE_ICON: Record<Tone, LucideIcon> = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  bad: XCircle,
  info: Info,
  neutral: CircleDashed,
};

/** A short state label with an icon, so the colour is never the only signal. */
export function StatusPill({ tone, children, icon: Icon = TONE_ICON[tone] }: { tone: Tone; children: ReactNode; icon?: LucideIcon }) {
  return (
    <span className={`${styles.pill} ${styles[tone]}`}>
      <Icon aria-hidden="true" />
      {children}
    </span>
  );
}

/** An inline message about the current page or panel. Errors are announced; others are polite. */
export function Banner({
  tone, title, children, action, live,
}: {
  tone: Tone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  /** Set false for static explanations that should not be announced. */
  live?: boolean;
}) {
  const Icon = TONE_ICON[tone];
  const role = live === false ? undefined : tone === 'bad' ? 'alert' : 'status';
  return (
    <div className={`${styles.banner} ${styles[tone]}`} role={role}>
      <Icon aria-hidden="true" />
      <div className={styles.bannerBody}>
        {title ? <span className={styles.bannerTitle}>{title}</span> : null}
        {children ? <span>{children}</span> : null}
      </div>
      {action ? <span className={styles.bannerAction}>{action}</span> : <span />}
    </div>
  );
}

export function Skeleton({ width = '100%', height = 14, radius, style, onDark }: { width?: number | string; height?: number | string; radius?: number; style?: CSSProperties; onDark?: boolean }) {
  return <span className={`${styles.skeleton} ${onDark ? styles.skeletonDark : ''}`} style={{ width, height, borderRadius: radius, ...style }} aria-hidden="true" />;
}

/** What an empty list means and what to do about it. */
export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <Icon aria-hidden="true" />
      <p className={styles.emptyTitle}>{title}</p>
      {children ? <p className={styles.emptyText}>{children}</p> : null}
      {action ? <div className={styles.emptyAction}>{action}</div> : null}
    </div>
  );
}
