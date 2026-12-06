import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { AppDeps } from "../deps.ts";
import { badRequest, HttpError } from "../http/errors.ts";
import { transactionStatus } from "../http/mappers.ts";
import { logFailure, logNotice } from "../logger.ts";
import { consumeLimit } from "../platform/rate-limit.ts";
import { alertCard, alertTime, createNotifier } from "../platform/notifications.ts";
import { consumeCoupon, parsePurchaseAmount, releaseCoupon, reserveCoupon } from "./coupons.ts";
import type { FulfilOptions, Fulfilment } from "./fulfilment.ts";
import { AUTOMATIC_RETRIES, retryableWhere } from "./retry-policy.ts";
import { formatUsdCents, listPrice, listRateCents } from "./pricing.ts";
import {
  CLOCK_SKEW_MS, createBinancePayClient, formatUsdtMills, HISTORY_LIMIT, isMatchingPayment, paysOrder, type BinancePayClient, type BinancePayTransaction,
} from "./binance-pay.ts";
import { createBinanceSettings, type BinanceSettingsService } from "./binance-settings.ts";

// Binance Pay top-ups. Each order gets an exact USDT amount no other open order has, so a
// payment in the history identifies its order. The customer says they have paid; two read-only
// history checks follow. A match settles the order and credits it through fulfilment; a miss
// asks the customer for proof, which an operator reviews. Nothing is credited without either an
// exact match or an operator's confirmation.

type PaymentDeps = Pick<AppDeps, "db" | "config" | "now">;

export const PAYMENT_LIFETIME_MS = 15 * 60 * 1000;
export const FIRST_CHECK_DELAY_MS = 5_000;
export const SECOND_CHECK_DELAY_MS = 20_000;
export const PROOF_WINDOW_MS = 5 * 60 * 1000;
/** An amount stays unused this long after its order closes, so a late payment cannot settle someone else's order. */
export const AMOUNT_QUARANTINE_MS = 15 * 60 * 1000;
/** Up to 99 thousandths of a USDT are added to the price to make the amount unique. */
export const MAX_AMOUNT_OFFSET_MILLS = 99;
/** A paid order whose credit has not started after this long was interrupted; the worker starts it. */
export const PAID_RECOVERY_MS = 2 * 60 * 1000;
/** How far after an order's creation an operator's Binance transaction ID is looked for. */
export const VERIFY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** An unpaid order gets its final check this long after its window ends, once Binance's history has caught up. */
export const EXPIRY_GRACE_MS = 60_000;
/** While Binance is unreachable a check is retried this often, and an order's close waits at most CLOSE_GIVE_UP_MS. */
export const TRANSIENT_RETRY_MS = 30_000;
export const CLOSE_GIVE_UP_MS = 30 * 60 * 1000;
export const PROOF_MAX_BYTES = 5 * 1024 * 1024;
const RETRYABLE_CATEGORIES = AUTOMATIC_RETRIES.BINANCE_PAY;
const BINANCE_TRANSACTION_ID = /^[A-Za-z0-9_-]{6,128}$/u;
const OPEN_STATUSES = ["AWAITING_PAYMENT", "CHECKING", "PROOF_REQUIRED"] as const;
const HOUR_MS = 60 * 60 * 1000;
const CHECKOUT_TIMEOUT_MS = 20_000;

/** Clears everything that keeps an order open: its customer slot, its amount, and its timers. */
const CLOSED = { activeUserKey: null, activeAmountKey: null, nextCheckAt: null, proofDeadline: null };

const include = { transaction: { select: { amountGb: true, status: true, failureCategory: true } } } as const;
type PaymentRow = Prisma.BinancePaymentGetPayload<{ include: typeof include }>;

export type ProofImageType = "image/jpeg" | "image/png" | "image/webp";

/** The smallest unused amount from the price up to 99 thousandths above it, or null when all are taken. */
export function allocateAmountMills(payableCents: number, used: Iterable<number>) {
  const taken = new Set(used);
  const base = payableCents * 10;
  for (let offset = 0; offset <= MAX_AMOUNT_OFFSET_MILLS; offset += 1) {
    if (!taken.has(base + offset)) return base + offset;
  }
  return null;
}

export function detectProofImageType(bytes: Uint8Array): ProofImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte)) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

/** The upload must be a JPEG, PNG, or WebP image whose content matches its declared type. */
export function parseProofImage(body: unknown, declaredType: string | undefined) {
  if (!Buffer.isBuffer(body) || body.byteLength === 0) throw badRequest("Upload a JPEG, PNG, or WebP screenshot.", "INVALID_PROOF_IMAGE");
  if (body.byteLength > PROOF_MAX_BYTES) throw new HttpError(413, "PROOF_TOO_LARGE", "The screenshot must be 5 MB or smaller.");
  const detected = detectProofImageType(body);
  if (!detected || declaredType?.split(";")[0].trim().toLowerCase() !== detected) throw badRequest("Upload a JPEG, PNG, or WebP screenshot.", "INVALID_PROOF_IMAGE");
  const bytes = new Uint8Array(body.byteLength);
  bytes.set(body);
  return { bytes, mimeType: detected };
}

export function publicPayment(payment: PaymentRow) {
  const amountGb = payment.transaction.amountGb;
  return {
    id: payment.id,
    transactionId: payment.transactionId,
    amountGB: amountGb,
    rateUsd: formatUsdCents(listRateCents(amountGb)),
    listAmountUsd: formatUsdCents(payment.listAmountCents),
    discountAmountUsd: formatUsdCents(payment.discountAmountCents),
    baseAmountUsd: formatUsdCents(payment.payableAmountCents),
    effectiveRateUsd: (payment.payableAmountCents / amountGb / 100).toFixed(2),
    exactAmountUsdt: formatUsdtMills(payment.expectedAmountMills),
    coupon: payment.couponCodeSnapshot && payment.couponDiscountPercent !== null && payment.couponMinimumRateCents !== null
      ? { code: payment.couponCodeSnapshot, discountPercent: payment.couponDiscountPercent, minimumRateUsd: formatUsdCents(payment.couponMinimumRateCents) }
      : null,
    payId: payment.payId,
    status: payment.status,
    transactionStatus: transactionStatus(payment.transaction.status),
    failureCategory: payment.transaction.failureCategory,
    expiresAt: payment.expiresAt.toISOString(),
    checkAttempt: payment.checkAttempt,
    nextCheckAt: payment.nextCheckAt?.toISOString() ?? null,
    proofDeadline: payment.proofDeadline?.toISOString() ?? null,
    proofType: payment.proofType,
    proofSubmittedAt: payment.proofSubmittedAt?.toISOString() ?? null,
    hasScreenshotProof: payment.proofType === "SCREENSHOT",
    proofTransactionId: payment.proofType === "TRANSACTION_ID" ? payment.proofTransactionId : null,
    screenshotUploadAvailable: true,
    // Internal check notes stay with operators; a customer sees only the reason given for a rejection.
    reviewReason: payment.status === "REJECTED" ? payment.reviewReason : null,
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString(),
  };
}

const isUniqueViolation = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

export function createBinancePayments(deps: PaymentDeps, fulfilment: Fulfilment, settings: BinanceSettingsService, client: BinancePayClient) {
  const { db, config } = deps;
  const { notify } = createNotifier(deps);
  const alertReview = (id: string, reason: string) =>
    notify("BINANCE_REVIEW", async () => alertCard("⚠️ Binance payment needs review", [["Reason", reason], ["Payment ID", id], ["Flagged", alertTime(deps.now())]]));
  const now = () => deps.now();
  const later = (ms: number) => new Date(now().getTime() + ms);

  const notFound = () => new HttpError(404, "NOT_FOUND", "Payment not found.");
  const changed = () => new HttpError(409, "PAYMENT_CHANGED", "This payment changed. Refresh and try again.");

  async function load(id: string, userId?: string) {
    const payment = await db.binancePayment.findFirst({ where: userId ? { id, userId } : { id }, include });
    if (!payment) throw notFound();
    return payment;
  }

  /** Starts the credit; fulfilment records the outcome on the transaction, so errors are only logged. */
  async function startCredit(transactionId: string, options: FulfilOptions) {
    try {
      await fulfilment.fulfil(transactionId, options);
      return "COMPLETED";
    } catch (error) {
      if (!(error instanceof HttpError)) logFailure(transactionId, "BINANCE_FULFILMENT_FAILED", error);
      return error instanceof HttpError ? error.code : "ERROR";
    }
  }

  // ---- Customer checkout -------------------------------------------------------------------

  /** An order is never opened when nothing could be credited for it. The route checks this before Turnstile too. */
  function assertCreditsEnabled() {
    if (!config.evomi.writesEnabled || !config.evomi.balanceUnitConfirmed) {
      throw new HttpError(503, "RECHARGE_UNAVAILABLE", "Traffic purchases are temporarily unavailable. Please try again later.");
    }
  }

  async function create(userId: string, rawAmount: unknown, rawCoupon: unknown) {
    assertCreditsEnabled();
    const amountGb = parsePurchaseAmount(rawAmount);
    await consumeLimit(deps, { key: `binance-create:${userId}`, max: 6, windowMs: HOUR_MS, code: "PAYMENT_RATE_LIMITED", message: "Too many payment attempts. Try again later." });
    const couponCode = rawCoupon === undefined || rawCoupon === null || rawCoupon === "" ? null : rawCoupon;
    // The settings row lock serialises checkouts, so an amount clash is not expected; if one happens, choose again.
    for (let attempt = 1; ; attempt += 1) {
      try {
        return publicPayment(await openOrder(userId, amountGb, couponCode));
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        if (await db.binancePayment.findUnique({ where: { activeUserKey: userId } })) {
          throw new HttpError(409, "PAYMENT_ALREADY_OPEN", "You already have an open Binance payment. Finish or cancel it first.");
        }
        if (attempt >= 3) throw new HttpError(503, "BINANCE_BUSY", "Checkout is busy. Please try again.");
      }
    }
  }

  /** One attempt to open an order, all in one database transaction. */
  async function openOrder(userId: string, amountGb: number, couponCode: unknown) {
    return db.$transaction(async (tx) => {
      // Serialises checkouts with each other and with settings changes.
      const locked = await tx.binanceSettings.updateMany({ where: { id: 1, enabled: true }, data: { version: { increment: 1 } } });
      const current = locked.count === 1 ? await tx.binanceSettings.findUnique({ where: { id: 1 } }) : null;
      if (!current?.payId || !current.apiKeyEncrypted || !current.apiSecretEncrypted) {
        throw new HttpError(503, "BINANCE_UNAVAILABLE", "Binance Pay is temporarily unavailable.");
      }
      if (await tx.binancePayment.findUnique({ where: { activeUserKey: userId } })) {
        throw new HttpError(409, "PAYMENT_ALREADY_OPEN", "You already have an open Binance payment. Finish or cancel it first.");
      }
      const transaction = await tx.transaction.create({ data: { userId, amountGb, method: "BINANCE_PAY", status: "PENDING" } });
      const list = listPrice(amountGb);
      const reserved = couponCode === null ? null : await reserveCoupon(deps, tx, { userId, transactionId: transaction.id, amountGb, code: couponCode });
      const payableCents = reserved?.price.payableAmountCents ?? list.totalCents;
      const cutoff = new Date(now().getTime() - AMOUNT_QUARANTINE_MS);
      const used = await tx.binancePayment.findMany({
        where: {
          expectedAmountMills: { gte: payableCents * 10, lte: payableCents * 10 + MAX_AMOUNT_OFFSET_MILLS },
          OR: [{ activeAmountKey: { not: null } }, { updatedAt: { gt: cutoff } }, { expiresAt: { gt: cutoff } }],
        },
        select: { expectedAmountMills: true },
      });
      const mills = allocateAmountMills(payableCents, used.map((row) => row.expectedAmountMills));
      if (mills === null) throw new HttpError(503, "BINANCE_CAPACITY_FULL", "Binance checkout is busy at this price. Try again in a few minutes or choose another amount.");
      return tx.binancePayment.create({
        data: {
          transactionId: transaction.id, userId,
          listAmountCents: list.totalCents, payableAmountCents: payableCents, discountAmountCents: list.totalCents - payableCents,
          expectedAmountMills: mills,
          couponCodeSnapshot: reserved?.coupon.code ?? null,
          couponDiscountPercent: reserved?.coupon.discountPercent ?? null,
          couponMinimumRateCents: reserved?.coupon.minimumRateCents ?? null,
          payId: current.payId, activeUserKey: userId, activeAmountKey: mills, expiresAt: later(PAYMENT_LIFETIME_MS),
        },
        include,
      });
    // Checkouts queue on the settings row, so the wait counts against the timeout; give it room.
    }, { maxWait: 10_000, timeout: CHECKOUT_TIMEOUT_MS });
  }

  async function get(userId: string, id: string) {
    return publicPayment(await load(id, userId));
  }

  /**
   * The order the checkout should resume: open, under review, or paid with its credit under way.
   * A paid order waiting for an operator shows in the transaction list instead of reopening the checkout.
   */
  async function active(userId: string) {
    const payment = await db.binancePayment.findFirst({
      where: {
        userId,
        OR: [
          { status: { in: [...OPEN_STATUSES, "REVIEW_REQUIRED"] } },
          { status: "PAID", transaction: { status: { in: ["PENDING", "PROCESSING"] } } },
        ],
      },
      orderBy: { createdAt: "desc" },
      include,
    });
    return payment ? publicPayment(payment) : null;
  }

  async function markPaid(userId: string, id: string) {
    const payment = await load(id, userId);
    if (payment.status !== "AWAITING_PAYMENT") return publicPayment(payment);
    if (payment.expiresAt <= now()) {
      // The worker still checks an expired order once before closing it, so a payment made in time is found.
      throw new HttpError(409, "PAYMENT_EXPIRED", "This payment window has ended. If you already paid, we will still find it shortly; otherwise start a new payment.");
    }
    const claimed = await db.binancePayment.updateMany({
      where: { id, status: "AWAITING_PAYMENT", expiresAt: { gt: now() } },
      data: { status: "CHECKING", checkAttempt: 0, nextCheckAt: later(FIRST_CHECK_DELAY_MS) },
    });
    if (claimed.count !== 1) throw changed();
    return publicPayment(await load(id));
  }

  async function cancel(userId: string, id: string) {
    // The money may already be there even though the customer has not said so: look once before closing the order,
    // so a paid order is settled rather than cancelled (and its coupon use is never released and reused).
    const open = await db.binancePayment.findFirst({ where: { id, userId, status: "AWAITING_PAYMENT" }, include });
    if (open && open.expiresAt > now()) {
      let history: BinancePayTransaction[];
      try {
        const { credentials } = await settings.runtime();
        history = await client.payHistory(credentials, windowOf(open).start, now().getTime());
      } catch {
        throw new HttpError(503, "PAYMENT_CHECK_UNAVAILABLE", "We could not check for your payment just now, so the order stays open. Try again in a minute.");
      }
      const expected = { amountUsdt: formatUsdtMills(open.expectedAmountMills), payId: open.payId, createdAt: open.createdAt, expiresAt: open.expiresAt };
      const seenIds = history.map((item) => item.transactionId).filter((value): value is string => Boolean(value));
      const taken = new Set(seenIds.length
        ? (await db.binancePayment.findMany({ where: { providerTransactionId: { in: seenIds } }, select: { providerTransactionId: true } })).map((row) => row.providerTransactionId)
        : []);
      const paid = history.filter((item) => isMatchingPayment(item, expected) && !taken.has(item.transactionId!));
      if (paid.length === 1 && history.length < HISTORY_LIMIT) {
        await settleMatched(open, paid[0].transactionId!, String(paid[0].amount));
        throw new HttpError(409, "PAYMENT_ARRIVED", "Your payment has arrived, so this order can no longer be cancelled. Your traffic is being added.");
      }
      if (paid.length > 0 || history.length >= HISTORY_LIMIT) {
        throw new HttpError(409, "PAYMENT_NOT_CANCELLABLE", "A payment that may be yours is being checked, so this order can no longer be cancelled.");
      }
    }
    await db.$transaction(async (tx) => {
      const payment = await tx.binancePayment.findFirst({ where: { id, userId }, include });
      if (!payment) throw notFound();
      // Once the customer says they paid, the money may be on its way; only the checks can close the order.
      if (payment.status !== "AWAITING_PAYMENT" || payment.expiresAt <= now() || payment.transaction.status !== "PENDING") {
        throw new HttpError(409, "PAYMENT_NOT_CANCELLABLE", "This payment can no longer be cancelled.");
      }
      const cancelled = await tx.binancePayment.updateMany({ where: { id, status: "AWAITING_PAYMENT", expiresAt: { gt: now() } }, data: { status: "CANCELLED", ...CLOSED } });
      if (cancelled.count !== 1) throw changed();
      const transaction = await tx.transaction.updateMany({ where: { id: payment.transactionId, status: "PENDING" }, data: { status: "CANCELLED" } });
      if (transaction.count !== 1) throw changed();
      await releaseCoupon(deps, tx, payment.transactionId);
    });
    return publicPayment(await load(id));
  }

  async function expire(id: string) {
    const at = now();
    return db.$transaction(async (tx) => {
      const payment = await tx.binancePayment.findUnique({ where: { id }, select: { transactionId: true } });
      if (!payment) return false;
      const expired = await tx.binancePayment.updateMany({
        where: { id, OR: [{ status: "AWAITING_PAYMENT", expiresAt: { lte: at } }, { status: "PROOF_REQUIRED", proofDeadline: { lte: at } }] },
        data: { status: "EXPIRED", ...CLOSED },
      });
      if (expired.count !== 1) return false;
      await tx.transaction.updateMany({ where: { id: payment.transactionId, status: "PENDING" }, data: { status: "CANCELLED" } });
      await releaseCoupon(deps, tx, payment.transactionId);
      return true;
    });
  }

  type Proof = { type: "TRANSACTION_ID"; transactionId: string } | { type: "SCREENSHOT"; bytes: Uint8Array<ArrayBuffer>; mimeType: ProofImageType };

  async function submitProof(userId: string, id: string, proof: Proof) {
    const at = now();
    const reason = proof.type === "TRANSACTION_ID" ? "Customer sent a Binance transaction ID." : "Customer sent a payment screenshot.";
    try {
      await db.$transaction(async (tx) => {
        const payment = await tx.binancePayment.findFirst({ where: { id, userId }, select: { transactionId: true, status: true, proofDeadline: true } });
        if (!payment) throw notFound();
        if (payment.status !== "PROOF_REQUIRED") throw new HttpError(409, "PROOF_NOT_REQUESTED", "Payment proof is not needed for this order.");
        if (!payment.proofDeadline || payment.proofDeadline <= at) throw new HttpError(409, "PROOF_WINDOW_CLOSED", "The time to send proof has ended.");
        const claimed = await tx.binancePayment.updateMany({
          where: { id, status: "PROOF_REQUIRED", proofDeadline: { gt: at }, proofSubmittedAt: null },
          data: {
            status: "REVIEW_REQUIRED", proofDeadline: null, nextCheckAt: null, proofType: proof.type, proofSubmittedAt: at, reviewReason: reason,
            proofTransactionId: proof.type === "TRANSACTION_ID" ? proof.transactionId : null,
          },
        });
        if (claimed.count !== 1) throw changed();
        if (proof.type === "SCREENSHOT") {
          const sha256 = createHash("sha256").update(proof.bytes).digest("hex");
          await tx.paymentProofImage.create({ data: { paymentId: id, mimeType: proof.mimeType, sha256, bytes: proof.bytes } });
        }
        const transaction = await tx.transaction.updateMany({
          where: { id: payment.transactionId, status: "PENDING" },
          data: { status: "REVIEW_REQUIRED", proofReference: proof.type === "TRANSACTION_ID" ? proof.transactionId : "Screenshot", adminNotes: reason },
        });
        if (transaction.count !== 1) throw changed();
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, "PROOF_ALREADY_USED", "This proof is already attached to another order.");
      throw error;
    }
    await alertReview(id, reason);
    return publicPayment(await load(id));
  }

  async function submitTransactionProof(userId: string, id: string, rawId: unknown) {
    const transactionId = typeof rawId === "string" ? rawId.trim() : "";
    if (!BINANCE_TRANSACTION_ID.test(transactionId)) throw badRequest("Enter a valid Binance transaction ID.", "INVALID_PROOF");
    return submitProof(userId, id, { type: "TRANSACTION_ID", transactionId });
  }

  async function submitScreenshotProof(userId: string, id: string, body: unknown, contentType: string | undefined) {
    await consumeLimit(deps, { key: `binance-proof:${userId}`, max: 3, windowMs: 15 * 60 * 1000, code: "PROOF_RATE_LIMITED", message: "Too many uploads. Try again later or enter the transaction ID." });
    const image = parseProofImage(body, contentType);
    return submitProof(userId, id, { type: "SCREENSHOT", ...image });
  }

  // ---- Verification worker -----------------------------------------------------------------

  type Status = PaymentRow["status"];

  async function moveToReview(id: string, reason: string, from: Status[] = ["CHECKING"]) {
    const moved = await db.$transaction(async (tx) => {
      const payment = await tx.binancePayment.findUnique({ where: { id }, select: { transactionId: true } });
      if (!payment) return false;
      const updated = await tx.binancePayment.updateMany({ where: { id, status: { in: from } }, data: { status: "REVIEW_REQUIRED", nextCheckAt: null, proofDeadline: null, lastCheckedAt: now(), reviewReason: reason } });
      if (updated.count !== 1) return false;
      await tx.transaction.updateMany({ where: { id: payment.transactionId, status: { in: ["PENDING", "REVIEW_REQUIRED"] } }, data: { status: "REVIEW_REQUIRED", adminNotes: reason } });
      return true;
    });
    if (moved) await alertReview(id, reason);
  }

  /**
   * The first miss schedules one more check. After that, an order an operator is already
   * reviewing goes back to review; any other order asks the customer for proof.
   */
  async function recordMiss(payment: PaymentRow, reason: string) {
    if (payment.checkAttempt < 1) {
      await db.binancePayment.updateMany({
        where: { id: payment.id, status: "CHECKING", checkAttempt: payment.checkAttempt },
        data: { checkAttempt: 1, lastCheckedAt: now(), nextCheckAt: later(SECOND_CHECK_DELAY_MS), reviewReason: reason },
      });
      return;
    }
    if (payment.transaction.status === "REVIEW_REQUIRED") return moveToReview(payment.id, reason);
    await db.binancePayment.updateMany({
      where: { id: payment.id, status: "CHECKING", proofSubmittedAt: null },
      data: { status: "PROOF_REQUIRED", nextCheckAt: null, lastCheckedAt: now(), proofDeadline: later(PROOF_WINDOW_MS), reviewReason: reason },
    });
  }

  /**
   * The order closed (an operator rejected it) while its payment was being matched. The money
   * is real, so the match is kept on the order and its transaction goes to the review queue.
   */
  async function recordLateMatch(id: string, binanceTransactionId: string) {
    const reason = "A matching Binance payment arrived after this order closed. Confirm it to credit the customer.";
    let marked = false;
    try {
      await db.$transaction(async (tx) => {
        const payment = await tx.binancePayment.findUnique({ where: { id }, select: { transactionId: true, status: true } });
        if (!payment || !["CANCELLED", "EXPIRED", "REJECTED"].includes(payment.status)) return;
        const updated = await tx.binancePayment.updateMany({ where: { id, status: payment.status, providerTransactionId: null }, data: { providerTransactionId: binanceTransactionId, reviewReason: reason } });
        if (updated.count !== 1) return;
        await tx.transaction.updateMany({ where: { id: payment.transactionId, status: { in: ["CANCELLED", "REJECTED"] } }, data: { status: "REVIEW_REQUIRED", adminNotes: reason } });
        marked = true;
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
    if (!marked) return;
    logNotice("binance", "A matching payment arrived for an order that had already closed; it is waiting for review.", id);
    await alertReview(id, reason);
  }

  /** Marks a matched order paid, consumes its coupon, and returns its transaction to PENDING for fulfilment. */
  async function settleMatched(payment: PaymentRow, binanceTransactionId: string, amount: string) {
    const settled = await db.$transaction(async (tx) => {
      const claimed = await tx.binancePayment.updateMany({
        where: { id: payment.id, status: payment.status },
        data: { status: "PAID", providerTransactionId: binanceTransactionId, paidAmount: amount, lastCheckedAt: now(), reviewReason: null, ...CLOSED },
      });
      if (claimed.count !== 1) return false;
      await consumeCoupon(deps, tx, payment.transactionId);
      const transaction = await tx.transaction.updateMany({
        where: { id: payment.transactionId, status: { in: ["PENDING", "REVIEW_REQUIRED"] } },
        data: { status: "PENDING", proofReference: binanceTransactionId, failureCategory: null },
      });
      if (transaction.count !== 1) throw new HttpError(409, "TRANSACTION_CHANGED", "The order's transaction changed before the payment was settled.");
      return true;
    });
    if (!settled) return recordLateMatch(payment.id, binanceTransactionId);
    await startCredit(payment.transactionId, { actorId: payment.userId, approvedBy: "BINANCE_PAY", from: ["PENDING"], provisionIfNeeded: false, notes: `Binance Pay ${binanceTransactionId}`, retries: RETRYABLE_CATEGORIES });
  }

  /** Credits paid orders whose credit never started (a crash), and retries ones that failed before reaching the provider. */
  async function recoverPaid() {
    const at = now().getTime();
    const interrupted = await db.binancePayment.findMany({
      where: { status: "PAID", updatedAt: { lte: new Date(at - PAID_RECOVERY_MS) }, transaction: { status: "PENDING" } },
      orderBy: { updatedAt: "asc" }, take: 10,
    });
    for (const payment of interrupted) {
      await startCredit(payment.transactionId, { actorId: payment.userId, approvedBy: "BINANCE_PAY", from: ["PENDING"], provisionIfNeeded: false, notes: "Binance Pay (resumed)", retries: RETRYABLE_CATEGORIES });
    }
    const failed = await db.transaction.findMany({
      where: { ...retryableWhere("BINANCE_PAY", now()), binancePayment: { status: "PAID" } },
      orderBy: { updatedAt: "asc" }, take: 10,
    });
    for (const transaction of failed) {
      await startCredit(transaction.id, { actorId: transaction.userId, approvedBy: "BINANCE_PAY", from: ["FAILED"], provisionIfNeeded: false, notes: "Binance Pay (automatic retry)", retries: RETRYABLE_CATEGORIES });
    }
    return interrupted.length + failed.length;
  }

  /** The history window that can hold an order's payment. */
  const windowOf = (payment: PaymentRow) => ({ start: payment.createdAt.getTime() - CLOCK_SKEW_MS, end: payment.expiresAt.getTime() + CLOCK_SKEW_MS });

  /** Orders with overlapping windows share one history request; an old order never widens a new one's. */
  function groupByWindow(payments: PaymentRow[]) {
    const groups: Array<{ start: number; end: number; payments: PaymentRow[] }> = [];
    for (const payment of [...payments].sort((left, right) => windowOf(left).start - windowOf(right).start)) {
      const window = windowOf(payment);
      const last = groups.at(-1);
      if (last && window.start <= last.end) {
        last.end = Math.max(last.end, window.end);
        last.payments.push(payment);
      } else {
        groups.push({ ...window, payments: [payment] });
      }
    }
    return groups;
  }

  /** Binance outages, rate limits, and our own errors are retried; a refused or missing key is not. */
  const isTransient = (error: unknown) => !(error instanceof HttpError) || (error.status >= 500 && error.code !== "BINANCE_NOT_CONFIGURED");

  /**
   * Checks orders whose check is due, and gives orders about to close one final check: an
   * unpaid order a minute after its window ends, and an order whose proof time ran out. A
   * close is postponed while Binance is unreachable, so a payment made in time is not missed
   * because of an outage, but never beyond CLOSE_GIVE_UP_MS.
   */
  async function verifyDue() {
    const at = now();
    const checking = await db.binancePayment.findMany({ where: { status: "CHECKING", nextCheckAt: { lte: at } }, include, orderBy: { createdAt: "asc" }, take: 50 });
    const closing = await db.binancePayment.findMany({
      where: { OR: [{ status: "AWAITING_PAYMENT", expiresAt: { lte: new Date(at.getTime() - EXPIRY_GRACE_MS) } }, { status: "PROOF_REQUIRED", proofDeadline: { lte: at } }] },
      include, orderBy: { createdAt: "asc" }, take: 50,
    });
    const result = { checked: checking.length, expired: 0 };
    if (!checking.length && !closing.length) return result;
    const closingIds = new Set(closing.map((payment) => payment.id));
    const closeAt = (payment: PaymentRow) => (payment.status === "PROOF_REQUIRED" && payment.proofDeadline ? payment.proofDeadline : payment.expiresAt).getTime();
    const { credentials } = await settings.runtime();

    for (const group of groupByWindow([...checking, ...closing])) {
      let history: BinancePayTransaction[] | null = null;
      let failure: unknown = null;
      try {
        history = await client.payHistory(credentials, group.start, Math.min(group.end, now().getTime()));
      } catch (error) {
        failure = error;
        if (!(error instanceof HttpError)) logFailure("binance", "BINANCE_HISTORY_FAILED", error);
      }
      const incomplete = history !== null && history.length >= HISTORY_LIMIT;
      // A Binance transaction that already settled another order cannot settle this one.
      const seenIds = (history ?? []).map((item) => item.transactionId).filter((id): id is string => Boolean(id));
      const taken = new Set(seenIds.length
        ? (await db.binancePayment.findMany({ where: { providerTransactionId: { in: seenIds } }, select: { providerTransactionId: true } })).map((row) => row.providerTransactionId)
        : []);

      for (const payment of group.payments) {
        const closingNow = closingIds.has(payment.id);
        if (failure !== null || incomplete) {
          const reason = failure instanceof HttpError ? failure.message : incomplete ? "Binance history hit its result limit, so the check was incomplete." : "The Binance history check failed.";
          if (closingNow) {
            if (failure !== null && isTransient(failure) && now().getTime() - closeAt(payment) < CLOSE_GIVE_UP_MS) continue;
            if (await expire(payment.id)) result.expired += 1;
          } else if (failure !== null && isTransient(failure) && now() < payment.expiresAt) {
            await db.binancePayment.updateMany({ where: { id: payment.id, status: "CHECKING" }, data: { nextCheckAt: later(TRANSIENT_RETRY_MS), lastCheckedAt: now(), reviewReason: reason } });
          } else {
            await recordMiss(payment, reason);
          }
          continue;
        }
        const expected = { amountUsdt: formatUsdtMills(payment.expectedAmountMills), payId: payment.payId, createdAt: payment.createdAt, expiresAt: payment.expiresAt };
        const matches = history!.filter((item) => isMatchingPayment(item, expected) && !taken.has(item.transactionId!));
        if (matches.length === 1) {
          try {
            await settleMatched(payment, matches[0].transactionId!, String(matches[0].amount));
          } catch (error) {
            const reason = isUniqueViolation(error) ? "The matching Binance transaction is already attached to another order." : "The payment matched but could not be settled automatically.";
            if (!isUniqueViolation(error) && !(error instanceof HttpError)) logFailure(payment.id, "BINANCE_SETTLEMENT_FAILED", error);
            await moveToReview(payment.id, reason, [payment.status]);
          }
        } else if (matches.length > 1) {
          const reason = "More than one Binance payment matched the exact amount.";
          await (closingNow ? moveToReview(payment.id, reason, [payment.status]) : recordMiss(payment, reason));
        } else if (closingNow) {
          if (await expire(payment.id)) result.expired += 1;
        } else {
          await recordMiss(payment, "No matching Binance payment was found.");
        }
      }
    }
    return result;
  }

  /** One pass of the worker. Each stage runs even if the other failed. */
  async function runOnce() {
    const result = { expired: 0, recovered: 0, checked: 0 };
    try {
      Object.assign(result, await verifyDue());
    } catch (error) {
      logFailure("binance", "BINANCE_WORKER_FAILED", error);
    }
    try {
      result.recovered = await recoverPaid();
    } catch (error) {
      logFailure("binance", "BINANCE_WORKER_FAILED", error);
    }
    return result;
  }

  // ---- Operator decisions ------------------------------------------------------------------

  async function audit(actorId: string, action: string, metadata: Record<string, unknown>, writer: Prisma.TransactionClient | typeof db = db) {
    await writer.auditLog.create({ data: { userId: actorId, action, metadata: metadata as Prisma.InputJsonObject } });
  }

  async function recheck(id: string, actorId: string) {
    const updated = await db.binancePayment.updateMany({
      where: { id, status: "REVIEW_REQUIRED" },
      data: { status: "CHECKING", checkAttempt: 1, nextCheckAt: now(), reviewReason: "An administrator asked for another Binance history check." },
    });
    if (updated.count !== 1) throw new HttpError(409, "PAYMENT_NOT_IN_REVIEW", "Only a payment waiting for review can be checked again.");
    await audit(actorId, "BINANCE_PAYMENT_RECHECK", { paymentId: id });
  }

  /**
   * Looks a Binance transaction ID up in the payment history from the order's creation onward. It must be an incoming
   * USDT payment of the order's exact amount to our Pay ID; a late one counts, since operators confirm late payments.
   * Returns the amount Binance reports when it checks out, otherwise why it does not.
   */
  async function verifyReference(payment: PaymentRow, reference: string): Promise<{ paidAmount: string } | { problem: string }> {
    const expected = { amountUsdt: formatUsdtMills(payment.expectedAmountMills), payId: payment.payId };
    let history: BinancePayTransaction[];
    try {
      const { credentials } = await settings.runtime();
      const start = payment.createdAt.getTime() - CLOCK_SKEW_MS;
      history = await client.payHistory(credentials, start, Math.min(now().getTime(), start + VERIFY_WINDOW_MS));
    } catch (error) {
      return { problem: error instanceof HttpError ? `Binance could not be checked: ${error.message}` : "Binance could not be checked." };
    }
    const item = history.find((entry) => entry.transactionId === reference);
    if (!item) {
      return { problem: history.length >= HISTORY_LIMIT
        ? "Binance has too many payments for this order's period to find this ID."
        : "Binance has no payment with this ID in the week after the order was created." };
    }
    if (!paysOrder(item, expected)) {
      return { problem: `Binance shows ${String(item.amount ?? "?")} ${String(item.currency ?? "")} for this ID, not exactly ${expected.amountUsdt} USDT paid to our Pay ID.` };
    }
    return { paidAmount: String(item.amount) };
  }

  /**
   * An operator found the money. Works from any unpaid state, including expired, cancelled, and
   * rejected orders paid late, as long as no credit was ever sent for the order. A Binance
   * transaction ID is required (typed, or the one the customer or a late match supplied): its
   * unique key is what stops one payment from settling two orders. The ID is checked against
   * Binance first, so a customer's proof of a smaller payment cannot buy a larger order; only an
   * operator who gives a written reason can confirm one Binance does not show, and that is audited.
   */
  async function confirm(id: string, actorId: string, rawTransactionId: unknown, override: { reason?: unknown } = {}) {
    const given = typeof rawTransactionId === "string" ? rawTransactionId.trim() : "";
    if (given && !BINANCE_TRANSACTION_ID.test(given)) throw badRequest("Enter a valid Binance transaction ID.", "INVALID_PROOF");
    const overrideReason = typeof override.reason === "string" ? override.reason.trim() : "";
    if (override.reason !== undefined && (overrideReason.length < 10 || overrideReason.length > 1000)) {
      throw badRequest("Explain in 10 to 1000 characters why this payment is confirmed without Binance's record.", "INVALID_REASON");
    }
    const opened = await db.binancePayment.findUnique({ where: { id }, include });
    if (!opened) throw notFound();
    const reference = given || opened.proofTransactionId || opened.providerTransactionId;
    if (!reference) throw badRequest("Enter the Binance transaction ID you found for this payment.", "TRANSACTION_ID_REQUIRED");
    const verified = await verifyReference(opened, reference);
    if ("problem" in verified && !overrideReason) {
      throw new HttpError(409, "BINANCE_UNVERIFIED", `${verified.problem} Check the ID, or confirm anyway with a written reason.`);
    }
    let transactionId = "";
    try {
      await db.$transaction(async (tx) => {
        const payment = await tx.binancePayment.findUnique({ where: { id }, include });
        if (!payment) throw notFound();
        // The order must still be the one that was verified, with the same reference.
        if ((given || payment.proofTransactionId || payment.providerTransactionId) !== reference) throw changed();
        if (payment.status === "PAID") throw new HttpError(409, "PAYMENT_ALREADY_PAID", "This payment is already confirmed.");
        if (!["PENDING", "REVIEW_REQUIRED", "CANCELLED", "REJECTED"].includes(payment.transaction.status)) {
          throw new HttpError(409, "PAYMENT_NOT_CONFIRMABLE", "This payment's transaction cannot be confirmed from its current state.");
        }
        if (await tx.providerAction.count({ where: { transactionId: payment.transactionId } }) > 0) {
          throw new HttpError(409, "PROVIDER_WRITE_EXISTS", "Traffic was already sent for this order; correct the transaction instead.");
        }
        const claimed = await tx.binancePayment.updateMany({
          where: { id, status: payment.status },
          data: {
            status: "PAID", providerTransactionId: reference,
            paidAmount: "paidAmount" in verified ? verified.paidAmount : formatUsdtMills(payment.expectedAmountMills),
            reviewReason: null, reviewedById: actorId, reviewedAt: now(), ...CLOSED,
          },
        });
        if (claimed.count !== 1) throw changed();
        // A coupon released when the order closed is consumed again: the customer paid the discounted price.
        await consumeCoupon(deps, tx, payment.transactionId);
        const transaction = await tx.transaction.updateMany({
          where: { id: payment.transactionId, status: payment.transaction.status },
          data: { status: "PENDING", failureCategory: null, proofReference: reference, adminNotes: "Binance payment confirmed by an administrator." },
        });
        if (transaction.count !== 1) throw changed();
        await audit(actorId, "BINANCE_PAYMENT_CONFIRMED", {
          paymentId: id, transactionId: payment.transactionId, providerTransactionId: reference,
          previousPaymentStatus: payment.status, previousTransactionStatus: payment.transaction.status,
          verified: !("problem" in verified), ...("problem" in verified ? { verificationProblem: verified.problem, overrideReason } : {}),
        }, tx);
        transactionId = payment.transactionId;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new HttpError(409, "BINANCE_TRANSACTION_USED", "This Binance transaction ID is already attached to another payment.");
      throw error;
    }
    // An administrator's confirmation may create the provider account, as an approval does.
    const fulfilment = await startCredit(transactionId, { actorId, from: ["PENDING"], provisionIfNeeded: true, notes: "Binance payment confirmed by an administrator." });
    return { fulfilment };
  }

  async function reject(id: string, actorId: string, rawReason: unknown) {
    const reason = typeof rawReason === "string" ? rawReason.trim() : "";
    if (reason.length < 3 || reason.length > 500) throw badRequest("Give a reason of 3 to 500 characters.", "INVALID_REASON");
    await db.$transaction(async (tx) => {
      const payment = await tx.binancePayment.findUnique({ where: { id }, include });
      if (!payment) throw notFound();
      if (payment.status === "REJECTED" && payment.transaction.status === "REJECTED") return;
      if (payment.status === "PAID") throw new HttpError(409, "PAYMENT_ALREADY_PAID", "A confirmed payment cannot be rejected; correct its transaction instead.");
      if (!["PENDING", "REVIEW_REQUIRED", "CANCELLED"].includes(payment.transaction.status)) {
        throw new HttpError(409, "PAYMENT_NOT_REJECTABLE", "This payment's transaction cannot be rejected from its current state.");
      }
      const rejected = await tx.binancePayment.updateMany({
        where: { id, status: payment.status },
        data: { status: "REJECTED", reviewReason: reason, reviewedById: actorId, reviewedAt: now(), ...CLOSED },
      });
      if (rejected.count !== 1) throw changed();
      const transaction = await tx.transaction.updateMany({ where: { id: payment.transactionId, status: payment.transaction.status }, data: { status: "REJECTED", adminNotes: reason } });
      if (transaction.count !== 1) throw changed();
      await releaseCoupon(deps, tx, payment.transactionId);
      await audit(actorId, "BINANCE_PAYMENT_REJECTED", { paymentId: id, transactionId: payment.transactionId, reason, previousPaymentStatus: payment.status }, tx);
    });
  }

  /**
   * Retries the credit for a paid order. Allowed when the last attempt certainly sent nothing:
   * FAILED, or a review that never reached the credit (no provider write exists).
   */
  async function retryFulfilment(id: string, actorId: string, notes: string) {
    const payment = await load(id);
    if (payment.status !== "PAID") throw new HttpError(409, "PAYMENT_NOT_PAID", "Only a confirmed payment can be credited.");
    let from: "FAILED";
    if (payment.transaction.status === "FAILED") {
      from = "FAILED";
    } else if (payment.transaction.status === "REVIEW_REQUIRED" && await db.providerAction.count({ where: { transactionId: payment.transactionId } }) === 0) {
      const moved = await db.transaction.updateMany({ where: { id: payment.transactionId, status: "REVIEW_REQUIRED" }, data: { status: "FAILED" } });
      if (moved.count !== 1) throw changed();
      from = "FAILED";
    } else {
      throw new HttpError(409, "USE_TRANSACTION_CORRECTION", "A provider write exists for this order; settle it from the transaction's status correction.");
    }
    let outcome = "SUCCESS";
    try {
      await fulfilment.fulfil(payment.transactionId, { actorId, from: [from], provisionIfNeeded: true, notes });
    } catch (error) {
      outcome = error instanceof HttpError ? error.code : "ERROR";
      throw error;
    } finally {
      await audit(actorId, "BINANCE_PAYMENT_FULFILMENT_RETRIED", { paymentId: id, transactionId: payment.transactionId, notes, outcome });
    }
  }

  async function proofImage(id: string) {
    const image = await db.paymentProofImage.findUnique({ where: { paymentId: id } });
    if (!image) throw new HttpError(404, "NOT_FOUND", "No screenshot was sent for this payment.");
    return { bytes: Buffer.from(image.bytes), mimeType: image.mimeType };
  }

  return {
    assertCreditsEnabled, create, get, active, markPaid, cancel, submitTransactionProof, submitScreenshotProof,
    runOnce, verifyDue, recoverPaid, recheck, confirm, reject, retryFulfilment, proofImage,
  };
}

export type BinancePayments = ReturnType<typeof createBinancePayments>;

// One client per fetch implementation, so the worker and the routes share one rate-limit back-off.
const clients = new WeakMap<typeof fetch, BinancePayClient>();

/** The client, settings, and payment service wired together, as the routes and the worker use them. */
export function createBinance(deps: Pick<AppDeps, "db" | "config" | "now" | "fetch">, fulfilment: Fulfilment) {
  const client = clients.get(deps.fetch) ?? createBinancePayClient(deps);
  clients.set(deps.fetch, client);
  const settings = createBinanceSettings(deps, client);
  return { client, settings, payments: createBinancePayments(deps, fulfilment, settings, client) };
}

/** Runs the worker every few seconds; checks are due 5 and 25 seconds after a customer says they paid. */
export function startBinanceWorker(payments: BinancePayments, intervalMs = 5_000) {
  let running: Promise<unknown> | null = null;
  const timer = setInterval(() => {
    if (running) return;
    running = payments.runOnce().finally(() => { running = null; });
  }, intervalMs);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await running;
  };
}
