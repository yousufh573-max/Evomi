'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { buildAuthPath, getSafePostAuthPath } from '@/lib/authRedirect';
import { proxyProtocolsText } from '@/lib/brand';
import { showFormError, showValidationError } from '@/lib/formErrors';
import { inputRules } from '@/lib/inputRules';
import { isValidPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@/lib/passwordPolicy';
import { SIGN_IN } from '@/lib/routes';
import { useSession } from '@/lib/session';
import { startNavigation, stopNavigation } from '@/shell/RouteProgress';
import { Button } from '@/ui/Button';
import { control, Field } from '@/ui/Field';
import { HumanCheck, type HumanCheckHandle } from '@/ui/HumanCheck';
import { AuthFrame, AuthWaiting, PasswordInput, useGuestOnly } from './AuthFrame';
import styles from './auth.module.css';

const TOAST = 'customer-register-error';
const NAME_MAX = inputRules.fullName.maxLength;
const PASSWORD_RULE = `${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} characters`;

const LEVELS = [
  { word: 'Weak', below: 10 },
  { word: 'Medium', below: 16 },
  { word: 'Strong', below: Infinity },
] as const;

/** 1 to 3 by length, or 0 for an empty box. */
function strengthOf(password: string): 0 | 1 | 2 | 3 {
  if (!password) return 0;
  return (LEVELS.findIndex((level) => password.length < level.below) + 1) as 1 | 2 | 3;
}

export function SignUpForm() {
  const next = getSafePostAuthPath(useSearchParams().get('next'));
  const { signUp } = useSession();
  const { waiting, leave } = useGuestOnly(next);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ready, setReady] = useState(false);
  const [stage, setStage] = useState<'check' | 'send' | null>(null);
  const nameBox = useRef<HTMLInputElement>(null);
  const emailBox = useRef<HTMLInputElement>(null);
  const passwordBox = useRef<HTMLInputElement>(null);
  const check = useRef<HumanCheckHandle>(null);
  const level = strengthOf(password);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!fullName.trim()) {
      showValidationError('Enter your name.', TOAST);
      return nameBox.current?.focus();
    }
    if (!email.trim()) {
      showValidationError('Enter your email address.', TOAST);
      return emailBox.current?.focus();
    }
    if (!emailBox.current?.checkValidity()) {
      showValidationError('Enter a valid email address.', TOAST);
      return emailBox.current?.focus();
    }
    if (!isValidPassword(password)) {
      showValidationError(`Choose a password of ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters.`, TOAST);
      return passwordBox.current?.focus();
    }
    setStage('check');
    try {
      const turnstileToken = await check.current!.verify();
      setStage('send');
      startNavigation();
      await signUp({ fullName: fullName.trim(), email: email.trim(), password, turnstileToken });
      leave();
    } catch (reason) {
      stopNavigation();
      showFormError(reason, TOAST, 'The account could not be created. Try again.');
    } finally {
      setStage(null);
      check.current?.reset();
    }
  }

  if (waiting) return <AuthWaiting fields={3} />;

  return (
    <AuthFrame
      titleId="sign-up-title"
      title="Create your account"
      promise={`Free to open. Pay only for the GB you buy, then copy proxy lines for ${proxyProtocolsText}.`}
      footer={<>Already have an account? <Link href={buildAuthPath(SIGN_IN, next)}>Sign in</Link></>}
    >
      <form className={styles.form} onSubmit={submit} noValidate aria-busy={stage !== null}>
        <Field label="Your name" htmlFor="sign-up-name" hint={{ id: 'sign-up-name-hint', text: inputRules.fullName.hint }}>
          <input
            ref={nameBox}
            id="sign-up-name"
            type="text"
            className={control}
            required
            maxLength={NAME_MAX}
            autoComplete="name"
            aria-describedby="sign-up-name-hint sign-up-name-limit"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />
          <span id="sign-up-name-limit" className={styles.limit} aria-live="polite">
            {fullName.length >= NAME_MAX ? `That is the limit: names can be up to ${NAME_MAX} characters.` : ''}
          </span>
        </Field>
        <Field label="Email" htmlFor="sign-up-email" hint={{ id: 'sign-up-email-hint', text: inputRules.email.hint }}>
          <input
            ref={emailBox}
            id="sign-up-email"
            type="email"
            inputMode="email"
            className={control}
            required
            maxLength={inputRules.email.maxLength}
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="sign-up-email-hint"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field label="Password" htmlFor="sign-up-password" hint={{ id: 'sign-up-password-hint', text: PASSWORD_RULE }}>
          <PasswordInput
            ref={passwordBox}
            id="sign-up-password"
            required
            minLength={PASSWORD_MIN_LENGTH}
            maxLength={PASSWORD_MAX_LENGTH}
            autoComplete="new-password"
            aria-describedby={level ? 'sign-up-password-hint sign-up-strength' : 'sign-up-password-hint'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <div className={styles.strength} data-level={level}>
            <span className={styles.rule}>{PASSWORD_RULE}</span>
            {[1, 2, 3].map((step) => <span key={step} className={styles.segment} data-on={level >= step} aria-hidden="true" />)}
            <span id="sign-up-strength" className={styles.strengthWord}>
              {level ? <><span className="op-sr">Strength: </span>{LEVELS[level - 1].word}</> : null}
            </span>
          </div>
        </Field>
        <HumanCheck ref={check} action="register" onReadyChange={setReady} />
        <Button
          type="submit"
          tone="primary"
          block
          className={styles.submit}
          disabled={!ready}
          busy={stage !== null}
          busyText={stage === 'check' ? 'Checking you are human…' : 'Creating your account…'}
        >
          Create account
        </Button>
      </form>
    </AuthFrame>
  );
}
