import { ArrowUpRight } from 'lucide-react';
import { publicBrand } from '@/lib/brand';
import { ButtonLink } from '@/ui/Button';
import styles from './proxies.module.css';

/** A strip across the top of the Proxies page that points customers to support, lined up with the page content. */
export function SupportBar() {
  return (
    <aside className={styles.supportBar} aria-label="Support">
      <div className={styles.supportInner}>
        <p>Need help? Contact our support team about your account, recharge codes or orders.</p>
        <ButtonLink href={publicBrand.supportUrl} target="_blank" rel="noreferrer" tone="mint" size="sm" className={styles.supportButton}>
          {publicBrand.supportLabel}
          <ArrowUpRight aria-hidden="true" size={16} />
          <span className="op-sr"> (opens in a new tab)</span>
        </ButtonLink>
      </div>
    </aside>
  );
}
