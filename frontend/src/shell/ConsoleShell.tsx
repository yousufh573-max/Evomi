'use client';

import { CircleUserRound, Menu, X, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { publicBrand } from '@/lib/brand';
import { Button } from '@/ui/Button';
import Mark from '@/ui/Mark';
import styles from './ConsoleShell.module.css';

export interface RailItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** A count that needs attention, e.g. items waiting for review. Hidden when 0. */
  badge?: number;
}

/**
 * The console frame: a dark rail with the brand, navigation and a footer slot (balance or operator), and the work
 * area beside it. Under 960 px the rail moves into a drawer opened from a top bar; with `tabs`, the navigation
 * stays on screen as a bottom tab bar instead and the drawer holds only the footer.
 */
export function ConsoleShell({
  area, homeHref, items, activeHref, footer, barExtra, tabs = false, children,
}: {
  area: string;
  homeHref: string;
  items: RailItem[];
  activeHref: string;
  footer?: ReactNode;
  /** Shown in the phone top bar, before the menu button. */
  barExtra?: ReactNode;
  /** Few, short items: keep them in a bottom tab bar on phones. */
  tabs?: boolean;
  children: ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = drawer.current;
    if (!element) return;
    if (drawerOpen && !element.open) element.showModal();
    if (!drawerOpen && element.open) element.close();
  }, [drawerOpen]);

  // One renderer for the rail and the phone tab bar; review counts show in the rail only.
  const links = (className: string, badges: boolean) => items.map((item) => {
    const Icon = item.icon;
    return (
      <Link key={item.href} href={item.href} className={className} aria-current={item.href === activeHref ? 'page' : undefined}>
        <Icon aria-hidden="true" />
        <span>{item.label}</span>
        {badges && item.badge ? <span className={styles.badge} aria-label={`${item.badge} waiting`}>{item.badge}</span> : null}
      </Link>
    );
  });

  const rail = (inDrawer: boolean) => (
    <div className={styles.rail}>
      <div className={styles.brandRow}>
        <Link href={homeHref} className={styles.brand}>
          <Mark size={26} />
          <span className={styles.brandName}>{publicBrand.name}</span>
          <span className={styles.area}>{area}</span>
        </Link>
        {inDrawer ? (
          <span className={styles.drawerClose}>
            <Button tone="onDark" size="sm" label="Close menu" icon={<X aria-hidden="true" size={18} />} onClick={() => setDrawerOpen(false)} />
          </span>
        ) : null}
      </div>
      {inDrawer && tabs ? <span /> : (
        <nav className={styles.nav} aria-label={`${area} navigation`}>{links(styles.link, true)}</nav>
      )}
      {footer ? <div className={styles.foot}>{footer}</div> : <span />}
    </div>
  );

  return (
    <div className={`op-root ${styles.shell}`}>
      {rail(false)}
      <div className={styles.main}>
        <div className={styles.mobileBar}>
          <Link href={homeHref} className={styles.brand}>
            <Mark size={24} />
            <span className={styles.brandName}>{publicBrand.name}</span>
          </Link>
          {barExtra}
          <Button
            tone="onDark"
            size="sm"
            label={tabs ? 'Account' : 'Open menu'}
            icon={tabs ? <CircleUserRound aria-hidden="true" size={20} /> : <Menu aria-hidden="true" size={18} />}
            onClick={() => setDrawerOpen(true)}
            aria-expanded={drawerOpen}
          />
        </div>
        <dialog
          ref={drawer}
          className={styles.drawer}
          aria-label={`${area} menu`}
          onCancel={(event) => {
            event.preventDefault();
            setDrawerOpen(false);
          }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDrawerOpen(false);
          }}
          // Any link in the drawer closes it, even one to the page already open.
          onClick={(event) => {
            if ((event.target as Element).closest('a')) setDrawerOpen(false);
          }}
        >
          {drawerOpen ? rail(true) : null}
        </dialog>
        {children}
      </div>
      {tabs ? (
        <nav className={styles.tabs} aria-label={`${area} sections`}>{links(styles.tab, false)}</nav>
      ) : null}
    </div>
  );
}

/** The title row of a console page, with optional actions on the right. */
export function PageFrame({ title, lede, actions, children, hideTitle }: { title: string; lede?: ReactNode; actions?: ReactNode; children: ReactNode; hideTitle?: boolean }) {
  return (
    <main className={[styles.page, hideTitle && styles.pageTight].filter(Boolean).join(' ')} id="main">
      {hideTitle ? (
        <>
          <h1 className="op-sr">{title}</h1>
          {actions ? <div className={styles.header}><div /><div className={styles.actions}>{actions}</div></div> : null}
        </>
      ) : (
        <header className={styles.header}>
          <div className={styles.titleBlock}>
            <h1 className={styles.title}>{title}</h1>
            {lede ? <p className={styles.lede}>{lede}</p> : null}
          </div>
          {actions ? <div className={styles.actions}>{actions}</div> : null}
        </header>
      )}
      {children}
    </main>
  );
}

/** A flat region of the work area with an optional title row. */
export function Panel({
  title, note, actions, children, flush, labelledBy, id,
}: {
  title?: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  labelledBy?: string;
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section className={styles.panel} aria-labelledby={labelledBy ?? (title ? headingId : undefined)} id={id}>
      {title || actions ? (
        <div className={styles.panelHead}>
          <div>
            {title ? <h2 id={headingId} className={styles.panelTitle}>{title}</h2> : null}
            {note ? <p className={styles.panelNote}>{note}</p> : null}
          </div>
          {actions ? <div className={styles.actions}>{actions}</div> : null}
        </div>
      ) : null}
      <div className={flush ? styles.flush : styles.panelBody}>{children}</div>
    </section>
  );
}
