'use client';

import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { publicBrand } from '@/lib/brand';
import { APP_HOME, SIGN_IN, SIGN_UP } from '@/lib/routes';
import { useSession } from '@/lib/session';
import { Button, ButtonLink } from '@/ui/Button';
import Mark from '@/ui/Mark';
import styles from './Site.module.css';

const external = { target: '_blank', rel: 'noreferrer' } as const;
const newTab = <span className="op-sr"> (opens in a new tab)</span>;

function Account({ wideOnly }: { wideOnly?: boolean }) {
  const { status } = useSession();
  if (status === 'signed-in') return <ButtonLink href={APP_HOME} tone="mint" size="sm">Open my proxies</ButtonLink>;
  return (
    <>
      <ButtonLink href={SIGN_IN} tone="onDark" size="sm" className={wideOnly ? styles.wide : undefined}>Sign in</ButtonLink>
      <ButtonLink href={SIGN_UP} tone="mint" size="sm">Create account</ButtonLink>
    </>
  );
}

/** The public site's header, page and footer. */
export function SiteFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const links = [
    { href: '/pricing', label: 'Pricing' },
  ];
  return (
    <div className={`op-root ${styles.site}`}>
      <header className={styles.header}>
        <div className={styles.bar}>
          <Link href="/" className={styles.brand}><Mark size={26} /> {publicBrand.name}</Link>
          <nav className={styles.links} aria-label="Site">
            {links.map((link) => (
              <Link key={link.href} href={link.href} className={styles.link} aria-current={pathname === link.href ? 'page' : undefined}>{link.label}</Link>
            ))}
            <a href={publicBrand.supportUrl} className={styles.link} {...external}>Help{newTab}</a>
          </nav>
          <div className={styles.account}>
            <Account wideOnly />
            <span className={styles.menuButton}>
              <Button tone="onDark" size="sm" label={open ? 'Close menu' : 'Open menu'} icon={open ? <X aria-hidden="true" size={18} /> : <Menu aria-hidden="true" size={18} />} aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen((value) => !value)} />
            </span>
          </div>
        </div>
        <nav id="site-menu" className={styles.sheet} data-open={open} aria-label="Site menu">
          {links.map((link) => <Link key={link.href} href={link.href} className={styles.link} onClick={() => setOpen(false)}>{link.label}</Link>)}
          <Link href={SIGN_IN} className={styles.link} onClick={() => setOpen(false)}>Sign in</Link>
          <a href={publicBrand.supportUrl} className={styles.link} {...external}>Help{newTab}</a>
        </nav>
      </header>
      {children}
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <Link href="/" className={styles.brand}><Mark size={24} /> {publicBrand.name}</Link>
            <p>{publicBrand.descriptor}. Real home IPs for every website, ready in minutes.</p>
          </div>
          <div>
            <p className={styles.footerTitle}>Product</p>
            <ul className={styles.footerList}>
              <li><Link href="/pricing">Pricing</Link></li>
              <li><Link href={SIGN_UP}>Create account</Link></li>
              <li><Link href={SIGN_IN}>Sign in</Link></li>
            </ul>
          </div>
          <div>
            <p className={styles.footerTitle}>Help</p>
            <ul className={styles.footerList}>
              <li><a href={publicBrand.supportUrl} {...external}>{publicBrand.supportLabel}{newTab}</a></li>
              <li><a href={publicBrand.announcementUrl} {...external}>{publicBrand.announcementLabel}{newTab}</a></li>
            </ul>
          </div>
          <div>
            <p className={styles.footerTitle}>Legal</p>
            <ul className={styles.footerList}>
              <li><Link href="/privacy-policy">Privacy policy</Link></li>
              <li><Link href="/terms-of-service">Terms of service</Link></li>
            </ul>
          </div>
        </div>
        <p className={styles.legal}>© {new Date().getFullYear()} {publicBrand.name}</p>
      </footer>
    </div>
  );
}
