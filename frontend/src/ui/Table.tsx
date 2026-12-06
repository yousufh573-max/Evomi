import type { KeyboardEvent, ReactNode } from 'react';
import styles from './Table.module.css';

export const tableStyles = styles;

/** A dense table that scrolls sideways on its own and turns into labelled cards on phones (`stack`). */
export function Table({ label, children, stack = true }: { label: string; children: ReactNode; stack?: boolean }) {
  return (
    <div className={styles.scroll}>
      <table className={[styles.table, stack && styles.stack].filter(Boolean).join(' ')} aria-label={label}>
        {children}
      </table>
    </div>
  );
}

/** Props that make a table row open something on click, Enter or Space. */
export function openableRow(open: () => void, name: string, selected = false) {
  return {
    className: [styles.row, selected && styles.selected].filter(Boolean).join(' '),
    tabIndex: 0,
    'aria-label': name,
    'aria-selected': selected || undefined,
    onClick: open,
    onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open();
      }
    },
  };
}
