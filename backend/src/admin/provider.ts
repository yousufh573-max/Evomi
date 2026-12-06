import type { Request, Response, Router } from "express";
import { badRequest, HttpError } from "../http/errors.ts";
import { publicSubUser } from "../http/mappers.ts";
import { requireAdminNote } from "../http/validation.ts";
import type { AdminContext } from "./routes.ts";

// Provider writes: provisioning, residential credits, and operator reconciliation of uncertain outcomes.
export function registerProviderRoutes(router: Router, { deps, provider }: AdminContext) {
  const { db } = deps;

  router.post("/users/:id/provision", async (request, response) => {
    const user = await db.user.findUnique({ where: { id: String(request.params.id) } });
    if (!user) throw new HttpError(404, "NOT_FOUND", "User not found.");
    const account = await provider.provisionAccount(user, { actorId: request.user!.id });
    response.json({ success: true, username: account.username });
  });

  router.post("/users/:id/provision/resolve", async (request, response) => {
    const outcome = request.body?.resolution;
    if (outcome !== "LINK_CREATED" && outcome !== "CONFIRM_NOT_CREATED") throw badRequest("Invalid provisioning resolution.", "INVALID_RESOLUTION");
    const userId = String(request.params.id);
    const result = await provider.resolveProvision(userId, outcome, request.user!.id, requireAdminNote(request.body));
    const account = result.status === "APPLIED" ? await db.providerAccount.findUniqueOrThrow({ where: { userId } }) : null;
    response.json({ success: true, retryAllowed: result.status === "NOT_CREATED", subUser: account ? publicSubUser(account) : null });
  });

  // Operator traffic changes: add (credit) or remove (take back), 1 to 100 whole GB, each with its own request key.
  const changeTraffic = (direction: "add" | "remove") => async (request: Request, response: Response) => {
    const userId = String(request.params.id);
    const amountGb = request.body?.amountGB;
    const idempotencyKey = request.body?.idempotencyKey;
    if (!Number.isInteger(amountGb) || amountGb < 1 || amountGb > 100) throw badRequest("Amount must be 1 to 100 whole GB.", "INVALID_AMOUNT");
    // `tx:` keys are reserved for payment fulfilment, so a manual change can never collide with one.
    if (typeof idempotencyKey !== "string" || !/^[a-zA-Z0-9:_-]{8,128}$/u.test(idempotencyKey) || idempotencyKey.startsWith("tx:")) throw badRequest("A valid idempotency key is required.", "INVALID_IDEMPOTENCY_KEY");
    const notes = requireAdminNote(request.body, 1);
    if (!(await db.user.findUnique({ where: { id: userId }, select: { id: true } }))) throw new HttpError(404, "NOT_FOUND", "User not found.");
    const change = direction === "add" ? provider.addResidentialTraffic : provider.removeResidentialTraffic;
    const result = await change(userId, amountGb, idempotencyKey, request.user!.id, notes);
    response.json({ success: true, balance: result.balance });
  };
  router.post("/users/:id/traffic/add", changeTraffic("add"));
  router.post("/users/:id/traffic/remove", changeTraffic("remove"));

  // Balance writes and key resets for review, newest first. `status` narrows the list (e.g. UNKNOWN for open ones).
  router.get("/provider-actions", async (request, response) => {
    const status = request.query.status;
    const statuses = ["PENDING", "UNKNOWN", "APPLIED", "NOT_APPLIED"] as const;
    if (status !== undefined && !statuses.includes(status as typeof statuses[number])) throw badRequest("Invalid status filter.", "INVALID_STATUS");
    const actions = await db.providerAction.findMany({
      where: status === undefined ? {} : { status: status as typeof statuses[number] },
      // evidence is what the reconciliation worker found; it never contains credentials.
      select: {
        id: true, userId: true, kind: true, amountMb: true, balanceBeforeMb: true, balanceMb: true, status: true, checkAttempts: true, nextCheckAt: true,
        evidence: true, transactionId: true, createdAt: true, updatedAt: true,
        user: { select: { email: true, provider: { select: { username: true } } } },
      },
      orderBy: { createdAt: "desc" }, take: 100,
    });
    response.json(actions.map(({ user, ...action }) => ({ ...action, email: user?.email ?? null, username: user?.provider?.username ?? null })));
  });

  router.post("/provider-actions/:id/resolve", async (request, response) => {
    const outcome = request.body?.outcome;
    if (outcome !== "APPLIED" && outcome !== "NOT_APPLIED") throw badRequest("Invalid provider write outcome.", "INVALID_RESOLUTION");
    response.json(await provider.resolveProviderAction(String(request.params.id), outcome, request.user!.id, requireAdminNote(request.body)));
  });
}
