import { BUY_TRAFFIC } from '@/lib/routes';
import { formatTrafficRate, getTrafficPricing, getTrafficRate } from '@/lib/trafficPricing';
import { ButtonLink } from '@/ui/Button';
import { Faq, PAYMENT_QUESTIONS } from './Faq';
import { OrderStrip } from './OrderStrip';
import styles from './site.module.css';

const SIZES = [1, 5, 10, 25, 50, 100];

export function PricingPage() {
  return (
    <main id="main">
      <section className={`${styles.band} ${styles.bandTop}`} aria-labelledby="pricing-title">
        <div className={styles.inner}>
          <h1 id="pricing-title" className={styles.pageTitle}>Pricing</h1>
          <p className={styles.bandText}>One price for every order: {formatTrafficRate(getTrafficRate(1))} per GB. No subscription or minimum commitment. Coupon codes are applied at checkout.</p>
          <OrderStrip tone="light" initial={25} />
        </div>
      </section>
      <section className={styles.band} aria-labelledby="table-title">
        <div className={`${styles.inner} ${styles.split}`}>
          <div className={styles.splitHead}>
            <h2 id="table-title" className={styles.bandTitle}>Order sizes</h2>
            <p className={styles.bandText}>Every size costs the same per GB, and any amount from 1 to 100 GB can be ordered. Prices are in USDT; checkout adds a small unique amount so your payment can be matched automatically.</p>
          </div>
          <table className={styles.rates}>
            <thead><tr><th scope="col">Order</th><th scope="col">Per GB</th><th scope="col">Total</th><th scope="col"><span className="op-sr">Buy</span></th></tr></thead>
            <tbody>
              {SIZES.map((size) => {
                const { rate, total } = getTrafficPricing(size);
                return (
                  <tr key={size}>
                    <th scope="row">{size} GB</th>
                    <td>{formatTrafficRate(rate)}</td>
                    <td>${total.toFixed(2)}</td>
                    <td><ButtonLink href={`${BUY_TRAFFIC}?amountGB=${size}`} size="sm">Buy {size} GB</ButtonLink></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className={`${styles.band} ${styles.bandMuted}`} aria-labelledby="pricing-faq">
        <div className={`${styles.inner} ${styles.split}`}>
          <div className={styles.splitHead}><h2 id="pricing-faq" className={styles.bandTitle}>Billing and payments</h2></div>
          <Faq questions={PAYMENT_QUESTIONS} />
        </div>
      </section>
    </main>
  );
}
