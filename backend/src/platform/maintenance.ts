import type { RequestHandler } from "express";
import type { AppDeps } from "../deps.ts";
import { HttpError } from "../http/errors.ts";

const CACHE_MS = 5_000;

export type MaintenanceState = { websiteMaintenance: boolean; rechargeMaintenance: boolean; updatedAt: Date | null };

/**
 * Reads the maintenance switches with a short cache so every request does not hit the database.
 * Admin routes, sign-in, and status checks stay open so an operator can always turn maintenance off.
 */
export function createMaintenanceGuard(deps: Pick<AppDeps, "db" | "now">) {
  let cached: { state: MaintenanceState; expiresAt: number } | null = null;

  async function read(): Promise<MaintenanceState> {
    const now = deps.now().getTime();
    if (cached && cached.expiresAt > now) return cached.state;
    const settings = await deps.db.platformSettings.findUnique({ where: { id: 1 } });
    const state = {
      websiteMaintenance: settings?.websiteMaintenance ?? false,
      rechargeMaintenance: settings?.rechargeMaintenance ?? false,
      updatedAt: settings?.updatedAt ?? null,
    };
    cached = { state, expiresAt: now + CACHE_MS };
    return state;
  }

  const requireWebsiteAvailable: RequestHandler = async (_request, _response, next) => {
    try {
      if ((await read()).websiteMaintenance) return next(new HttpError(503, "SITE_MAINTENANCE", "The service is under maintenance. Please try again shortly."));
      next();
    } catch (error) { next(error); }
  };

  /** For top-ups and code redemption; the rest of the dashboard keeps working. */
  const requireRechargeAvailable: RequestHandler = async (_request, _response, next) => {
    try {
      const state = await read();
      if (state.websiteMaintenance || state.rechargeMaintenance) return next(new HttpError(503, "RECHARGE_MAINTENANCE", "Recharges are paused for maintenance. Please try again shortly."));
      next();
    } catch (error) { next(error); }
  };

  return { read, invalidate: () => { cached = null; }, requireWebsiteAvailable, requireRechargeAvailable };
}

export type MaintenanceGuard = ReturnType<typeof createMaintenanceGuard>;
