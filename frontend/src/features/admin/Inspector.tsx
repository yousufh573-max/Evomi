'use client';

import { ChevronLeft, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/ui/Button';
import styles from './operator.module.css';

/**
 * The list row (or button) that opened the first details of a trail. Details opened from inside other details are
 * replaced, not stacked, so they return focus here rather than to a button that no longer exists.
 */
let trailOpener: HTMLElement | null = null;

/**
 * The console's detail panel: a modal centred over the page (full screen on phones). Focus moves to its title on
 * open and back to the opener on close; Escape and a click on the dimmed page close it unless an action is running.
 */
export function Inspector({
  title, onClose, onBack, backLabel, children, busy,
}: {
  title: ReactNode;
  onClose(): void;
  onBack?: () => void;
  backLabel?: string;
  children: ReactNode;
  /** While true, closing is held back so an action is not abandoned halfway. */
  busy?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  // Before this dialog opens, focus is still on what opened it. Details replacing other details find focus lost with
  // the old dialog (on <body>), and keep the trail's opener.
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body && !active.closest('dialog')) trailOpener = active;
  }, []);

  useEffect(() => {
    const dialog = sheet.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    heading.current?.focus();
  }, [title]);

  // Details replaced by other details open in the same commit, after this cleanup; waiting a task lets them open
  // first, so only the last close returns focus (and scrolls) to the list.
  useEffect(() => () => {
    window.setTimeout(() => {
      if (!document.querySelector('dialog[open]') && trailOpener?.isConnected) trailOpener.focus();
    }, 0);
  }, []);

  const close = () => {
    if (!busy) onClose();
  };

  return (
    <dialog
      ref={sheet}
      className={styles.sheet}
      aria-label={typeof title === 'string' ? title : 'Details'}
      onCancel={(event) => {
        // Escape in a dialog opened from these details (a one-time key, a confirm) belongs to that dialog alone.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      // The browser may close the dialog itself (a repeated Escape). While an action runs it is shown again so its
      // result is not lost; otherwise the console is told, so it never keeps an invisible inspector open.
      onClose={(event) => {
        if (event.target !== event.currentTarget) return;
        if (busy) sheet.current?.showModal();
        else onClose();
      }}
    >
      <header className={styles.inspectorHead}>
        <div>
          {onBack ? (
            <button type="button" className={styles.back} onClick={onBack}>
              <ChevronLeft aria-hidden="true" size={14} /> {backLabel ?? 'Back'}
            </button>
          ) : null}
          <h2 ref={heading} tabIndex={-1} className={styles.inspectorTitle}>{title}</h2>
        </div>
        <Button tone="quiet" size="sm" label="Close details" icon={<X aria-hidden="true" size={18} />} onClick={close} disabled={busy} />
      </header>
      <div className={styles.inspectorBody}>{children}</div>
    </dialog>
  );
}
