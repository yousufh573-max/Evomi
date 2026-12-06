import type { Router } from "express";
import { badRequest, HttpError } from "../http/errors.ts";
import { publicAdminTransaction, transactionStatusFromPublic } from "../http/mappers.ts";
import { paginationMeta, parsePagination, requireAdminNote } from "../http/validation.ts";
import { CORRECTION_TARGETS, PROVIDER_OUTCOMES } from "../billing/corrections.ts";
import type { AdminContext } from "./routes.ts";

/** What an operator sees with every payment: who paid, provider writes, the code or Binance record. */
export const ADMIN_TRANSACTION_INCLUDE = {
  user: { select: { id: true, email: true, fullName: true } },
  providerActions: { orderBy: { createdAt: "desc" as const } },
  cdkCode: { select: { id: true, status: true, expiresAt: true } },
  binancePayment: true,
};

/** A Binance order is settled by its payment's review, which also handles its coupon and amount. */
function refuseBinance(method: string) {
  if (method === "BINANCE_PAY") throw new HttpError(409, "USE_BINANCE_REVIEW", "Binance orders are confirmed, rejected, or retried from the payment review.");
}

function optionalNote(body: unknown) {
  const notes = (body as { adminNotes?: unknown } | null)?.adminNotes;
  if (notes === undefined || notes === null || notes === "") return "";
  if (typeof notes !== "string" || notes.length > 1000) throw badRequest("Admin notes must be at most 1000 characters.", "INVALID_ADMIN_NOTE");
  return notes.trim();
}

export function registerTransactionRoutes(router: Router, { deps, fulfilment, corrections }: AdminContext) {
  const { db } = deps;
  const load = (id: string) => db.transaction.findUnique({ where: { id }, include: ADMIN_TRANSACTION_INCLUDE });
  const respond = async (id: string) => {
    const transaction = await load(id);
    return { success: true, transaction: transaction ? publicAdminTransaction(transaction) : null };
  };

  router.get("/transactions", async (request, response) => {
    const { page, limit, skip } = parsePagination(request.query);
    const where: { status?: ReturnType<typeof transactionStatusFromPublic> & string; id?: string } = {};
    if (request.query.status !== undefined && request.query.status !== "all") {
      const status = transactionStatusFromPublic(request.query.status);
      if (!status) throw badRequest("Unknown transaction status.", "INVALID_STATUS");
      where.status = status;
    }
    if (typeof request.query.transactionId === "string" && request.query.transactionId.trim()) where.id = request.query.transactionId.trim().slice(0, 64);
    const [total, transactions] = await Promise.all([
      db.transaction.count({ where }),
      db.transaction.findMany({ where, include: ADMIN_TRANSACTION_INCLUDE, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], skip, take: limit }),
    ]);
    response.json({ transactions: transactions.map(publicAdminTransaction), pagination: paginationMeta(page, limit, total) });
  });

  // Approvals and retries are audited whether they succeed or not; a failed attempt is still an operator action.
  async function audited(action: string, actorId: string, transactionId: string, notes: string, run: () => Promise<unknown>) {
    let outcome = "SUCCESS";
    try {
      await run();
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      outcome = typeof code === "string" ? code : "ERROR";
      throw error;
    } finally {
      await db.auditLog.create({ data: { userId: actorId, action, metadata: { transactionId, notes, outcome } } });
    }
  }

  router.post("/transactions/:id/approve", async (request, response) => {
    const id = String(request.params.id);
    const notes = optionalNote(request.body);
    const transaction = await load(id);
    if (!transaction) throw new HttpError(404, "NOT_FOUND", "Transaction not found.");
    refuseBinance(transaction.method);
    await audited("TRANSACTION_APPROVED", request.user!.id, id, notes, () => fulfilment.fulfil(id, { from: ["PENDING"], provisionIfNeeded: true, actorId: request.user!.id, notes }));
    response.json(await respond(id));
  });

  router.post("/transactions/:id/reject", async (request, response) => {
    const id = String(request.params.id);
    const notes = requireAdminNote(request.body, 1);
    const transaction = await load(id);
    if (!transaction) throw new HttpError(404, "NOT_FOUND", "Transaction not found.");
    if (transaction.method === "CDK") throw new HttpError(409, "USE_CDK_RESOLVE", "A redeemed code is settled from the code list, not rejected.");
    refuseBinance(transaction.method);
    const credited = await db.providerAction.count({ where: { transactionId: id, status: { in: ["PENDING", "UNKNOWN", "APPLIED"] } } });
    if (credited > 0) throw new HttpError(409, "PROVIDER_WRITE_EXISTS", "Traffic was sent for this transaction; correct its status instead.");
    const updated = await db.transaction.updateMany({ where: { id, status: { in: ["PENDING", "FAILED"] } }, data: { status: "REJECTED", adminNotes: notes } });
    if (updated.count !== 1) throw new HttpError(409, "TRANSACTION_CHANGED", "Only waiting or failed transactions can be rejected.");
    await db.auditLog.create({ data: { userId: request.user!.id, action: "TRANSACTION_REJECTED", metadata: { transactionId: id, notes } } });
    response.json(await respond(id));
  });

  router.post("/transactions/:id/provider-retry", async (request, response) => {
    const id = String(request.params.id);
    const notes = requireAdminNote(request.body);
    const transaction = await load(id);
    if (!transaction) throw new HttpError(404, "NOT_FOUND", "Transaction not found.");
    refuseBinance(transaction.method);
    await audited("TRANSACTION_PROVIDER_RETRIED", request.user!.id, id, notes, () => fulfilment.fulfil(id, { from: ["FAILED"], provisionIfNeeded: true, actorId: request.user!.id, notes }));
    response.json(await respond(id));
  });

  // The rules live in billing/corrections.ts so code redemptions are corrected the same way.
  router.post("/transactions/:id/status", async (request, response) => {
    const id = String(request.params.id);
    const target = request.body?.status;
    const providerOutcome = request.body?.providerOutcome;
    if (typeof target !== "string" || !CORRECTION_TARGETS.has(target)) throw badRequest("Status must be completed, failed, rejected, or cancelled.", "INVALID_STATUS");
    if (typeof providerOutcome !== "string" || !PROVIDER_OUTCOMES.has(providerOutcome)) throw badRequest("Provider outcome must be UNCHANGED, APPLIED, or NOT_APPLIED.", "INVALID_PROVIDER_OUTCOME");
    const notes = requireAdminNote(request.body);
    const actorId = request.user!.id;
    const { from } = await corrections.correctTransaction({ id, target, providerOutcome, actorId, notes });
    await db.auditLog.create({ data: { userId: actorId, action: "TRANSACTION_STATUS_CORRECTED", metadata: { transactionId: id, from, target, providerOutcome, notes } } });
    response.json(await respond(id));
  });

  router.get("/auth-activity", async (request, response) => {
    const { page, limit, skip } = parsePagination(request.query);
    const where = typeof request.query.userId === "string" && request.query.userId ? { userId: request.query.userId.slice(0, 64) } : {};
    const [total, activity] = await Promise.all([
      db.authActivity.count({ where }),
      db.authActivity.findMany({ where, include: { user: { select: { id: true, email: true, fullName: true } } }, orderBy: { createdAt: "desc" }, skip, take: limit }),
    ]);
    response.json({
      activity: activity.map((entry) => ({
        id: entry.id, userId: entry.userId, emailFingerprint: entry.emailFingerprint, event: entry.event, outcome: entry.outcome, surface: entry.surface,
        ipAddress: entry.ipAddress, userAgent: entry.userAgent, timezone: entry.timezone, createdAt: entry.createdAt.toISOString(),
        user: entry.user ? { id: entry.user.id, email: entry.user.email, fullName: entry.user.fullName ?? "" } : null,
      })),
      pagination: paginationMeta(page, limit, total),
    });
  });
}
