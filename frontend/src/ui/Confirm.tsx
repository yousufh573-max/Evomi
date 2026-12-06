'use client';

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';

export interface ConfirmRequest {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
}

type Ask = (request: ConfirmRequest) => Promise<boolean>;
const ConfirmContext = createContext<Ask | null>(null);

/** Hosts one confirmation dialog for the whole app; `useConfirm()` asks a question and resolves true or false. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const answer = useRef<((value: boolean) => void) | null>(null);

  const ask = useCallback<Ask>((next) => {
    answer.current?.(false);
    setRequest(next);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
    });
  }, []);

  const settle = (value: boolean) => {
    answer.current?.(value);
    answer.current = null;
    setRequest(null);
  };

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      <Dialog
        open={request !== null}
        onClose={() => settle(false)}
        role="alertdialog"
        title={request?.title ?? ''}
        footer={(
          <>
            <Button tone="secondary" onClick={() => settle(false)}>{request?.cancelLabel ?? 'Go back'}</Button>
            <Button tone={request?.danger ? 'danger' : 'primary'} onClick={() => settle(true)}>{request?.confirmLabel}</Button>
          </>
        )}
      >
        <div>{request?.message}</div>
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): Ask {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error('useConfirm needs a ConfirmProvider above it');
  return ask;
}
