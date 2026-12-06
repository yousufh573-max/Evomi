import { Info } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './Field.module.css';

/** Class names for native inputs, selects and textareas so every form control looks the same. */
export const control = styles.control;
export const controlMono = `${styles.control} ${styles.mono}`;
export const controlSmall = `${styles.control} ${styles.sm}`;

/**
 * A field's rule as a tooltip next to its label. The tooltip text carries `id`; the input must list that id in
 * aria-describedby so screen readers read the rule with the field. The icon itself is decorative. Use `below` where
 * the space above is clipped, such as inside a table.
 */
export function Hint({ id, text, below }: { id: string; text: string; below?: boolean }) {
  return (
    <span className={styles.hint}>
      <Info aria-hidden="true" />
      <span id={id} role="tooltip" className={`${styles.hintText} ${below ? styles.below : ''}`}>{text}</span>
    </span>
  );
}

/** Label, optional hint and note, the control, and an error line, laid out the same everywhere. */
export function Field({
  label, htmlFor, hint, note, error, errorId, children, className,
}: {
  label: ReactNode;
  htmlFor?: string;
  hint?: { id: string; text: string; below?: boolean };
  note?: ReactNode;
  error?: string | null;
  errorId?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <span className={styles.label}>
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : label}
        {hint ? <Hint id={hint.id} text={hint.text} below={hint.below} /> : null}
      </span>
      {children}
      {note ? <span className={styles.note}>{note}</span> : null}
      {error ? <span id={errorId} className={styles.error} role="alert">{error}</span> : null}
    </div>
  );
}
