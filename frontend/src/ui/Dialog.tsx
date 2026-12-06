'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './Button';
import styles from './Dialog.module.css';

/**
 * A modal on the browser's own <dialog>: it traps focus, closes on Escape and returns focus to whatever opened it.
 * Set `dismissible` false while something is in flight so the dialog cannot be closed halfway.
 */
export function Dialog({
  open, onClose, title, description, children, footer, wide, dismissible = true, role = 'dialog',
}: {
  open: boolean;
  onClose(): void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  dismissible?: boolean;
  role?: 'dialog' | 'alertdialog';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
      opener.current?.focus();
    }
  }, [open]);

  useEffect(() => () => {
    if (ref.current?.open) opener.current?.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      className={[styles.dialog, wide && styles.wide].filter(Boolean).join(' ')}
      role={role === 'alertdialog' ? 'alertdialog' : undefined}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        // React passes the event up through parent components; a dialog opened inside another must close alone.
        event.stopPropagation();
        if (dismissible) onClose();
      }}
      onMouseDown={(event) => {
        // A press on the backdrop lands on the <dialog> itself, outside its content box.
        if (event.target === event.currentTarget && dismissible) onClose();
      }}
    >
      {open ? (
        <>
          <header className={styles.head}>
            <div>
              <h2 id={titleId} className={styles.title}>{title}</h2>
              {description ? <p id={descriptionId} className={styles.description}>{description}</p> : null}
            </div>
            <Button tone="quiet" size="sm" label="Close" icon={<X aria-hidden="true" size={18} />} onClick={onClose} disabled={!dismissible} />
          </header>
          <div className={styles.body}>{children}</div>
          {footer ? <footer className={styles.foot}>{footer}</footer> : <span />}
        </>
      ) : null}
    </dialog>
  );
}
