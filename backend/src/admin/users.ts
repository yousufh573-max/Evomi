import type { Router } from "express";
import { hashPassword } from "../auth/password-hash.ts";
import { badRequest, HttpError } from "../http/errors.ts";
import { providerActionNote, PUBLIC_ACCOUNT_SELECT, publicAdminTransaction, publicSubUser, publicTransaction } from "../http/mappers.ts";
import { ADMIN_TRANSACTION_INCLUDE } from "./transactions.ts";
import { createOverview } from "./overview.ts";
import { paginationMeta, parsePagination } from "../http/validation.ts";
import type { AdminContext } from "./routes.ts";

type UserWithAccount = {
  id: string; email: string; fullName: string | null; createdAt: Date;
  provider: Parameters<typeof publicSubUser>[0] | null;
  _count?: { transactions: number };
};

function summary(user: UserWithAccount) {
  return {
    id: user.id, email: user.email, fullName: user.fullName ?? "", createdAt: user.createdAt.toISOString(),
    subUser: user.provider ? publicSubUser(user.provider) : null,
    transactionCount: user._count?.transactions ?? 0,
  };
}

/** The admin console's view of the latest key reset. */
function keyResetState(action: { id: string; status: string; updatedAt: Date; nextCheckAt: Date | null } | undefined) {
  if (!action) return null;
  const status = ({ PENDING: "PENDING", UNKNOWN: "UNCERTAIN", APPLIED: "SUCCESS", NOT_APPLIED: "FAILED" } as const)[action.status as "PENDING"];
  return { providerActionId: action.id, status, updatedAt: action.updatedAt.toISOString(), retryAfter: action.nextCheckAt?.toISOString() ?? null };
}

export function registerUserRoutes(router: Router, { deps, provider }: AdminContext) {
  const { db } = deps;

  const overview = createOverview(deps);

  router.get("/overview", async (_request, response) => {
    const [totals, recentTransactions, balance] = await Promise.all([
      overview.totals(),
      db.transaction.findMany({ include: ADMIN_TRANSACTION_INCLUDE, orderBy: { createdAt: "desc" }, take: 10 }),
      overview.resellerBalance(),
    ]);
    response.json({ totals, resellerBalance: balance, recentTransactions: recentTransactions.map(publicAdminTransaction) });
  });

  router.get("/users", async (request, response) => {
    const { page, limit, skip } = parsePagination(request.query);
    const search = typeof request.query.search === "string" ? request.query.search.trim().slice(0, 100) : "";
    const where = search ? { OR: [{ email: { contains: search, mode: "insensitive" as const } }, { fullName: { contains: search, mode: "insensitive" as const } }] } : {};
    const [total, users] = await Promise.all([
      db.user.count({ where }),
      db.user.findMany({ where, include: { provider: { select: PUBLIC_ACCOUNT_SELECT }, _count: { select: { transactions: true } } }, orderBy: { createdAt: "desc" }, skip, take: limit }),
    ]);
    response.json({ users: users.map(summary), pagination: paginationMeta(page, limit, total) });
  });

  router.get("/users/:id", async (request, response) => {
    const user = await db.user.findUnique({
      where: { id: String(request.params.id) },
      include: {
        provider: { select: PUBLIC_ACCOUNT_SELECT }, provisionAttempt: true, transactions: { orderBy: { createdAt: "desc" }, take: 50 }, _count: { select: { transactions: true } },
        providerActions: { where: { kind: "KEY_RESET" }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    if (!user) throw new HttpError(404, "NOT_FOUND", "User not found.");
    response.json({
      ...summary(user),
      updatedAt: user.updatedAt.toISOString(),
      provisioningAction: user.provisionAttempt
        ? {
          id: user.id, action: "PROVISION", status: user.provisionAttempt.status, evidence: user.provisionAttempt.evidence ?? null,
          errorMessage: providerActionNote(user.provisionAttempt.status, !user.provisionAttempt.nextCheckAt),
          createdAt: user.provisionAttempt.createdAt.toISOString(), updatedAt: user.provisionAttempt.updatedAt.toISOString(),
        }
        : null,
      proxyPasswordReset: keyResetState(user.providerActions[0]),
      transactions: user.transactions.map(publicTransaction),
    });
  });

  // A customer's sign-in password. Every session ends, so the old password stops working at once.
  router.post("/users/:id/password/reset", async (request, response) => {
    const id = String(request.params.id).slice(0, 64);
    const password = request.body?.password;
    if (typeof password !== "string" || password.length < 8 || password.length > 128) throw badRequest("Password must be 8 to 128 characters.", "INVALID_PASSWORD");
    const user = await db.user.findUnique({ where: { id } });
    if (!user) throw new HttpError(404, "NOT_FOUND", "User not found.");
    // Administrator passwords change only through the bootstrap path, never from the console.
    if (user.role !== "USER") throw new HttpError(403, "CUSTOMER_ONLY", "Only customer passwords can be reset here.");
    const passwordHash = await hashPassword(password);
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { passwordHash, tokenVersion: { increment: 1 } } });
      await tx.session.deleteMany({ where: { userId: id } });
      await tx.auditLog.create({ data: { userId: request.user!.id, action: "USER_PASSWORD_RESET", metadata: { targetUserId: id } } });
    });
    response.json({ success: true });
  });

  // The proxy key is shown once in the response and never logged or audited.
  router.post("/users/:id/credentials/password/reset", async (request, response) => {
    const id = String(request.params.id).slice(0, 64);
    if (!(await db.user.findUnique({ where: { id } }))) throw new HttpError(404, "NOT_FOUND", "User not found.");
    sendKeyReset(response, await provider.resetProxyKey(id, request.body?.requestId, request.user!.id));
  });

  router.post("/users/:id/credentials/password/reset/:actionId/reconcile", async (request, response) => {
    sendKeyReset(response, await provider.reconcileKeyReset(String(request.params.id).slice(0, 64), String(request.params.actionId).slice(0, 64), request.user!.id));
  });
}

type KeyResetResult = Awaited<ReturnType<AdminContext["provider"]["resetProxyKey"]>>;

function sendKeyReset(response: import("express").Response, result: KeyResetResult) {
  if (result.status === "UNCERTAIN") {
    response.status(202).json({ success: false, status: "UNCERTAIN", providerActionId: result.actionId, retryAfter: result.retryAfter.toISOString() });
    return;
  }
  response.json({
    success: true, status: "SUCCESS", providerActionId: result.actionId, resetAt: result.resetAt.toISOString(),
    credentials: { username: result.username, password: result.password },
  });
}
