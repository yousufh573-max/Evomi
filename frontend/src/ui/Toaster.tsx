'use client';

import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { currentNotes, dismiss, serverNotes, subscribe } from '@/lib/notify';
import styles from './Toaster.module.css';

const ICONS = { error: XCircle, success: CheckCircle2, info: Info } as const;

/**
 * Renders posted notifications. The visible toasts are a manual popover raised again with each new note, so they sit
 * in the top layer above any open dialog instead of behind its backdrop; while a modal dialog is open the page outside
 * it is inert, so a toast shown then cannot be dismissed by hand, and every toast closes by itself after a few seconds.
 * Screen readers hear each note from two live regions that are always in the page (a hidden popover would swallow the
 * announcement): errors assertively, the rest politely.
 */
export function Toaster() {
  const notes = useSyncExternalStore(subscribe, currentNotes, serverNotes);
  const region = useRef<HTMLElement>(null);
  const newest = notes.at(-1)?.id;
  const latestError = notes.findLast((note) => note.tone === 'error');
  const latestNote = notes.findLast((note) => note.tone !== 'error');

  useEffect(() => {
    const element = region.current;
    if (!element || typeof element.showPopover !== 'function') return;
    const open = element.matches(':popover-open');
    if (newest === undefined) {
      if (open) element.hidePopover();
      return;
    }
    // Re-showing moves the region above a dialog opened since; skipped while someone is using a toast's button.
    if (open && element.contains(document.activeElement)) return;
    if (open) element.hidePopover();
    element.showPopover();
  }, [newest]);

  return (
    <>
      <div className="op-sr" role="status">{latestNote ? <p key={latestNote.id}>{latestNote.message}</p> : null}</div>
      <div className="op-sr" role="alert">{latestError ? <p key={latestError.id}>{latestError.message}</p> : null}</div>
      <section ref={region} popover="manual" className={styles.region} aria-label="Notifications">
        {notes.map((note) => {
          const Icon = ICONS[note.tone];
          return (
            <div key={note.id} className={`${styles.note} ${styles[note.tone]}`}>
              <Icon aria-hidden="true" />
              <span>{note.message}</span>
              <button type="button" className={styles.close} aria-label="Dismiss" onClick={() => dismiss(note.id)}>
                <X aria-hidden="true" size={16} />
              </button>
            </div>
          );
        })}
      </section>
    </>
  );
}
