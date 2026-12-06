'use client';

import { useRef, useState, type FormEvent } from 'react';
import { adminApi, type Operator } from '@/lib/adminApi';
import { publicBrand } from '@/lib/brand';
import { getBrowserTimezone } from '@/lib/browserContext';
import { showFormError, showValidationError } from '@/lib/formErrors';
import { Button } from '@/ui/Button';
import { control, Field } from '@/ui/Field';
import { HumanCheck, type HumanCheckHandle } from '@/ui/HumanCheck';
import Mark from '@/ui/Mark';
import styles from './operator.module.css';

const TOAST = 'admin-login-error';

/** Operator sign-in. Customers who try are refused by the server; the console checks the role again. */
export function SignIn({ onSignedIn }: { onSignedIn(operator: Operator): void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ready, setReady] = useState(false);
  const [stage, setStage] = useState<'check' | 'send' | null>(null);
  const check = useRef<HumanCheckHandle>(null);
  const emailBox = useRef<HTMLInputElement>(null);
  const passwordBox = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!email.trim()) {
      showValidationError('Enter your email address.', TOAST);
      return emailBox.current?.focus();
    }
    if (!emailBox.current?.checkValidity()) {
      showValidationError('Enter a valid email address.', TOAST);
      return emailBox.current?.focus();
    }
    if (!password) {
      showValidationError('Enter your password.', TOAST);
      return passwordBox.current?.focus();
    }
    setStage('check');
    try {
      const turnstileToken = await check.current!.verify();
      setStage('send');
      const { user } = await adminApi.session.signIn({ email: email.trim(), password, turnstileToken, timezone: getBrowserTimezone() });
      if (user.role !== 'ADMIN') throw new Error('This account is not an operator.');
      setPassword('');
      onSignedIn(user);
    } catch (reason) {
      showFormError(reason, TOAST, 'Sign-in failed. Try again.');
    } finally {
      setStage(null);
      check.current?.reset();
    }
  }

  return (
    <main className={`op-root ${styles.signInPage}`}>
      <form className={styles.signInCard} onSubmit={submit} noValidate aria-busy={stage !== null}>
        <span className={styles.signInBrand}><Mark size={26} /> {publicBrand.name}</span>
        <div>
          <h1 className={styles.signInTitle}>Operator sign-in</h1>
          <p className={styles.muted}>For the team running this service. Every action here is recorded.</p>
        </div>
        <Field label="Email" htmlFor="operator-email">
          <input ref={emailBox} id="operator-email" type="email" className={control} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <Field label="Password" htmlFor="operator-password">
          <input ref={passwordBox} id="operator-password" type="password" className={control} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </Field>
        <HumanCheck ref={check} action="admin_login" onReadyChange={setReady} />
        <Button type="submit" tone="primary" block busy={stage !== null} busyText={stage === 'check' ? 'Checking you are human…' : 'Checking access…'} disabled={!ready}>
          Sign in
        </Button>
      </form>
    </main>
  );
}
