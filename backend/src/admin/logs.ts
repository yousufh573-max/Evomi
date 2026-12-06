import type { Router } from "express";
import { badRequest } from "../http/errors.ts";
import { logDates, logEntries } from "../logger.ts";

export function registerLogRoutes(router: Router) {
  router.get("/logs/dates", (_request, response) => response.json({ dates: logDates() }));
  router.get("/logs", (request, response) => {
    const date = typeof request.query.date === "string" ? request.query.date : "";
    const level = request.query.level;
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(date) || (level !== undefined && level !== "warn" && level !== "error")) throw badRequest("Invalid log filter.");
    response.json({ date, level: level ?? "all", entries: logEntries(date, level as "warn" | "error" | undefined) });
  });
}
