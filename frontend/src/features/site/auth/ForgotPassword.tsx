'use client';

import { ArrowUpRight } from 'lucide-react';
import { useState } from 'react';
import { publicBrand } from '@/lib/brand';
import { Button, ButtonLink } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import styles from './ForgotPassword.module.css';

/** "Forgot password?" opens a short window that sends the customer to support, who reset passwords. */
export function ForgotPassword() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={styles.link} onClick={() => setOpen(true)}>Forgot password?</button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Forgot your password?"
        description="Our support team can reset it for you."
        footer={(
          <>
            <Button tone="quiet" onClick={() => setOpen(false)}>Close</Button>
            <ButtonLink href={publicBrand.supportUrl} target="_blank" rel="noreferrer" tone="primary">
              {publicBrand.supportLabel}
              <ArrowUpRight aria-hidden="true" size={16} />
              <span className="op-sr"> (opens in a new tab)</span>
            </ButtonLink>
          </>
        )}
      >
        <p className={styles.text}>
          Contact support with the email address you signed up with. Once they reset your password, sign in with the new one and
          change it from your profile.
        </p>
      </Dialog>
    </>
  );
}
