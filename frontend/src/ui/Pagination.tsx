'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId } from 'react';
import { Button } from './Button';
import { controlSmall } from './Field';
import styles from './Pagination.module.css';

/** "Showing 21–40 of 132 users", page size, and previous/next. */
export function Pagination({
  page, totalPages, total, pageSize, noun, onPage, pageSizes, onPageSize, busy,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  noun: string;
  onPage(page: number): void;
  pageSizes?: number[];
  onPageSize?(size: number): void;
  busy?: boolean;
}) {
  const sizeId = useId();
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  const pages = Math.max(totalPages, 1);
  return (
    <nav className={styles.bar} aria-label={`${noun} pages`}>
      <span className="op-num">
        {total === 0 ? `No ${noun}` : `Showing ${first.toLocaleString()}–${last.toLocaleString()} of ${total.toLocaleString()} ${noun}`}
      </span>
      <div className={styles.controls}>
        {pageSizes && onPageSize ? (
          <span className={styles.size}>
            <label htmlFor={sizeId}>Rows</label>
            <select id={sizeId} className={controlSmall} value={pageSize} disabled={busy} onChange={(event) => onPageSize(Number(event.target.value))}>
              {pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
          </span>
        ) : null}
        <span className="op-num" aria-live="polite">Page {Math.min(page, pages)} of {pages}</span>
        <Button size="sm" label="Previous page" icon={<ChevronLeft aria-hidden="true" size={16} />} disabled={busy || page <= 1} onClick={() => onPage(page - 1)} />
        <Button size="sm" label="Next page" icon={<ChevronRight aria-hidden="true" size={16} />} disabled={busy || page >= pages} onClick={() => onPage(page + 1)} />
      </div>
    </nav>
  );
}
