'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { notifyError } from '@/lib/notify';
import { Button, type ButtonTone } from './Button';
import styles from './CopyButton.module.css';

const CONFIRM_MS = 1_600;

/** Copies text; the icon turns into a tick for a moment and screen readers hear "Copied". */
export function CopyButton({
  text, label, children, tone = 'secondary', size = 'sm', disabled,
}: {
  text: string;
  /** Accessible name for an icon-only button, e.g. "Copy password". With visible text, the text is the name. */
  label: string;
  children?: string;
  tone?: ButtonTone;
  size?: 'md' | 'sm';
  disabled?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), CONFIRM_MS);
    } catch {
      notifyError('Copying is blocked in this browser. Select the text and copy it by hand.', 'copy-blocked');
    }
  }

  const icon = (
    <span className={styles.icons} aria-hidden="true">
      <Copy className={copied ? styles.hidden : undefined} />
      <Check className={copied ? undefined : styles.hidden} />
    </span>
  );
  return (
    <>
      <Button tone={tone} size={size} still icon={icon} label={children ? undefined : label} onClick={copy} disabled={disabled}>
        {children}
      </Button>
      <span className="op-sr" role="status">{copied ? 'Copied' : ''}</span>
    </>
  );
}
