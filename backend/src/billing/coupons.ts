import { randomBytes } from "node:crypto";
import { Prisma, type Coupon, type PrismaClient } from "@prisma/client";
import type { AppDeps } from "../deps.ts";
import { badRequest, HttpError } from "../http/errors.ts";
import { transactionStatus } from "../http/mappers.ts";
import { MAX_FUTURE_MS, paginationMeta, parseIsoDate } from "../http/validation.ts";
import { couponPrice, formatUsdCents, listRateCents } from "./pricing.ts";

// Percentage coupons for paid top-ups. A purchase reserves a use; payment consumes it; a
// cancelled or expired payment releases it. Reserved and consumed uses count against the
// limits, released ones do not. Prices are always computed here, never taken from a request.

type CouponDeps = Pick<AppDeps, "db" | "now">;
type Db = PrismaClient | Prisma.TransactionClient;

export const COUPON_CODE_PATTERN = /^[A-Z0-9_-]{4,32}$/u;
export const COUPON_MIN_GB = 1;
export const COUPON_MAX_GB = 100;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function normalizeCouponCode(value: unknown) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

/** Four groups of four from an unambiguous 32-letter alphabet: 80 bits, no bias. */
export function generateCouponCode() {
  const bytes = randomBytes(16);
  const characters = [...bytes].map((byte) => CODE_ALPHABET[byte & 31]);
  return [0, 4, 8, 12].map((start) => characters.slice(start, start + 4).join("")).join("-");
}

export type CouponConfig = {
  code: string;
  label: string | null;
  discountPercent: number;
  minimumRateCents: number;
  minTrafficGb: number;
  maxTrafficGb: number;
  startsAt: Date | null;
  endsAt: Date | null;
  maxUses: number | null;
  perUserLimit: number;
  enabled: boolean;
};

const NUMBER_FIELDS = {
  discountPercent: "discountPercent", minimumRateCents: "minimumRateCents",
  minTrafficGB: "minTrafficGb", maxTrafficGB: "maxTrafficGb", perUserLimit: "perUserLimit",
} as const;
const REQUIRED_ON_CREATE = Object.keys(NUMBER_FIELDS);
/** Once a coupon has been used, changing these would rewrite the terms customers paid under. */
const FROZEN_AFTER_USE = ["code", "label", "discountPercent", "minimumRateCents", "minTrafficGb", "maxTrafficGb", "startsAt", "maxUses", "perUserLimit"] as const;

function integerField(value: unknown, name: string) {
  if (typeof value !== "number" || !Number.isInteger(value)) throw badRequest(`${name} must be a whole number.`, "INVALID_COUPON");
  return value;
}

function dateField(value: unknown, name: string) {
  if (value === null || value === "") return null;
  return parseIsoDate(value, name, "INVALID_COUPON");
}

/** The fields present in an admin request body, converted. Absent fields stay absent. */
export function parseCouponBody(body: unknown, mode: "create" | "update") {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw badRequest("A coupon object is required.", "INVALID_COUPON");
  const input = body as Record<string, unknown>;
  const parsed: Partial<CouponConfig> = {};
  if (mode === "create") {
    const missing = REQUIRED_ON_CREATE.filter((field) => input[field] === undefined || input[field] === null);
    if (missing.length) throw badRequest(`Missing ${missing.join(", ")}.`, "INVALID_COUPON");
  }
  for (const [field, key] of Object.entries(NUMBER_FIELDS)) {
    if (input[field] !== undefined) parsed[key] = integerField(input[field], field);
  }
  if (input.maxUses !== undefined) parsed.maxUses = input.maxUses === null || input.maxUses === "" ? null : integerField(input.maxUses, "maxUses");
  if (input.startsAt !== undefined) parsed.startsAt = dateField(input.startsAt, "startsAt");
  if (input.endsAt !== undefined) parsed.endsAt = dateField(input.endsAt, "endsAt");
  if (input.label !== undefined) {
    if (input.label !== null && typeof input.label !== "string") throw badRequest("label must be text.", "INVALID_COUPON");
    const label = typeof input.label === "string" ? input.label.trim() : "";
    if (label.length > 100) throw badRequest("label must be at most 100 characters.", "INVALID_COUPON");
    parsed.label = label || null;
  }
  if (input.code !== undefined && input.code !== null && input.code !== "") {
    if (typeof input.code !== "string") throw badRequest("code must be text.", "INVALID_COUPON");
    const code = normalizeCouponCode(input.code);
    if (!COUPON_CODE_PATTERN.test(code)) throw badRequest("code must be 4 to 32 letters, digits, hyphens, or underscores.", "INVALID_COUPON");
    parsed.code = code;
  }
  if (input.enabled !== undefined) {
    if (typeof input.enabled !== "boolean") throw badRequest("enabled must be true or false.", "INVALID_COUPON");
    parsed.enabled = input.enabled;
  }
  return parsed;
}

export function validateCouponConfig(config: CouponConfig, now: Date, options: { allowPastEnd: boolean; termsFrozen?: boolean }) {
  const fail = (message: string) => { throw badRequest(message, "INVALID_COUPON"); };
  const latest = now.getTime() + MAX_FUTURE_MS;
  if ((config.startsAt && config.startsAt.getTime() > latest) || (config.endsAt && config.endsAt.getTime() > latest)) fail("Dates must be within five years.");
  if (config.startsAt && config.endsAt && config.endsAt <= config.startsAt) fail("endsAt must be after startsAt.");
  if (config.endsAt && !options.allowPastEnd && config.endsAt <= now) fail("endsAt must be in the future.");
  // A used coupon's terms were valid when customers paid under them; later price changes must not lock the operator out.
  if (options.termsFrozen) return;
  if (config.discountPercent < 1 || config.discountPercent > 100) fail("discountPercent must be between 1 and 100.");
  if (config.minTrafficGb < COUPON_MIN_GB || config.maxTrafficGb > COUPON_MAX_GB || config.minTrafficGb > config.maxTrafficGb) {
    fail(`The traffic range must lie within ${COUPON_MIN_GB}–${COUPON_MAX_GB} GB, minimum first.`);
  }
  // The lowest list rate in the range is at its largest amount; a floor at or above it would never discount.
  const lowestRate = listRateCents(config.maxTrafficGb);
  if (config.minimumRateCents < 1 || config.minimumRateCents >= lowestRate) fail(`minimumRateCents must be between 1 and ${lowestRate - 1} for this range.`);
  if (config.maxUses !== null && (config.maxUses < 1 || config.maxUses > 1_000_000)) fail("maxUses must be between 1 and 1,000,000, or empty for unlimited.");
  if (config.perUserLimit < 1 || config.perUserLimit > 100) fail("perUserLimit must be between 1 and 100.");
  if (config.maxUses !== null && config.perUserLimit > config.maxUses) fail("perUserLimit cannot exceed maxUses.");
}

export type UsageCounts = { reserved: number; consumed: number; released: number };
const NO_USAGE: UsageCounts = { reserved: 0, consumed: 0, released: 0 };

export function couponStatus(coupon: Coupon, counts: UsageCounts, now: Date) {
  if (!coupon.enabled) return "DISABLED";
  if (coupon.startsAt && coupon.startsAt > now) return "SCHEDULED";
  if (coupon.endsAt && coupon.endsAt <= now) return "EXPIRED";
  if (coupon.maxUses !== null && counts.reserved + counts.consumed >= coupon.maxUses) return "EXHAUSTED";
  return "ACTIVE";
}

export function publicCoupon(coupon: Coupon, counts: UsageCounts, now: Date) {
  const counted = counts.reserved + counts.consumed;
  return {
    id: coupon.id, code: coupon.code, label: coupon.label, discountPercent: coupon.discountPercent, minimumRateCents: coupon.minimumRateCents,
    minTrafficGB: coupon.minTrafficGb, maxTrafficGB: coupon.maxTrafficGb,
    startsAt: coupon.startsAt?.toISOString() ?? null, endsAt: coupon.endsAt?.toISOString() ?? null,
    maxUses: coupon.maxUses, perUserLimit: coupon.perUserLimit, enabled: coupon.enabled,
    createdAt: coupon.createdAt.toISOString(), updatedAt: coupon.updatedAt.toISOString(),
    status: couponStatus(coupon, counts, now),
    usage: { ...counts, counted, remaining: coupon.maxUses === null ? null : Math.max(0, coupon.maxUses - counted) },
  };
}

/** Customers see one message for every refusal, so codes cannot be probed for their terms. */
const unavailable = () => new HttpError(409, "COUPON_UNAVAILABLE", "This coupon cannot be used for this purchase.");

export function parsePurchaseAmount(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < COUPON_MIN_GB || value > COUPON_MAX_GB) {
    throw badRequest(`Choose a whole number of GB from ${COUPON_MIN_GB} to ${COUPON_MAX_GB}.`, "INVALID_AMOUNT");
  }
  return value;
}

export function createCouponService(deps: CouponDeps) {
  const { db } = deps;

  async function countsFor(client: Db, couponIds: string[]) {
    const counts = new Map<string, UsageCounts>(couponIds.map((id) => [id, { ...NO_USAGE }]));
    if (!couponIds.length) return counts;
    const groups = await client.couponUsage.groupBy({ by: ["couponId", "status"], where: { couponId: { in: couponIds } }, _count: { _all: true } });
    for (const group of groups) {
      const entry = counts.get(group.couponId)!;
      entry[group.status.toLowerCase() as keyof UsageCounts] = group._count._all;
    }
    return counts;
  }

  /** Throws the generic refusal unless this user may use the coupon for this amount right now. */
  async function assertEligible(client: Db, coupon: Coupon | null, userId: string, amountGb: number) {
    const now = deps.now();
    if (!coupon || !coupon.enabled) throw unavailable();
    if ((coupon.startsAt && coupon.startsAt > now) || (coupon.endsAt && coupon.endsAt <= now)) throw unavailable();
    if (amountGb < coupon.minTrafficGb || amountGb > coupon.maxTrafficGb) throw unavailable();
    const price = couponPrice(amountGb, coupon.discountPercent, coupon.minimumRateCents);
    if (price.discountAmountCents <= 0) throw unavailable();
    const active = { couponId: coupon.id, status: { in: ["RESERVED" as const, "CONSUMED" as const] } };
    const [total, mine] = await Promise.all([
      client.couponUsage.count({ where: active }),
      client.couponUsage.count({ where: { ...active, userId } }),
    ]);
    if (coupon.maxUses !== null && total >= coupon.maxUses) throw unavailable();
    if (mine >= coupon.perUserLimit) throw unavailable();
    return price;
  }

  async function create(actorId: string, body: unknown) {
    const parsed = parseCouponBody(body, "create");
    const config: CouponConfig = {
      code: parsed.code ?? "", label: parsed.label ?? null,
      discountPercent: parsed.discountPercent!, minimumRateCents: parsed.minimumRateCents!,
      minTrafficGb: parsed.minTrafficGb!, maxTrafficGb: parsed.maxTrafficGb!,
      startsAt: parsed.startsAt ?? null, endsAt: parsed.endsAt ?? null,
      maxUses: parsed.maxUses ?? null, perUserLimit: parsed.perUserLimit!, enabled: parsed.enabled ?? true,
    };
    validateCouponConfig(config, deps.now(), { allowPastEnd: false });
    const generated = !parsed.code;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = generated ? generateCouponCode() : config.code;
      try {
        const coupon = await db.$transaction(async (tx) => {
          const created = await tx.coupon.create({ data: {
            ...config, code, createdById: actorId,
            ...(config.enabled ? {} : { disabledAt: deps.now(), disabledById: actorId }),
          } });
          await tx.auditLog.create({ data: { userId: actorId, action: "COUPON_CREATED", metadata: { couponId: created.id, code, discountPercent: config.discountPercent, minimumRateCents: config.minimumRateCents, maxUses: config.maxUses } } });
          return created;
        });
        return publicCoupon(coupon, NO_USAGE, deps.now());
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
        if (!generated) throw new HttpError(409, "COUPON_CODE_EXISTS", "A coupon with this code already exists.");
      }
    }
    throw new HttpError(503, "COUPON_CODE_UNAVAILABLE", "Could not generate a unique coupon code. Try again.");
  }

  async function update(id: string, actorId: string, body: unknown) {
    const parsed = parseCouponBody(body, "update");
    if (Object.keys(parsed).length === 0) throw badRequest("Change at least one field.", "INVALID_COUPON");
    try {
      const coupon = await db.$transaction(async (tx) => {
        // Bumping the version locks the row, so no reservation can slip in while the terms change.
        const current = await tx.coupon.update({ where: { id }, data: { version: { increment: 1 } } }).catch((error: unknown) => {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") throw new HttpError(404, "NOT_FOUND", "Coupon not found.");
          throw error;
        });
        const used = await tx.couponUsage.count({ where: { couponId: id } });
        if (used > 0) {
          const changed = FROZEN_AFTER_USE.filter((field) => {
            if (parsed[field] === undefined) return false;
            const before = current[field], after = parsed[field];
            return before instanceof Date || after instanceof Date ? before?.valueOf() !== after?.valueOf() : before !== after;
          });
          if (changed.length) throw new HttpError(409, "COUPON_LOCKED", `This coupon has been used, so only enabled and endsAt can change (not ${changed.join(", ")}).`);
        }
        const next: CouponConfig = {
          code: parsed.code ?? current.code, label: parsed.label !== undefined ? parsed.label : current.label,
          discountPercent: parsed.discountPercent ?? current.discountPercent, minimumRateCents: parsed.minimumRateCents ?? current.minimumRateCents,
          minTrafficGb: parsed.minTrafficGb ?? current.minTrafficGb, maxTrafficGb: parsed.maxTrafficGb ?? current.maxTrafficGb,
          startsAt: parsed.startsAt !== undefined ? parsed.startsAt : current.startsAt, endsAt: parsed.endsAt !== undefined ? parsed.endsAt : current.endsAt,
          maxUses: parsed.maxUses !== undefined ? parsed.maxUses : current.maxUses, perUserLimit: parsed.perUserLimit ?? current.perUserLimit,
          enabled: parsed.enabled ?? current.enabled,
        };
        // An end date may be moved into the past: that is how an operator expires a coupon now.
        validateCouponConfig(next, deps.now(), { allowPastEnd: true, termsFrozen: used > 0 });
        const toggled = next.enabled !== current.enabled;
        const updated = await tx.coupon.update({ where: { id }, data: {
          ...next,
          ...(toggled ? (next.enabled ? { disabledAt: null, disabledById: null } : { disabledAt: deps.now(), disabledById: actorId }) : {}),
        } });
        await tx.auditLog.create({ data: { userId: actorId, action: next.enabled ? "COUPON_UPDATED" : "COUPON_DISABLED", metadata: {
          couponId: id, hasUsage: used > 0, fields: Object.keys(parsed),
          previous: { enabled: current.enabled, endsAt: current.endsAt?.toISOString() ?? null, discountPercent: current.discountPercent, maxUses: current.maxUses },
          next: { enabled: next.enabled, endsAt: next.endsAt?.toISOString() ?? null, discountPercent: next.discountPercent, maxUses: next.maxUses },
        } } });
        return updated;
      });
      return publicCoupon(coupon, (await countsFor(db, [id])).get(id)!, deps.now());
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new HttpError(409, "COUPON_CODE_EXISTS", "A coupon with this code already exists.");
      throw error;
    }
  }

  async function list(options: { page: number; limit: number; skip: number; search?: string }) {
    const search = options.search?.trim().slice(0, 120);
    const where: Prisma.CouponWhereInput = search
      ? { OR: [{ code: { contains: search.toUpperCase() } }, { label: { contains: search, mode: "insensitive" } }] }
      : {};
    const [total, coupons] = await Promise.all([
      db.coupon.count({ where }),
      db.coupon.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: options.skip, take: options.limit }),
    ]);
    const counts = await countsFor(db, coupons.map((coupon) => coupon.id));
    const now = deps.now();
    return { coupons: coupons.map((coupon) => publicCoupon(coupon, counts.get(coupon.id)!, now)), pagination: paginationMeta(options.page, options.limit, total) };
  }

  async function usages(id: string, options: { page: number; limit: number; skip: number }) {
    if (!(await db.coupon.findUnique({ where: { id } }))) throw new HttpError(404, "NOT_FOUND", "Coupon not found.");
    const where = { couponId: id };
    const [total, rows] = await Promise.all([
      db.couponUsage.count({ where }),
      db.couponUsage.findMany({
        where, orderBy: [{ reservedAt: "desc" }, { id: "desc" }], skip: options.skip, take: options.limit,
        include: { user: { select: { id: true, email: true, fullName: true } }, transaction: { include: { binancePayment: true } } },
      }),
    ]);
    return {
      usages: rows.map((usage) => ({
        id: usage.id, status: usage.status,
        reservedAt: usage.reservedAt.toISOString(), consumedAt: usage.consumedAt?.toISOString() ?? null, releasedAt: usage.releasedAt?.toISOString() ?? null,
        user: { id: usage.user.id, email: usage.user.email, fullName: usage.user.fullName ?? "" },
        // The Binance order behind the use; the transaction stands in for older, non-Binance uses.
        binancePayment: {
          id: usage.transaction.binancePayment?.id ?? usage.transactionId, transactionId: usage.transactionId, amountGB: usage.amountGb,
          listAmountCents: usage.listAmountCents, discountAmountCents: usage.discountAmountCents, baseAmountCents: usage.payableAmountCents,
          expectedAmountMills: usage.transaction.binancePayment?.expectedAmountMills ?? null,
          status: usage.transaction.binancePayment?.status ?? transactionStatus(usage.transaction.status).toUpperCase(),
          createdAt: usage.transaction.createdAt.toISOString(),
        },
      })),
      pagination: paginationMeta(options.page, options.limit, total),
    };
  }

  /** Read-only price preview. The reservation re-checks everything under the coupon's row lock. */
  async function quote(userId: string, amountGb: number, rawCode: unknown) {
    const code = normalizeCouponCode(rawCode);
    if (!COUPON_CODE_PATTERN.test(code)) throw unavailable();
    const coupon = await db.coupon.findUnique({ where: { code } });
    const price = await assertEligible(db, coupon, userId, amountGb);
    return {
      amountGB: amountGb,
      listRateUsd: formatUsdCents(price.listRateCents), listAmountUsd: formatUsdCents(price.listAmountCents),
      discountAmountUsd: formatUsdCents(price.discountAmountCents), payableAmountUsd: formatUsdCents(price.payableAmountCents),
      effectiveRateUsd: formatUsdCents(price.effectiveRateCents),
      coupon: { code: coupon!.code, discountPercent: coupon!.discountPercent, minimumRateUsd: formatUsdCents(coupon!.minimumRateCents) },
    };
  }

  return { create, update, list, usages, quote, assertEligible };
}

export type CouponService = ReturnType<typeof createCouponService>;

/**
 * Reserves one use for a payment, inside the caller's database transaction so the payment and
 * its reservation are created together. Bumping the coupon's version takes its row lock first,
 * so concurrent reservations count existing uses one at a time and limits cannot be overshot.
 */
export async function reserveCoupon(deps: CouponDeps, tx: Prisma.TransactionClient, input: { userId: string; transactionId: string; amountGb: number; code: unknown }) {
  const code = normalizeCouponCode(input.code);
  if (!COUPON_CODE_PATTERN.test(code)) throw unavailable();
  const locked = await tx.coupon.updateMany({ where: { code }, data: { version: { increment: 1 } } });
  if (locked.count !== 1) throw unavailable();
  const coupon = await tx.coupon.findUnique({ where: { code } });
  const price = await createCouponService(deps).assertEligible(tx, coupon, input.userId, input.amountGb);
  const usage = await tx.couponUsage.create({ data: {
    couponId: coupon!.id, userId: input.userId, transactionId: input.transactionId, amountGb: input.amountGb,
    listAmountCents: price.listAmountCents, discountAmountCents: price.discountAmountCents, payableAmountCents: price.payableAmountCents,
    reservedAt: deps.now(),
  } });
  return { usage, price, coupon: coupon! };
}

/**
 * Payment received. A use released by an expired payment is consumed again if the money arrives
 * late; the customer paid, so the discount is honoured even if that takes the coupon past its limit.
 */
export async function consumeCoupon(deps: CouponDeps, client: Db, transactionId: string) {
  const result = await client.couponUsage.updateMany({ where: { transactionId, status: { in: ["RESERVED", "RELEASED"] } }, data: { status: "CONSUMED", consumedAt: deps.now(), releasedAt: null } });
  return result.count;
}

/** The payment was cancelled, rejected, or expired unpaid; the use returns to the pool. */
export async function releaseCoupon(deps: CouponDeps, client: Db, transactionId: string) {
  const result = await client.couponUsage.updateMany({ where: { transactionId, status: "RESERVED" }, data: { status: "RELEASED", releasedAt: deps.now() } });
  return result.count;
}
