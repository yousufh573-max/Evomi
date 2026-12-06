import Link from 'next/link';
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from 'react';
import styles from './Button.module.css';

export type ButtonTone = 'primary' | 'secondary' | 'quiet' | 'danger' | 'onDark' | 'mint';

interface Look {
  tone?: ButtonTone;
  size?: 'md' | 'sm';
  block?: boolean;
  /** Turns off the press scale, for buttons pressed many times in a row. */
  still?: boolean;
  icon?: ReactNode;
  /** For an icon-only button: the accessible name. */
  label?: string;
}

function classes({ tone = 'secondary', size = 'md', block, still, label }: Look, extra?: string) {
  return [styles.button, styles[tone], size === 'sm' && styles.sm, block && styles.block, still && styles.static, label && styles.iconOnly, extra]
    .filter(Boolean)
    .join(' ');
}

export function Button({
  tone, size, block, still, icon, label, busy, busyText, className, children, type = 'button', disabled, ...rest
}: Look & ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; busyText?: string }) {
  return (
    <button
      type={type}
      className={classes({ tone, size, block, still, label }, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      aria-label={label}
      title={label}
      {...rest}
    >
      {busy ? <span className={styles.spinner} aria-hidden="true" /> : icon}
      {busy && busyText ? busyText : children}
    </button>
  );
}

export function ButtonLink({ tone, size, block, still, icon, className, children, ...rest }: Look & ComponentProps<typeof Link>) {
  return (
    <Link className={classes({ tone, size, block, still }, className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
