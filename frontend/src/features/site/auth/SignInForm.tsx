'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { buildAuthPath, getSafePostAuthPath } from '@/lib/authRedirect';
import { showFormError, showValidationError } from '@/lib/formErrors';
import { inputRules } from '@/lib/inputRules';
import { SIGN_UP } from '@/lib/routes';
import { useSession } from '@/lib/session';
import { startNavigation, stopNavigation } from '@/shell/RouteProgress';
import { Button } from '@/ui/Button';
import { control, Field } from '@/ui/Field';
import { HumanCheck, type HumanCheckHandle } from '@/ui/HumanCheck';
import { AuthFrame, AuthWaiting, PasswordInput, useGuestOnly } from './AuthFrame';
import { ForgotPassword } from './ForgotPassword';
import styles from './auth.module.css';

const TOAST = 'customer-login-error';

export function SignInForm() {
  const next = getSafePostAuthPath(useSearchParams().get('next'));
  const { signIn } = useSession();
  const { waiting, leave } = useGuestOnly(next);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ready, setReady] = useState(false);
  const [stage, setStage] = useState<'check' | 'send' | null>(null);
  const emailBox = useRef<HTMLInputElement>(null);
  const passwordBox = useRef<HTMLInputElement>(null);
  const check = useRef<HumanCheckHandle>(null);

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
      startNavigation();
      await signIn({ email: email.trim(), password, turnstileToken });
      leave();
    } catch (reason) {
      stopNavigation();
      showFormError(reason, TOAST, 'Sign-in failed. Try again.');
    } finally {
      setStage(null);
      check.current?.reset();
    }
  }

  if (waiting) return <AuthWaiting fields={2} />;

  return (
    <AuthFrame
      titleId="sign-in-title"
      title="Sign in"
      promise="Your proxy lines, traffic balance and payments are inside."
      footer={<>New here? <Link href={buildAuthPath(SIGN_UP, next)}>Create an account</Link></>}
    >
      <form className={styles.form} onSubmit={submit} noValidate aria-busy={stage !== null}>
        <Field label="Email" htmlFor="sign-in-email" hint={{ id: 'sign-in-email-hint', text: 'The email address you signed up with.' }}>
          <input
            ref={emailBox}
            id="sign-in-email"
            type="email"
            inputMode="email"
            className={control}
            required
            maxLength={inputRules.email.maxLength}
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="sign-in-email-hint"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field label="Password" htmlFor="sign-in-password" hint={{ id: 'sign-in-password-hint', text: 'Capital and small letters count as different.' }} note={<ForgotPassword />}>
          <PasswordInput
            ref={passwordBox}
            id="sign-in-password"
            required
            autoComplete="current-password"
            aria-describedby="sign-in-password-hint"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <HumanCheck ref={check} action="login" onReadyChange={setReady} />
        <Button
          type="submit"
          tone="primary"
          block
          className={styles.submit}
          disabled={!ready}
          busy={stage !== null}
          busyText={stage === 'check' ? 'Checking you are human…' : 'Signing in…'}
        >
          Sign in
        </Button>
      </form>
    </AuthFrame>
  );
}
