import { Router } from "express";
import type { AppDeps } from "../deps.ts";
import { createRequireAuth } from "../auth/session.ts";
import { forbidden } from "../http/errors.ts";
import type { MaintenanceGuard } from "../platform/maintenance.ts";
import { createCorrections, type Corrections } from "../billing/corrections.ts";
import { createCouponService, type CouponService } from "../billing/coupons.ts";
import { createCdkService, type CdkService } from "../billing/cdks.ts";
import { createFulfilment, type Fulfilment } from "../billing/fulfilment.ts";
import { createBinance } from "../billing/binance-payments.ts";
import { createProviderService, type ProviderService } from "../provider/service.ts";
import { registerUserRoutes } from "./users.ts";
import { registerProviderRoutes } from "./provider.ts";
import { registerSettingsRoutes } from "./settings.ts";
import { registerLogRoutes } from "./logs.ts";
import { registerTransactionRoutes } from "./transactions.ts";
import { registerCouponRoutes } from "./coupons.ts";
import { registerCdkRoutes } from "./cdks.ts";
import { registerBinanceRoutes } from "./binance.ts";
import { registerExportRoutes } from "./exports.ts";

export type AdminContext = {
  deps: AppDeps; provider: ProviderService; fulfilment: Fulfilment; corrections: Corrections;
  coupons: CouponService; cdks: CdkService; maintenance: MaintenanceGuard;
  binance: ReturnType<typeof createBinance>;
};

/** Every admin route requires a live session with the ADMIN role. */
export function createAdminRoutes(deps: AppDeps, maintenance: MaintenanceGuard) {
  const router = Router();
  router.use(createRequireAuth(deps), (request, _response, next) => request.user?.role === "ADMIN" ? next() : next(forbidden()));
  const provider = createProviderService(deps);
  const fulfilment = createFulfilment(deps, provider);
  const corrections = createCorrections(deps, provider);
  const context: AdminContext = {
    deps, provider, fulfilment, corrections, maintenance,
    coupons: createCouponService(deps), cdks: createCdkService(deps, fulfilment, corrections),
    binance: createBinance(deps, fulfilment),
  };
  registerUserRoutes(router, context);
  registerProviderRoutes(router, context);
  registerTransactionRoutes(router, context);
  registerCouponRoutes(router, context);
  registerCdkRoutes(router, context);
  registerBinanceRoutes(router, context);
  registerExportRoutes(router, context);
  registerSettingsRoutes(router, context);
  registerLogRoutes(router);
  return router;
}
