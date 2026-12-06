import type { Metadata } from 'next';
import Link from 'next/link';
import { publicBrand } from '@/lib/brand';
import { ButtonLink } from '@/ui/Button';
import Mark from '@/ui/Mark';
import styles from './status-page.module.css';

export const metadata: Metadata = {
  title: 'Page not found',
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <main className={`op-root ${styles.page}`}>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand}><Mark size={28} /> {publicBrand.name}</Link>
        <p className={styles.code} aria-hidden="true">404</p>
        <h1 className={styles.title}>There is no page at this address.</h1>
        <p className={styles.text}>The link may be mistyped, or the page has moved. Start again from the home page, or go straight to prices.</p>
        <div className={styles.actions}>
          <ButtonLink href="/" tone="primary">Go to the home page</ButtonLink>
          <ButtonLink href="/pricing" tone="secondary">See pricing</ButtonLink>
        </div>
      </div>
    </main>
  );
}
