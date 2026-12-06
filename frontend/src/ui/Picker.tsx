'use client';

import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import styles from './Picker.module.css';

export interface PickerOption {
  value: string;
  label: string;
  /** Right-aligned detail, such as an IP count. */
  meta?: string;
}

const SHOWN = 200;

const normalise = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * A searchable list: one choice (`value` is a string) or several (`values` is an array). The trigger reads like a
 * select; the popup is a combobox search over a listbox, driven with arrows, Enter and Escape.
 */
export function Picker({
  id, label, placeholder, options, value, values, onChange, onChangeMany, onOpen, loading, disabled, emptyText, anyLabel, describedBy,
}: {
  id: string;
  /** Visible text of the field's label; the label element itself is rendered by the caller with htmlFor={id}. */
  label: string;
  placeholder: string;
  options: PickerOption[];
  value?: string;
  values?: string[];
  onChange?(value: string): void;
  onChangeMany?(values: string[]): void;
  /** Called when the popup opens, e.g. to load the options lazily. */
  onOpen?(): void;
  loading?: boolean;
  disabled?: boolean;
  emptyText?: string;
  /** For multi pickers: the label of the "nothing selected" state. */
  anyLabel?: string;
  describedBy?: string;
}) {
  const multiple = values !== undefined;
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();

  // A single picker's value may be '' when one option stands for "none", such as a whole country.
  const chosen = useMemo(() => new Set(multiple ? values : value !== undefined ? [value] : []), [multiple, values, value]);
  const matches = useMemo(() => {
    const wanted = normalise(term.trim());
    return wanted ? options.filter((option) => normalise(option.label).includes(wanted) || normalise(option.value).includes(wanted)) : options;
  }, [options, term]);
  const shown = matches.slice(0, SHOWN);

  const summary = (() => {
    const names = options.filter((option) => chosen.has(option.value)).map((option) => option.label);
    if (multiple) {
      if (chosen.size === 0) return null;
      return names.length === chosen.size ? names.join(', ') : `${chosen.size} selected`;
    }
    return names[0] ?? (value || null);
  })();

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const close = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  useEffect(() => {
    list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function show() {
    if (disabled) return;
    setTerm('');
    const selectedIndex = options.findIndex((option) => chosen.has(option.value));
    setActive(Math.max(0, Math.min(selectedIndex, SHOWN - 1)));
    setOpen(true);
    onOpen?.();
  }

  function hide(returnFocus = true) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  }

  function pick(option: PickerOption) {
    if (multiple) {
      const next = chosen.has(option.value) ? values!.filter((item) => item !== option.value) : [...values!, option.value];
      onChangeMany?.(next);
    } else {
      onChange?.(option.value);
      hide();
    }
  }

  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => Math.max(0, Math.min(shown.length - 1, current + step)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (shown[active]) pick(shown[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      hide();
    } else if (event.key === 'Tab') {
      hide(false);
    }
  }

  return (
    <div ref={wrap} className={styles.wrap}>
      <button
        ref={trigger}
        id={id}
        type="button"
        className={styles.trigger}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-describedby={describedBy}
        disabled={disabled}
        onClick={() => (open ? hide() : show())}
      >
        <span className={[styles.value, !summary && styles.placeholder].filter(Boolean).join(' ')}>
          {summary ?? (multiple ? anyLabel ?? placeholder : placeholder)}
        </span>
        <ChevronDown className={styles.chevron} aria-hidden="true" />
      </button>
      {open ? (
        <div className={styles.popover}>
          <div className={styles.search}>
            <Search aria-hidden="true" />
            <input
              ref={search}
              role="combobox"
              aria-label={`Search ${label.toLowerCase()}`}
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
              placeholder="Type to search"
              value={term}
              onChange={(event) => {
                setTerm(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKey}
            />
          </div>
          {loading ? (
            <p className={styles.note} role="status">Loading {label.toLowerCase()}…</p>
          ) : shown.length === 0 ? (
            <p className={styles.note} role="status">{term ? `Nothing matches “${term}”.` : emptyText ?? 'Nothing to choose from yet.'}</p>
          ) : (
            <ul ref={list} id={listId} role="listbox" aria-label={label} aria-multiselectable={multiple || undefined} className={styles.list}>
              {shown.map((option, index) => {
                const selected = chosen.has(option.value);
                return (
                  <li
                    key={option.value}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={selected}
                    data-active={index === active}
                    className={styles.option}
                    onMouseEnter={() => setActive(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(option)}
                  >
                    <span className={[styles.tick, multiple && styles.box].filter(Boolean).join(' ')} aria-hidden="true">
                      {selected ? <Check size={multiple ? 12 : 16} strokeWidth={multiple ? 3 : 2} /> : null}
                    </span>
                    <span className={styles.optionText}>{option.label}</span>
                    {option.meta ? <span className={styles.meta}>{option.meta}</span> : null}
                  </li>
                );
              })}
            </ul>
          )}
          {matches.length > SHOWN ? <p className={styles.foot}>Showing {SHOWN} of {matches.length.toLocaleString()}. Type to narrow the list.</p> : <span />}
        </div>
      ) : null}
    </div>
  );
}
