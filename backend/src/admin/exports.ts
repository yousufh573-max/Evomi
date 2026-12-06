import type { Response, Router } from "express";
import { badRequest } from "../http/errors.ts";
import { mbToGb, PUBLIC_ACCOUNT_SELECT, transactionStatus, transactionStatusFromPublic } from "../http/mappers.ts";
import { parseIsoDate } from "../http/validation.ts";
import type { AdminContext } from "./routes.ts";

// CSV downloads for bookkeeping. Every export is audited, capped in size, and safe to open in
// a spreadsheet: text a customer typed can never run as a formula.

export const EXPORT_ROW_LIMIT = 10_000;
const MAX_RANGE_MS = 366 * 24 * 60 * 60 * 1000;

/** Quotes every field; prefixes text a spreadsheet would treat as a formula with an apostrophe. Numbers stay numbers. */
export function csvField(value: unknown) {
  if (value === null || value === undefined) return "";
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/u.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function toCsv(header: string[], rows: unknown[][]) {
  return [header, ...rows].map((row) => row.map(csvField).join(",")).join("\r\n") + "\r\n";
}

function sendCsv(response: Response, name: string, body: string) {
  response.setHeader("Content-Type", "text/csv; charset=utf-8");
  response.setHeader("Content-Disposition", `attachment; filename="${name}"`);
  // A byte-order mark so spreadsheet programs read the file as UTF-8.
  response.send(`﻿${body}`);
}

export function registerExportRoutes(router: Router, { deps }: AdminContext) {
  const { db } = deps;

  router.get("/exports/transactions.csv", async (request, response) => {
    const now = deps.now();
    const to = request.query.to === undefined ? now : parseIsoDate(request.query.to, "to", "INVALID_EXPORT_RANGE");
    const from = request.query.from === undefined ? new Date(now.getTime() - 31 * 24 * 60 * 60 * 1000) : parseIsoDate(request.query.from, "from", "INVALID_EXPORT_RANGE");
    if (!from || !to || from > to || to.getTime() - from.getTime() > MAX_RANGE_MS) throw badRequest("Choose a range of at most one year, with from before to.", "INVALID_EXPORT_RANGE");
    const status = request.query.status === undefined || request.query.status === "all" ? null : transactionStatusFromPublic(request.query.status);
    if (request.query.status !== undefined && request.query.status !== "all" && !status) throw badRequest("Unknown transaction status.", "INVALID_STATUS");

    const rows = await db.transaction.findMany({
      where: { createdAt: { gte: from, lte: to }, ...(status ? { status } : {}) },
      include: { user: { select: { email: true } }, binancePayment: true, couponUsage: { include: { coupon: { select: { code: true } } } } },
      orderBy: { createdAt: "asc" }, take: EXPORT_ROW_LIMIT + 1,
    });
    if (rows.length > EXPORT_ROW_LIMIT) throw badRequest(`More than ${EXPORT_ROW_LIMIT} transactions match; choose a shorter range.`, "EXPORT_TOO_LARGE");
    await db.auditLog.create({ data: { userId: request.user!.id, action: "TRANSACTIONS_EXPORTED", metadata: { from: from.toISOString(), to: to.toISOString(), status, rows: rows.length } } });
    sendCsv(response, `transactions-${from.toISOString().slice(0, 10)}-to-${to.toISOString().slice(0, 10)}.csv`, toCsv(
      ["id", "created_at", "updated_at", "customer_email", "amount_gb", "method", "status", "failure_category", "approved_at", "coupon_code", "paid_usdt", "payment_status", "binance_transaction_id"],
      rows.map((row) => [
        row.id, row.createdAt, row.updatedAt, row.user.email, row.amountGb, row.method, transactionStatus(row.status), row.failureCategory, row.approvedAt,
        row.couponUsage?.coupon.code ?? null, row.binancePayment?.paidAmount ?? null, row.binancePayment?.status ?? null, row.binancePayment?.providerTransactionId ?? null,
      ]),
    ));
  });

  router.get("/exports/users.csv", async (request, response) => {
    const users = await db.user.findMany({
      include: { provider: { select: PUBLIC_ACCOUNT_SELECT }, _count: { select: { transactions: true } } },
      orderBy: { createdAt: "asc" }, take: EXPORT_ROW_LIMIT + 1,
    });
    if (users.length > EXPORT_ROW_LIMIT) throw badRequest(`More than ${EXPORT_ROW_LIMIT} users; ask for a database export instead.`, "EXPORT_TOO_LARGE");
    await db.auditLog.create({ data: { userId: request.user!.id, action: "USERS_EXPORTED", metadata: { rows: users.length } } });
    // Stored credentials and password hashes are never written into an export.
    sendCsv(response, `users-${deps.now().toISOString().slice(0, 10)}.csv`, toCsv(
      ["id", "email", "full_name", "role", "created_at", "proxy_username", "balance_gb", "balance_synced_at", "transactions"],
      users.map((user) => [
        user.id, user.email, user.fullName, user.role, user.createdAt, user.provider?.username ?? null,
        user.provider ? mbToGb(user.provider.residentialMb) : null, user.provider?.lastSyncAt ?? null, user._count.transactions,
      ]),
    ));
  });
}
