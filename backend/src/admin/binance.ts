import type { Router } from "express";
import { requireAdminNote } from "../http/validation.ts";
import type { AdminContext } from "./routes.ts";

export function registerBinanceRoutes(router: Router, { binance }: AdminContext) {
  const paymentId = (value: unknown) => String(value).slice(0, 64);

  router.get("/settings/binance", async (_request, response) => {
    response.json(await binance.settings.read());
  });

  // Saving new credentials makes two read-only Binance calls to prove the key can read and do nothing else.
  router.put("/settings/binance", async (request, response) => {
    response.json(await binance.settings.update(request.body ?? {}, request.user!.id));
  });

  router.post("/binance-payments/:id/recheck", async (request, response) => {
    await binance.payments.recheck(paymentId(request.params.id), request.user!.id);
    response.json({ success: true });
  });

  router.post("/binance-payments/:id/confirm", async (request, response) => {
    const result = await binance.payments.confirm(paymentId(request.params.id), request.user!.id, request.body?.providerTransactionId, { reason: request.body?.overrideReason });
    // The payment is confirmed either way; 202 says its credit did not finish and the transaction shows why.
    response.status(result.fulfilment === "COMPLETED" ? 200 : 202).json({ success: true, ...result });
  });

  router.post("/binance-payments/:id/reject", async (request, response) => {
    await binance.payments.reject(paymentId(request.params.id), request.user!.id, request.body?.reason);
    response.json({ success: true });
  });

  router.post("/binance-payments/:id/fulfill", async (request, response) => {
    await binance.payments.retryFulfilment(paymentId(request.params.id), request.user!.id, requireAdminNote(request.body));
    response.json({ success: true });
  });

  router.get("/binance-payments/:id/proof", async (request, response) => {
    const image = await binance.payments.proofImage(paymentId(request.params.id));
    response.setHeader("Content-Type", image.mimeType);
    response.setHeader("Content-Disposition", "inline");
    response.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    response.send(image.bytes);
  });
}
