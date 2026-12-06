import type { Router } from "express";
import { parsePagination } from "../http/validation.ts";
import type { AdminContext } from "./routes.ts";

export function registerCouponRoutes(router: Router, { coupons }: AdminContext) {
  router.get("/coupons", async (request, response) => {
    const pagination = parsePagination(request.query);
    const search = typeof request.query.search === "string" ? request.query.search : undefined;
    response.json(await coupons.list({ ...pagination, search }));
  });

  router.post("/coupons", async (request, response) => {
    response.status(201).json({ coupon: await coupons.create(request.user!.id, request.body) });
  });

  router.patch("/coupons/:id", async (request, response) => {
    response.json({ coupon: await coupons.update(String(request.params.id), request.user!.id, request.body) });
  });

  router.get("/coupons/:id/usages", async (request, response) => {
    response.json(await coupons.usages(String(request.params.id), parsePagination(request.query)));
  });
}
