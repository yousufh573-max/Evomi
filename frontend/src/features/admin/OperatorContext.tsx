'use client';

// Shared by every console view: the signed-in operator, what the inspector shows, and one way to handle errors.
import { createContext, useContext } from 'react';
import type { Operator, Tx } from '@/lib/adminApi';

export type Inspected = { kind: 'customer'; userId: string } | { kind: 'payment'; tx: Tx };

export interface OperatorTools {
  operator: Operator;
  /** Opens a customer or a payment in the inspector; `fromHere` keeps the current one for "Back". */
  inspect(target: Inspected, fromHere?: boolean): void;
  closeInspector(): void;
  /** True while the inspector is docked beside the view, which then has less room. */
  inspecting: boolean;
  /** Bumped after any change that other views or the rail counts should reload for. */
  revision: number;
  changed(): void;
  /**
   * Returns the message to show for a failed request. When the session is gone it also ends the console session,
   * so callers never need to check for that themselves.
   */
  failure(error: unknown, fallback: string): string;
  signOut(): Promise<void>;
}

export const OperatorContext = createContext<OperatorTools | null>(null);

export function useOperator(): OperatorTools {
  const tools = useContext(OperatorContext);
  if (!tools) throw new Error('useOperator needs the operator console above it');
  return tools;
}
