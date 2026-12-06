import type { Prisma } from "@prisma/client";
import type { AppDeps } from "../deps.ts";
import { badRequest, HttpError } from "../http/errors.ts";
import { transactionStatus } from "../http/mappers.ts";
import { MAX_FUTURE_MS, paginationMeta, parseIsoDate, parsePagination } from "../http/validation.ts";
import { logFailure } from "../logger.ts";
import { STALE_PENDING_MS } from "../provider/reconciliation-policy.ts";
import {
  cdkDisplayStatus, cdkKeys, cdkLookup, cdkSuffix, CLAIMED_STATUS_FILTER, decryptCdkCode, encryptCdkCode, formatCdkCode,
  generateCdkCode, isValidCdkCode, maskCdkCode, normalizeCdkCode, type CdkDisplayStatus,
} from "./cdk-codes.ts";
import type { Corrections } from "./corrections.ts";
import { failureReason } from "./failures.ts";
import { AUTOMATIC_RETRIES, MAX_AUTOMATIC_ATTEMPTS, willRetry } from "./retry-policy.ts";

// Recharge-code management for operators: batches are generated, listed, revealed, exported, disabled, and a
// redeemed code stuck in review is settled with the transaction-correction rules. Codes are stored encrypted with an
// HMAC lookup; revealing and exporting are audited every time.

const MAX_BATCH_QUANTITY = 100;
const MAX_CODE_GB = 100;
const RETRYABLE_CATEGORIES = AUTOMATIC_RETRIES.CDK;
const DISPLAY_FILTERS = new Set(["ACTIVE", "EXPIRED", "DISABLED", "PROCESSING", "RESOLVING", "REDEEMED", "REVIEW_REQUIRED"]);

function providerStatus(action: { status: string; updatedAt: Date } | undefined, now: Date) {
  if (!action) return null;
  // A fresh PENDING write may still be on its way; an old one was interrupted and can be settled.
  if (action.status === "PENDING") return now.getTime() - action.updatedAt.getTime() < STALE_PENDING_MS ? "PENDING" : "UNKNOWN";
  return ({ UNKNOWN: "UNKNOWN", APPLIED: "SUCCESS", NOT_APPLIED: "FAILED" } as Record<string, string>)[action.status] ?? action.status;
}

function parseBatchBody(body: unknown, now: Date) {
  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const { quantity, amountGB } = input;
  if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_BATCH_QUANTITY) throw badRequest(`quantity must be a whole number from 1 to ${MAX_BATCH_QUANTITY}.`, "INVALID_BATCH");
  if (typeof amountGB !== "number" || !Number.isInteger(amountGB) || amountGB < 1 || amountGB > MAX_CODE_GB) throw badRequest(`amountGB must be a whole number from 1 to ${MAX_CODE_GB}.`, "INVALID_BATCH");
  let label: string | null = null;
  if (input.label !== undefined && input.label !== null) {
    if (typeof input.label !== "string" || input.label.trim().length > 120) throw badRequest("label must be at most 120 characters.", "INVALID_BATCH");
    label = input.label.trim() || null;
  }
  let expiresAt: Date | null = null;
  if (input.expiresAt !== undefined && input.expiresAt !== null && input.expiresAt !== "") {
    expiresAt = parseIsoDate(input.expiresAt, "expiresAt", "INVALID_BATCH");
    if (expiresAt <= now) throw badRequest("expiresAt must be in the future.", "INVALID_BATCH");
    if (expiresAt.getTime() > now.getTime() + MAX_FUTURE_MS) throw badRequest("expiresAt must be within five years.", "INVALID_BATCH");
  }
  return { quantity, amountGb: amountGB, label, expiresAt };
}

export function createCdkAdmin(deps: AppDeps, corrections: Corrections, keys: () => ReturnType<typeof cdkKeys>) {
  const { db } = deps;

  function decrypt(stored: string) {
    try {
      return decryptCdkCode(stored, keys());
    } catch (error) {
      logFailure("cdk", "CDK_DECRYPT_FAILED", error);
      throw new HttpError(500, "CDK_UNREADABLE", "A stored code could not be decrypted.");
    }
  }

  async function capacityWarning(totalGb: number) {
    try {
      const mb = (await deps.evomi.getAccount()).data.products.residential?.balance;
      if (typeof mb !== "number" || !Number.isFinite(mb)) return "The reseller balance could not be read. Make sure it covers these codes.";
      return mb < totalGb * 1000 ? `The reseller balance (${(mb / 1000).toFixed(1)} GB) is below this batch's total of ${totalGb} GB.` : null;
    } catch {
      return "The reseller balance could not be read. Make sure it covers these codes.";
    }
  }

  async function createBatch(actorId: string, body: unknown) {
    const input = parseBatchBody(body, deps.now());
    const normalized = new Set<string>();
    while (normalized.size < input.quantity) normalized.add(normalizeCdkCode(generateCdkCode(input.amountGb)));
    const k = keys();
    const batch = await db.$transaction(async (tx) => {
      const created = await tx.cdkBatch.create({ data: { amountGb: input.amountGb, label: input.label, expiresAt: input.expiresAt, createdById: actorId } });
      await tx.cdkCode.createMany({ data: [...normalized].map((code) => ({
        batchId: created.id, codeEncrypted: encryptCdkCode(code, k), codeLookup: cdkLookup(code, k), codeSuffix: cdkSuffix(code), expiresAt: input.expiresAt,
      })) });
      await tx.auditLog.create({ data: { userId: actorId, action: "CDK_BATCH_CREATED", metadata: { batchId: created.id, quantity: input.quantity, amountGb: input.amountGb } } });
      return created;
    });
    return {
      batch: { id: batch.id, label: batch.label, amountGB: batch.amountGb, expiresAt: batch.expiresAt?.toISOString() ?? null },
      codes: [...normalized].map(formatCdkCode),
      capacityWarning: await capacityWarning(input.quantity * input.amountGb),
    };
  }

  function statusWhere(status: string, now: Date): Prisma.CdkCodeWhereInput {
    if (status === "ACTIVE") return { status: "ACTIVE", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
    if (status === "EXPIRED") return { status: "ACTIVE", expiresAt: { lte: now } };
    if (status === "DISABLED") return { status: "DISABLED" };
    const statuses = CLAIMED_STATUS_FILTER[status as keyof typeof CLAIMED_STATUS_FILTER];
    return { status: "CLAIMED", transaction: { status: { in: [...statuses] } } };
  }

  function searchWhere(raw: string): Prisma.CdkCodeWhereInput {
    const search = raw.trim().slice(0, 120);
    const normalized = normalizeCdkCode(search);
    const options: Prisma.CdkCodeWhereInput[] = [
      { id: search }, { batchId: search }, { transactionId: search },
      { batch: { label: { contains: search, mode: "insensitive" } } },
      { redeemer: { email: { contains: search, mode: "insensitive" } } },
    ];
    // A full code is found by its lookup hash; one to four characters match the end of a code.
    if (isValidCdkCode(normalized)) options.push({ codeLookup: cdkLookup(normalized, keys()) });
    else if (/^[A-Z0-9]{1,4}$/u.test(normalized)) options.push({ codeSuffix: { endsWith: normalized } });
    return { OR: options };
  }

  async function listCodes(query: Record<string, unknown>) {
    const { page, limit, skip } = parsePagination(query);
    const now = deps.now();
    const filters: Prisma.CdkCodeWhereInput[] = [];
    if (query.status !== undefined && query.status !== "all") {
      if (typeof query.status !== "string" || !DISPLAY_FILTERS.has(query.status)) throw badRequest("Unknown code status.", "INVALID_STATUS");
      filters.push(statusWhere(query.status, now));
    }
    if (typeof query.search === "string" && query.search.trim()) filters.push(searchWhere(query.search));
    if (typeof query.batchId === "string" && query.batchId) filters.push({ batchId: query.batchId.slice(0, 64) });
    const where: Prisma.CdkCodeWhereInput = filters.length ? { AND: filters } : {};
    const [total, codes] = await Promise.all([
      db.cdkCode.count({ where }),
      db.cdkCode.findMany({
        where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take: limit,
        include: {
          batch: true,
          redeemer: { select: { id: true, email: true, fullName: true } },
          transaction: { include: { providerActions: { orderBy: { createdAt: "desc" }, take: 1 } } },
        },
      }),
    ]);
    return {
      codes: codes.map((code) => {
        const transaction = code.transaction;
        const action = transaction?.providerActions[0];
        const status: CdkDisplayStatus = cdkDisplayStatus(code, transaction?.status, now);
        return {
          id: code.id, code: maskCdkCode(code.codeSuffix), status, amountGB: code.batch.amountGb,
          batchId: code.batchId, batchLabel: code.batch.label, expiresAt: code.expiresAt?.toISOString() ?? null, createdAt: code.createdAt.toISOString(),
          redeemer: code.redeemer ? { id: code.redeemer.id, email: code.redeemer.email, fullName: code.redeemer.fullName ?? "" } : null,
          redeemedAt: code.redeemedAt?.toISOString() ?? null,
          reviewReason: status !== "REVIEW_REQUIRED" || !transaction ? null
            : willRetry(transaction, RETRYABLE_CATEGORIES)
              ? `No traffic was sent yet; it is retried automatically (attempt ${transaction.fulfilAttempts} of ${MAX_AUTOMATIC_ATTEMPTS} so far). Nothing to do unless it stops.`
              : failureReason(transaction.status, transaction.failureCategory),
          providerStatus: providerStatus(action, now),
          providerAction: action ? { id: action.id, status: action.status, errorMessage: null, createdAt: action.createdAt.toISOString(), updatedAt: action.updatedAt.toISOString() } : null,
          transaction: transaction ? {
            id: transaction.id, status: transactionStatus(transaction.status), failureCategory: transaction.failureCategory,
            adminNotes: transaction.adminNotes, approvedAt: transaction.approvedAt?.toISOString() ?? null,
          } : null,
          canReveal: true,
        };
      }),
      pagination: paginationMeta(page, limit, total),
    };
  }

  async function listBatches(search: unknown) {
    const term = typeof search === "string" ? search.trim().slice(0, 120) : "";
    const now = deps.now();
    const batches = await db.cdkBatch.findMany({
      where: term ? { OR: [{ id: term }, { label: { contains: term, mode: "insensitive" } }] } : {},
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
      include: { _count: { select: { codes: { where: { status: "ACTIVE" } } } } },
    });
    return {
      batches: batches.map((batch) => ({
        id: batch.id, label: batch.label, amountGB: batch.amountGb, expiresAt: batch.expiresAt?.toISOString() ?? null, createdAt: batch.createdAt.toISOString(),
        activeCodeCount: batch.expiresAt && batch.expiresAt <= now ? 0 : batch._count.codes,
      })),
    };
  }

  // Revealing and exporting are audited every time; ordinary lists stay masked.
  async function reveal(id: string, actorId: string) {
    const code = await db.cdkCode.findUnique({ where: { id } });
    if (!code) throw new HttpError(404, "NOT_FOUND", "Code not found.");
    const plain = decrypt(code.codeEncrypted);
    await db.auditLog.create({ data: { userId: actorId, action: "CDK_REVEALED", metadata: { codeId: id, batchId: code.batchId } } });
    return { code: plain };
  }

  async function exportBatch(id: string, actorId: string) {
    const batch = await db.cdkBatch.findUnique({ where: { id }, include: { codes: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } } });
    if (!batch) throw new HttpError(404, "NOT_FOUND", "Batch not found.");
    const codes = batch.codes.map((code) => decrypt(code.codeEncrypted));
    await db.auditLog.create({ data: { userId: actorId, action: "CDK_BATCH_EXPORTED", metadata: { batchId: id, quantity: codes.length } } });
    return { batch: { id: batch.id, label: batch.label, amountGB: batch.amountGb, expiresAt: batch.expiresAt?.toISOString() ?? null }, codes };
  }

  async function disableCode(id: string, actorId: string) {
    const disabled = await db.cdkCode.updateMany({ where: { id, status: "ACTIVE" }, data: { status: "DISABLED", disabledAt: deps.now() } });
    if (disabled.count !== 1) {
      if (!(await db.cdkCode.findUnique({ where: { id } }))) throw new HttpError(404, "NOT_FOUND", "Code not found.");
      throw new HttpError(409, "CDK_NOT_ACTIVE", "Only active, unused codes can be disabled.");
    }
    await db.auditLog.create({ data: { userId: actorId, action: "CDK_DISABLED", metadata: { codeId: id } } });
    return { success: true };
  }

  async function disableBatch(id: string, actorId: string) {
    if (!(await db.cdkBatch.findUnique({ where: { id } }))) throw new HttpError(404, "NOT_FOUND", "Batch not found.");
    const disabled = await db.cdkCode.updateMany({ where: { batchId: id, status: "ACTIVE" }, data: { status: "DISABLED", disabledAt: deps.now() } });
    await db.auditLog.create({ data: { userId: actorId, action: "CDK_BATCH_DISABLED", metadata: { batchId: id, disabledCount: disabled.count } } });
    return { success: true, disabledCount: disabled.count };
  }

  /** Settles a redemption in review with the transaction-correction rules, so it can never contradict the provider. */
  async function resolve(id: string, actorId: string, resolution: unknown, notes: string) {
    if (resolution !== "CONFIRM_APPLIED" && resolution !== "CONFIRM_NOT_APPLIED") throw badRequest("Resolution must be CONFIRM_APPLIED or CONFIRM_NOT_APPLIED.", "INVALID_RESOLUTION");
    const code = await db.cdkCode.findUnique({ where: { id }, include: { transaction: { include: { providerActions: true } } } });
    if (!code) throw new HttpError(404, "NOT_FOUND", "Code not found.");
    if (code.status !== "CLAIMED" || !code.transaction) throw new HttpError(409, "CDK_NOT_IN_REVIEW", "Only redeemed codes awaiting review can be resolved.");
    const unresolved = code.transaction.providerActions.some((action) => action.status === "PENDING" || action.status === "UNKNOWN");
    const applied = resolution === "CONFIRM_APPLIED";
    const { from } = await corrections.correctTransaction({
      id: code.transaction.id, target: applied ? "completed" : "cancelled",
      providerOutcome: unresolved ? (applied ? "APPLIED" : "NOT_APPLIED") : "UNCHANGED", actorId, notes,
    });
    await db.auditLog.create({ data: { userId: actorId, action: "CDK_RESOLVED", metadata: { codeId: id, transactionId: code.transaction.id, resolution, from, notes } } });
    return { success: true };
  }

  return { createBatch, listCodes, listBatches, reveal, exportBatch, disableCode, disableBatch, resolve };
}
