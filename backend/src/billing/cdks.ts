import type { AppDeps } from "../deps.ts";
import { createCdkAdmin } from "./cdk-admin.ts";
import { cdkKeys } from "./cdk-codes.ts";
import { createCdkRedemption } from "./cdk-redemption.ts";
import type { Corrections } from "./corrections.ts";
import type { Fulfilment } from "./fulfilment.ts";

// Recharge codes: operator management (cdk-admin.ts) and customer redemption (cdk-redemption.ts), sharing one set of
// purpose keys derived from PROXY_KEY_ENCRYPTION_KEY.

export { QUEUED_REDEMPTION_MS, redemptionView, startCdkRecovery, type CdkRedemptionView } from "./cdk-redemption.ts";

export function createCdkService(deps: AppDeps, fulfilment: Fulfilment, corrections: Corrections) {
  let cachedKeys: ReturnType<typeof cdkKeys> | null = null;
  const keys = () => (cachedKeys ??= cdkKeys(deps.config.proxyKeyEncryptionKey));
  return { ...createCdkAdmin(deps, corrections, keys), ...createCdkRedemption(deps, fulfilment, keys) };
}

export type CdkService = ReturnType<typeof createCdkService>;
