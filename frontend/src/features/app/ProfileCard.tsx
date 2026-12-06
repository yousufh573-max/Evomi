'use client';

import { KeyRound, LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { notifySuccess } from '@/lib/notify';
import { SIGN_IN } from '@/lib/routes';
import { useSession } from '@/lib/session';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Banner, Skeleton } from '@/ui/Feedback';
import { control, Field } from '@/ui/Field';
import { ForgotPassword } from '../site/auth/ForgotPassword';
import styles from './CustomerArea.module.css';

const SINCE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function initials(name: string) {
  const parts = name.trim().split(/\s+/u).filter(Boolean);
  return (parts.length > 1 ? `${parts[0][0]}${parts.at(-1)![0]}` : name.slice(0, 2)).toUpperCase();
}

/** The signed-in customer's details in the sidebar, with sign-out and a password change. */
export function ProfileCard() {
  const { user, signOut } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  if (!user) {
    return (
      <div className={styles.profile} aria-busy="true">
        <Skeleton height={36} width="70%" onDark />
        <Skeleton height={14} width="90%" onDark />
      </div>
    );
  }

  const name = user.fullName || user.email;
  const isCustomer = (user.role ?? 'USER') === 'USER';
  return (
    <section className={styles.profile} aria-label="Your profile">
      <div className={styles.profileHead}>
        <span className={styles.avatar} aria-hidden="true">{initials(name)}</span>
        <div className={styles.profileNames}>
          <strong title={name}>{name}</strong>
          <span title={user.email}>{user.email}</span>
        </div>
      </div>
      <dl className={styles.profileFacts}>
        {user.createdAt ? <div><dt>Member since</dt><dd>{SINCE.format(new Date(user.createdAt))}</dd></div> : null}
      </dl>
      <div className={styles.profileActions}>
        {isCustomer ? (
          <Button tone="mint" size="sm" icon={<KeyRound aria-hidden="true" size={15} />} onClick={() => setOpen(true)}>Change password</Button>
        ) : null}
        <Button
          tone="onDark"
          size="sm"
          icon={<LogOut aria-hidden="true" size={15} />}
          onClick={async () => {
            await signOut();
            router.replace(SIGN_IN);
          }}
        >
          Sign out
        </Button>
      </div>
      {isCustomer ? <PasswordDialog open={open} onClose={() => setOpen(false)} /> : null}
    </section>
  );
}

function PasswordDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (busy) return;
    setCurrent('');
    setNext('');
    setRepeat('');
    setError(null);
    onClose();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (next.length < 8 || next.length > 128) return setError('New password must be 8 to 128 characters.');
    if (next !== repeat) return setError('The new passwords do not match.');
    if (next === current) return setError('Choose a password different from your current one.');
    setBusy(true);
    setError(null);
    try {
      await api.auth.changePassword({ currentPassword: current, newPassword: next });
      setBusy(false);
      notifySuccess('Password changed. Other devices were signed out.', 'password-changed');
      setCurrent('');
      setNext('');
      setRepeat('');
      onClose();
    } catch (reason) {
      setBusy(false);
      setError(reason instanceof Error ? reason.message : 'Your password could not be changed. Try again.');
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      dismissible={!busy}
      title="Change password"
      description="Enter your current password, then the new one twice. Other devices will be signed out."
      footer={(
        <>
          <Button tone="quiet" onClick={close} disabled={busy}>Cancel</Button>
          <Button tone="primary" type="submit" form="change-password" busy={busy} busyText="Saving…">Change password</Button>
        </>
      )}
    >
      <form id="change-password" className={styles.passwordForm} onSubmit={(event) => void submit(event)} noValidate>
        {error ? <Banner tone="bad">{error}</Banner> : null}
        <Field label="Current password" htmlFor="current-password" note={<ForgotPassword />}>
          <input id="current-password" className={control} type="password" autoComplete="current-password" value={current} onChange={(event) => setCurrent(event.target.value)} required />
        </Field>
        <Field label="New password" htmlFor="new-password" note="8 to 128 characters.">
          <input id="new-password" className={control} type="password" autoComplete="new-password" value={next} onChange={(event) => setNext(event.target.value)} required minLength={8} maxLength={128} />
        </Field>
        <Field label="Repeat new password" htmlFor="repeat-password">
          <input id="repeat-password" className={control} type="password" autoComplete="new-password" value={repeat} onChange={(event) => setRepeat(event.target.value)} required />
        </Field>
      </form>
    </Dialog>
  );
}
