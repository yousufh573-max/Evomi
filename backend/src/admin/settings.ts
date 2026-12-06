import type { Router } from "express";
import { badRequest } from "../http/errors.ts";
import type { AdminContext } from "./routes.ts";

export function registerSettingsRoutes(router: Router, { deps, maintenance }: AdminContext) {
  const { db } = deps;

  router.get("/settings/maintenance", async (_request, response) => {
    const state = await maintenance.read();
    response.json({ websiteMaintenance: state.websiteMaintenance, rechargeMaintenance: state.rechargeMaintenance, updatedAt: state.updatedAt?.toISOString() ?? null });
  });

  router.put("/settings/maintenance", async (request, response) => {
    const websiteMaintenance = request.body?.websiteMaintenance;
    const rechargeMaintenance = request.body?.rechargeMaintenance;
    if (typeof websiteMaintenance !== "boolean" || typeof rechargeMaintenance !== "boolean") throw badRequest("Maintenance values must be booleans.");
    const settings = await db.platformSettings.upsert({ where: { id: 1 }, create: { id: 1, websiteMaintenance, rechargeMaintenance }, update: { websiteMaintenance, rechargeMaintenance } });
    // Takes effect on the next request rather than after the cache expires.
    maintenance.invalidate();
    await db.auditLog.create({ data: { userId: request.user!.id, action: "MAINTENANCE_UPDATED", metadata: { websiteMaintenance, rechargeMaintenance } } });
    response.json({ websiteMaintenance, rechargeMaintenance, updatedAt: settings.updatedAt.toISOString() });
  });
}
