'use client';

import { Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { publicBrand } from '@/lib/brand';
import { useSession } from '@/lib/session';
import { Button } from '@/ui/Button';
import { Skeleton } from '@/ui/Feedback';
import { control } from '@/ui/Field';
import Mark from '@/ui/Mark';
import styles from './auth.module.css';

/** The dark page, the brand link home, and the white card that holds one form. */
export function AuthFrame({ titleId, title, promise, children, footer }: {
  titleId: string;
  title: string;
  promise: ReactNode;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <main className={`op-root ${styles.page}`}>
      <div className={styles.column}>
        <Link href="/" className={styles.home}><Mark size={28} /> {publicBrand.name}</Link>
        <section className={styles.card} aria-labelledby={titleId}>
          <div className={styles.head}>
            <h1 id={titleId} className={styles.title}>{title}</h1>
            <p className={styles.promise}>{promise}</p>
          </div>
          {children}
          <p className={styles.switch}>{footer}</p>
        </section>
        <p className={styles.help}>
          Stuck?{' '}
          <a href={publicBrand.supportUrl} target="_blank" rel="noreferrer">
            {publicBrand.supportLabel}<span className="op-sr"> (opens in a new tab)</span>
          </a>
        </p>
      </div>
    </main>
  );
}

/** Stands in for the form while the session is checked or a signed-in visitor is sent on. */
export function AuthWaiting({ fields }: { fields: number }) {
  return (
    <main className={`op-root ${styles.page}`} aria-busy="true">
      <div className={styles.column}>
        <span className={styles.home}><Mark size={28} /> {publicBrand.name}</span>
        <div className={styles.card}>
          <p className="op-sr" role="status">Checking your account…</p>
          <div className={styles.head}>
            <Skeleton width="45%" height={30} />
            <Skeleton width="85%" height={14} />
          </div>
          <div className={styles.waiting}>
            {Array.from({ length: fields }, (_, index) => (
              <div key={index} className={styles.waitingField}>
                <Skeleton width={90} height={13} />
                <Skeleton height={40} radius={8} />
              </div>
            ))}
            <Skeleton height={44} radius={8} />
          </div>
        </div>
      </div>
    </main>
  );
}

/**
 * Sends a visitor who is already signed in on to `next`. `waiting` is true while the page should show the
 * placeholder: the session is still being checked, or the visitor is signed in and on the way out. `leave` is the
 * same move after a successful submit, so the address is replaced only once.
 */
export function useGuestOnly(next: string): { waiting: boolean; leave(): void } {
  const { status } = useSession();
  const router = useRouter();
  const sent = useRef(false);

  const leave = useCallback(() => {
    if (sent.current) return;
    sent.current = true;
    router.replace(next);
  }, [next, router]);

  useEffect(() => {
    if (status === 'signed-in') leave();
  }, [status, leave]);

  return { waiting: status !== 'signed-out', leave };
}

/** A password box with a switch to show what was typed, which helps on phones. */
export function PasswordInput({ ref, ...props }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  const [shown, setShown] = useState(false);
  return (
    <div className={styles.secret}>
      <input ref={ref} {...props} type={shown ? 'text' : 'password'} className={control} spellCheck={false} autoCapitalize="none" />
      <Button
        tone="quiet"
        size="sm"
        still
        className={styles.reveal}
        label="Show password"
        aria-pressed={shown}
        aria-controls={props.id}
        icon={shown ? <EyeOff aria-hidden="true" size={18} /> : <Eye aria-hidden="true" size={18} />}
        onClick={() => setShown((value) => !value)}
      />
    </div>
  );
}
