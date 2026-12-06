import type { Router } from "express";
import { requireAdminNote } from "../http/validation.ts";
import type { AdminContext } from "./routes.ts";

// Plaintext codes leave the server only from batch creation, reveal, and export, each audited.
// Every API response is already sent with Cache-Control: no-store.
export function registerCdkRoutes(router: Router, { cdks }: AdminContext) {
  router.get("/cdks", async (request, response) => {
    response.json(await cdks.listCodes(request.query));
  });

  router.post("/cdk-batches", async (request, response) => {
    response.status(201).json(await cdks.createBatch(request.user!.id, request.body));
  });

  router.get("/cdk-batches", async (request, response) => {
    response.json(await cdks.listBatches(request.query.search));
  });

  router.post("/cdks/:id/reveal", async (request, response) => {
    response.json(await cdks.reveal(String(request.params.id), request.user!.id));
  });

  router.post("/cdk-batches/:id/export", async (request, response) => {
    response.json(await cdks.exportBatch(String(request.params.id), request.user!.id));
  });

  router.post("/cdks/:id/disable", async (request, response) => {
    response.json(await cdks.disableCode(String(request.params.id), request.user!.id));
  });

  router.post("/cdk-batches/:id/disable", async (request, response) => {
    response.json(await cdks.disableBatch(String(request.params.id), request.user!.id));
  });

  router.post("/cdks/:id/resolve", async (request, response) => {
    const notes = requireAdminNote(request.body);
    response.json(await cdks.resolve(String(request.params.id), request.user!.id, request.body?.resolution, notes));
  });
}
