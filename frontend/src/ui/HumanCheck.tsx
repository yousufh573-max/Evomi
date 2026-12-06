'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  ChallengeController, HUMAN_CHECK_OFF, HUMAN_CHECK_OFF_TOKEN, HumanCheckError, type HumanCheckAction, type HumanCheckStatus,
} from '@/lib/humanCheck';
import { Button } from './Button';
import styles from './HumanCheck.module.css';

export interface HumanCheckHandle {
  /** Resolves a single-use token, waiting for the challenge if it is still running. */
  verify(): Promise<string>;
  /** Discards the used token and starts a fresh challenge. */
  reset(): void;
}

/** The Cloudflare Turnstile box for one protected action. Renders nothing while the check is switched off. */
export const HumanCheck = forwardRef<HumanCheckHandle, { action: HumanCheckAction; onReadyChange?(ready: boolean): void }>(
  function HumanCheck({ action, onReadyChange }, ref) {
    const box = useRef<HTMLDivElement>(null);
    const controller = useRef<ChallengeController | null>(null);
    const readyCallback = useRef(onReadyChange);
    const [status, setStatus] = useState<HumanCheckStatus>('loading');

    useEffect(() => {
      readyCallback.current = onReadyChange;
    }, [onReadyChange]);

    useImperativeHandle(ref, () => ({
      verify: () => {
        if (HUMAN_CHECK_OFF) return Promise.resolve(HUMAN_CHECK_OFF_TOKEN);
        return controller.current?.verify() ?? Promise.reject(new HumanCheckError('not_ready'));
      },
      reset: () => {
        if (!HUMAN_CHECK_OFF) controller.current?.reset();
      },
    }), []);

    useEffect(() => {
      if (HUMAN_CHECK_OFF) {
        readyCallback.current?.(true);
        return;
      }
      if (!box.current) return;
      const instance = new ChallengeController(box.current, action, setStatus, (ready) => readyCallback.current?.(ready));
      controller.current = instance;
      instance.start();
      return () => {
        instance.dispose();
        controller.current = null;
      };
    }, [action]);

    if (HUMAN_CHECK_OFF) return null;
    return (
      <div className={styles.wrap} role="group" aria-label="Human check">
        <div ref={box} className={styles.widget} />
        {status === 'loading' ? <p className={styles.status} role="status">Loading the human check…</p> : null}
        {status === 'error' ? (
          <div className={styles.problem} role="status">
            <span>The human check could not load. Reload the page to get a fresh one.</span>
            <Button size="sm" onClick={() => window.location.reload()}>Reload page</Button>
          </div>
        ) : null}
      </div>
    );
  },
);
