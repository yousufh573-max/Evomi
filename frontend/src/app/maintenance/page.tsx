import { ExternalLink, RefreshCw } from 'lucide-react';
import type { Metadata } from 'next';
import { publicBrand } from '@/lib/brand';
import { ButtonLink } from '@/ui/Button';
import Mark from '@/ui/Mark';
import { StatusPoll } from './StatusPoll';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Paused for maintenance',
  description: `${publicBrand.name} is paused for maintenance and will be back shortly.`,
  robots: { index: false, follow: false },
};

const newTab = <span className="op-sr"> (opens in a new tab)</span>;

export default function MaintenancePage() {
  return (
    <main className={`op-root ${styles.page}`}>
      <StatusPoll />
      <div className={styles.inner}>
        <span className={styles.brand}><Mark size={28} /> {publicBrand.name}</span>
        <h1 className={styles.title}>The site is paused for maintenance.</h1>
        <p className={styles.text}>
          We are working on {publicBrand.name} and will open it again shortly. Your account and traffic balance are not affected.
        </p>
        <p className={styles.text}>
          This page checks every 30 seconds and takes you back as soon as the site is open.
        </p>
        <div className={styles.actions}>
          <ButtonLink href="/" tone="mint" icon={<RefreshCw aria-hidden="true" size={16} />}>Check again</ButtonLink>
          <ButtonLink href={publicBrand.announcementUrl} target="_blank" rel="noreferrer" tone="onDark" icon={<ExternalLink aria-hidden="true" size={16} />}>
            {publicBrand.announcementLabel}{newTab}
          </ButtonLink>
        </div>
        <p className={styles.help}>
          Need something urgently? <a href={publicBrand.supportUrl} target="_blank" rel="noreferrer">{publicBrand.supportLabel}{newTab}</a>
        </p>
      </div>
    </main>
  );
}
