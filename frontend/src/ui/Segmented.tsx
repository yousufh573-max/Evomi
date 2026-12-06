'use client';

import { useId, type ReactNode } from 'react';
import styles from './Segmented.module.css';

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

/** A row of mutually exclusive choices, built from real radio buttons so it works with the keyboard. */
export function Segmented<T extends string>({
  legend, legendExtra, value, options, onChange, name, size = 'md', hideLegend, describedBy, onDark,
}: {
  legend: string;
  /** Shown after the legend text, e.g. a Hint. */
  legendExtra?: ReactNode;
  value: T;
  options: SegmentOption<T>[];
  onChange(value: T): void;
  name?: string;
  size?: 'md' | 'sm';
  hideLegend?: boolean;
  describedBy?: string;
  /** For use on the dark forest background. */
  onDark?: boolean;
}) {
  const fallback = useId();
  const group = name ?? fallback;
  return (
    <fieldset className={[styles.wrap, onDark && styles.dark].filter(Boolean).join(' ')} aria-describedby={describedBy}>
      <legend className={hideLegend ? 'op-sr' : styles.legend}>{legend}{legendExtra}</legend>
      <div className={[styles.group, size === 'sm' && styles.small].filter(Boolean).join(' ')}>
        {options.map((option) => (
          <label key={option.value} className={styles.option}>
            <input
              type="radio"
              name={group}
              value={option.value}
              checked={option.value === value}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
            />
            <span className={styles.face}>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
