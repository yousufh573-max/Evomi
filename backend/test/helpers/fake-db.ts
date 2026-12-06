import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";

// A small in-memory stand-in for the Prisma calls the backend actually makes.
// It enforces unique constraints with real Prisma error classes, yields between
// operations so parallel requests interleave, and rolls back failed transactions.

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;
type Journal = Array<() => void>;

type ModelSpec = {
  unique: string[];
  defaults: (now: Date) => Row;
  updatedAt: boolean;
};

const id = () => randomUUID().replaceAll("-", "");

const models: Record<string, ModelSpec> = {
  user: { unique: ["id", "email"], updatedAt: true, defaults: (now) => ({ id: id(), fullName: null, role: "USER", tokenVersion: 0, createdAt: now }) },
  providerAccount: { unique: ["id", "userId", "username"], updatedAt: true, defaults: (now) => ({ id: id(), residentialMb: 0, version: 0, lastSyncAt: null, createdAt: now }) },
  providerAction: { unique: ["id", "idempotencyKey"], updatedAt: true, defaults: (now) => ({ id: id(), kind: "BALANCE_ADD", status: "PENDING", balanceMb: null, transactionId: null, nextCheckAt: null, checkAttempts: 0, evidence: null, createdAt: now }) },
  providerWriteLock: { unique: ["userId", "actionId"], updatedAt: false, defaults: () => ({}) },
  provisionAttempt: { unique: ["userId", "username"], updatedAt: true, defaults: (now) => ({ status: "PENDING", nextCheckAt: null, checkAttempts: 0, evidence: null, createdAt: now }) },
  session: { unique: ["id", "tokenHash"], updatedAt: false, defaults: (now) => ({ id: id(), tokenVersion: 0, createdAt: now }) },
  transaction: { unique: ["id"], updatedAt: true, defaults: (now) => ({
    id: id(), method: "manual", status: "PENDING", note: null, proofReference: null, adminNotes: null, failureCategory: null,
    approvedById: null, approvedAt: null, balanceBeforeMb: null, balanceAfterMb: null, fulfilAttempts: 0, createdAt: now,
  }) },
  authActivity: { unique: ["id"], updatedAt: false, defaults: (now) => ({ id: id(), userId: null, userAgent: null, timezone: null, createdAt: now }) },
  auditLog: { unique: ["id"], updatedAt: false, defaults: (now) => ({ id: id(), userId: null, metadata: null, createdAt: now }) },
  platformSettings: { unique: ["id"], updatedAt: true, defaults: () => ({ id: 1, websiteMaintenance: false, rechargeMaintenance: false }) },
  authThrottle: { unique: ["key"], updatedAt: false, defaults: () => ({ attempts: 0 }) },
  coupon: { unique: ["id", "code"], updatedAt: true, defaults: (now) => ({
    id: id(), label: null, minTrafficGb: 1, maxTrafficGb: 100, startsAt: null, endsAt: null, maxUses: null, perUserLimit: 1,
    enabled: true, version: 0, createdById: null, disabledById: null, disabledAt: null, createdAt: now,
  }) },
  couponUsage: { unique: ["id", "transactionId"], updatedAt: false, defaults: (now) => ({ id: id(), status: "RESERVED", reservedAt: now, consumedAt: null, releasedAt: null }) },
  cdkBatch: { unique: ["id"], updatedAt: false, defaults: (now) => ({ id: id(), label: null, expiresAt: null, createdById: null, createdAt: now }) },
  cdkCode: { unique: ["id", "codeLookup", "transactionId"], updatedAt: true, defaults: (now) => ({
    id: id(), expiresAt: null, status: "ACTIVE", redeemerId: null, transactionId: null, redeemedAt: null, disabledAt: null, createdAt: now,
  }) },
  binanceSettings: { unique: ["id"], updatedAt: true, defaults: () => ({ id: 1, enabled: false, payId: null, apiKeyEncrypted: null, apiSecretEncrypted: null, version: 0, updatedById: null }) },
  binancePayment: { unique: ["id", "transactionId", "providerTransactionId", "activeUserKey", "activeAmountKey", "proofTransactionId"], updatedAt: true, defaults: (now) => ({
    id: id(), discountAmountCents: 0, couponCodeSnapshot: null, couponDiscountPercent: null, couponMinimumRateCents: null, status: "AWAITING_PAYMENT",
    paidAmount: null, providerTransactionId: null, activeUserKey: null, activeAmountKey: null, checkAttempt: 0, nextCheckAt: null, lastCheckedAt: null,
    proofDeadline: null, proofType: null, proofTransactionId: null, proofSubmittedAt: null, reviewReason: null, reviewedById: null, reviewedAt: null, createdAt: now,
  }) },
  paymentProofImage: { unique: ["paymentId", "sha256"], updatedAt: false, defaults: (now) => ({ createdAt: now }) },
  notificationOutbox: { unique: ["id"], updatedAt: false, defaults: (now) => ({ id: id(), chatId: null, status: "PENDING", attempts: 0, nextAttemptAt: now, lastError: null, sentAt: null, createdAt: now }) },
};

type Relation = { model: string; kind: "one" | "many"; local: string; foreign: string };
const one = (model: string, local: string, foreign = "id"): Relation => ({ model, kind: "one", local, foreign });
const many = (model: string, foreign: string, local = "id"): Relation => ({ model, kind: "many", local, foreign });
const owner = { user: one("user", "userId") };

// The relations the backend reads, as Prisma would resolve them.
const relations: Record<string, Record<string, Relation>> = {
  user: {
    provider: one("providerAccount", "id", "userId"), provisionAttempt: one("provisionAttempt", "id", "userId"),
    transactions: many("transaction", "userId"), providerActions: many("providerAction", "userId"), couponUsages: many("couponUsage", "userId"), cdkRedemptions: many("cdkCode", "redeemerId"),
  },
  transaction: {
    ...owner, providerActions: many("providerAction", "transactionId"), cdkCode: one("cdkCode", "id", "transactionId"),
    couponUsage: one("couponUsage", "id", "transactionId"), binancePayment: one("binancePayment", "id", "transactionId"),
  },
  binancePayment: { ...owner, transaction: one("transaction", "transactionId"), proofImage: one("paymentProofImage", "id", "paymentId") },
  paymentProofImage: { payment: one("binancePayment", "paymentId") },
  providerAccount: owner, provisionAttempt: owner, session: owner, authActivity: owner, auditLog: owner,
  providerAction: { ...owner, transaction: one("transaction", "transactionId") },
  coupon: { usages: many("couponUsage", "couponId") },
  couponUsage: { ...owner, coupon: one("coupon", "couponId"), transaction: one("transaction", "transactionId") },
  cdkBatch: { codes: many("cdkCode", "batchId") },
  cdkCode: { batch: one("cdkBatch", "batchId"), redeemer: one("user", "redeemerId"), transaction: one("transaction", "transactionId") },
};

export type ModelName = keyof typeof models;

function knownError(code: "P2002" | "P2025", message: string) {
  return new Prisma.PrismaClientKnownRequestError(message, { code, clientVersion: "fake" });
}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
const clone = <T>(value: T): T => structuredClone(value);

function same(left: unknown, right: unknown) {
  if (left instanceof Date && right instanceof Date) return left.getTime() === right.getTime();
  return left === right;
}

export function createFakeDb(now: () => Date = () => new Date()) {
  const tables: Record<string, Row[]> = Object.fromEntries(Object.keys(models).map((name) => [name, []]));
  const calls: string[] = [];

  function related(model: string, row: Row, name: string) {
    const relation = relations[model]?.[name];
    if (!relation) throw new Error(`fake-db: unsupported relation ${model}.${name}`);
    const key = row[relation.local];
    const rows = key === null || key === undefined ? [] : tables[relation.model].filter((item) => same(item[relation.foreign], key));
    return { relation, rows };
  }

  function matches(model: string, row: Row, where: Where | undefined): boolean {
    for (const [key, condition] of Object.entries(where ?? {})) {
      if (key === "OR") { if (!(condition as Where[]).some((item) => matches(model, row, item))) return false; continue; }
      if (key === "AND") { if (!(condition as Where[]).every((item) => matches(model, row, item))) return false; continue; }
      if (key === "NOT") { if (matches(model, row, condition as Where)) return false; continue; }
      if (relations[model]?.[key]?.kind === "many") {
        // A to-many relation filter: some, none or every related row matches.
        const { rows } = related(model, row, key);
        const { some, none, every } = condition as { some?: Where; none?: Where; every?: Where };
        const target = relations[model][key].model;
        if (some && !rows.some((item) => matches(target, item, some))) return false;
        if (none && rows.some((item) => matches(target, item, none))) return false;
        if (every && !rows.every((item) => matches(target, item, every))) return false;
        continue;
      }
      if (relations[model]?.[key]) {
        // A to-one relation filter: the related row must exist and match.
        const { rows } = related(model, row, key);
        if (condition === null) { if (rows.length) return false; continue; }
        if (!rows[0] || !matches(relations[model][key].model, rows[0], condition as Where)) return false;
        continue;
      }
      const actual = row[key] as never;
      if (condition && typeof condition === "object" && !(condition instanceof Date)) {
        const filter = condition as Record<string, never>;
        // As in SQL, a comparison with NULL is never true.
        const ordered = ["gt", "gte", "lt", "lte"].some((operator) => operator in filter);
        if (ordered && (actual === null || actual === undefined)) return false;
        if ("in" in filter && !(filter.in as unknown[]).some((item) => same(actual, item))) return false;
        if ("notIn" in filter && (actual === null || (filter.notIn as unknown[]).some((item) => same(actual, item)))) return false;
        if ("not" in filter && (actual === null || same(actual, filter.not))) return false;
        if ("gt" in filter && !(actual > filter.gt)) return false;
        if ("gte" in filter && !(actual >= filter.gte)) return false;
        if ("lt" in filter && !(actual < filter.lt)) return false;
        if ("lte" in filter && !(actual <= filter.lte)) return false;
        if ("equals" in filter && !same(actual, filter.equals)) return false;
        const insensitive = (filter as { mode?: string }).mode === "insensitive";
        const text = (value: unknown) => insensitive ? String(value ?? "").toLowerCase() : String(value ?? "");
        if ("contains" in filter && (actual === null || !text(actual).includes(text(filter.contains)))) return false;
        if ("endsWith" in filter && (actual === null || !text(actual).endsWith(text(filter.endsWith)))) return false;
        if ("startsWith" in filter && (actual === null || !text(actual).startsWith(text(filter.startsWith)))) return false;
      } else if (!same(actual, condition)) return false;
    }
    return true;
  }

  function assertUnique(model: string, row: Row, ignore?: Row) {
    for (const field of models[model].unique) {
      if (row[field] === undefined || row[field] === null) continue;
      if (tables[model].some((other) => other !== ignore && same(other[field], row[field]))) {
        throw knownError("P2002", `Unique constraint failed on ${model}.${field}`);
      }
    }
  }

  function applyData(model: string, row: Row, data: Row) {
    for (const [key, value] of Object.entries(data)) {
      if (value && typeof value === "object" && !(value instanceof Date) && !ArrayBuffer.isView(value) && ("increment" in value || "decrement" in value || "set" in value)) {
        const change = value as { increment?: number; decrement?: number; set?: unknown };
        if (change.set !== undefined) row[key] = change.set;
        else row[key] = Number(row[key] ?? 0) + (change.increment ?? 0) - (change.decrement ?? 0);
      } else if (value !== undefined) row[key] = clone(value);
    }
    if (models[model].updatedAt) row.updatedAt = now();
  }

  function sortRows(rows: Row[], orderBy: unknown) {
    const orders = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []) as Array<Record<string, "asc" | "desc">>;
    return [...rows].sort((left, right) => {
      for (const order of orders) {
        const [field, direction] = Object.entries(order)[0];
        const a = left[field] as number, b = right[field] as number;
        if (a < b) return direction === "asc" ? -1 : 1;
        if (a > b) return direction === "asc" ? 1 : -1;
      }
      return 0;
    });
  }

  type ShapeArgs = { include?: Record<string, unknown>; select?: Record<string, unknown> };
  type RelationArgs = ShapeArgs & { where?: Where; orderBy?: unknown; take?: number };

  function resolveRelation(model: string, row: Row, name: string, option: unknown) {
    const args = (typeof option === "object" && option ? option : {}) as RelationArgs;
    const { relation, rows } = related(model, row, name);
    if (relation.kind === "one") return rows[0] ? shape(relation.model, rows[0], args) : null;
    const selected = sortRows(rows.filter((item) => matches(relation.model, item, args.where)), args.orderBy);
    return selected.slice(0, args.take ?? selected.length).map((item) => shape(relation.model, item, args));
  }

  function countRelations(model: string, row: Row, option: unknown) {
    const select = (option as { select: Record<string, boolean | { where?: Where }> }).select;
    return Object.fromEntries(Object.entries(select).map(([name, value]) => {
      const { relation, rows } = related(model, row, name);
      const where = typeof value === "object" ? value.where : undefined;
      return [name, rows.filter((item) => matches(relation.model, item, where)).length];
    }));
  }

  function shape(model: string, row: Row, args: ShapeArgs): Row {
    if (args.select) {
      return Object.fromEntries(Object.entries(args.select).filter(([, option]) => option).map(([key, option]) => {
        if (key === "_count") return [key, countRelations(model, row, option)];
        if (relations[model]?.[key]) return [key, resolveRelation(model, row, key, option)];
        return [key, clone(row[key])];
      }));
    }
    const result: Row = clone(row);
    for (const [name, option] of Object.entries(args.include ?? {})) {
      if (!option) continue;
      result[name] = name === "_count" ? countRelations(model, row, option) : resolveRelation(model, row, name, option);
    }
    return result;
  }

  function delegate(model: string, journal?: Journal) {
    const rows = () => tables[model];
    const record = (method: string) => calls.push(`${model}.${method}`);
    const undo = (step: () => void) => journal?.push(step);

    async function create(args: { data: Row; include?: Record<string, unknown>; select?: Record<string, unknown> }) {
      record("create"); await tick();
      const row: Row = { ...models[model].defaults(now()) };
      applyData(model, row, args.data);
      assertUnique(model, row);
      rows().push(row);
      undo(() => { tables[model] = rows().filter((item) => item !== row); });
      return shape(model, row, args);
    }

    async function update(args: { where: Where; data: Row }) {
      record("update"); await tick();
      const row = rows().find((item) => matches(model, item, args.where));
      if (!row) throw knownError("P2025", `${model} record to update not found`);
      const before = clone(row);
      const next = { ...row };
      applyData(model, next, args.data);
      assertUnique(model, next, row);
      Object.assign(row, next);
      undo(() => { for (const key of Object.keys(row)) delete row[key]; Object.assign(row, before); });
      return clone(row);
    }

    async function updateMany(args: { where?: Where; data: Row }) {
      record("updateMany"); await tick();
      const targets = rows().filter((item) => matches(model, item, args.where));
      for (const row of targets) {
        const before = clone(row);
        const next = { ...row };
        applyData(model, next, args.data);
        assertUnique(model, next, row);
        Object.assign(row, next);
        undo(() => { for (const key of Object.keys(row)) delete row[key]; Object.assign(row, before); });
      }
      return { count: targets.length };
    }

    async function remove(args: { where: Where }) {
      record("delete"); await tick();
      const row = rows().find((item) => matches(model, item, args.where));
      if (!row) throw knownError("P2025", `${model} record to delete not found`);
      tables[model] = rows().filter((item) => item !== row);
      undo(() => { tables[model].push(row); });
      return clone(row);
    }

    async function deleteMany(args: { where?: Where } = {}) {
      record("deleteMany"); await tick();
      const removed = rows().filter((item) => matches(model, item, args.where));
      tables[model] = rows().filter((item) => !removed.includes(item));
      undo(() => { tables[model].push(...removed); });
      return { count: removed.length };
    }

    async function findFirst(args: { where?: Where; include?: Record<string, unknown>; select?: Record<string, unknown>; orderBy?: unknown } = {}) {
      record("findFirst"); await tick();
      const row = sortRows(rows().filter((item) => matches(model, item, args.where)), args.orderBy)[0];
      return row ? shape(model, row, args) : null;
    }

    async function createMany(args: { data: Row[] }) {
      record("createMany"); await tick();
      for (const data of args.data) {
        const row: Row = { ...models[model].defaults(now()) };
        applyData(model, row, data);
        assertUnique(model, row);
        rows().push(row);
        undo(() => { tables[model] = rows().filter((item) => item !== row); });
      }
      return { count: args.data.length };
    }

    return {
      create,
      createMany,
      update,
      updateMany,
      delete: remove,
      deleteMany,
      findFirst,
      async findUnique(args: { where: Where; include?: Record<string, unknown>; select?: Record<string, unknown> }) {
        record("findUnique"); await tick();
        const row = rows().find((item) => matches(model, item, args.where));
        return row ? shape(model, row, args) : null;
      },
      async findUniqueOrThrow(args: { where: Where; include?: Record<string, unknown>; select?: Record<string, unknown> }) {
        record("findUniqueOrThrow"); await tick();
        const row = rows().find((item) => matches(model, item, args.where));
        if (!row) throw knownError("P2025", `${model} not found`);
        return shape(model, row, args);
      },
      async findMany(args: { where?: Where; orderBy?: unknown; skip?: number; take?: number; include?: Record<string, unknown>; select?: Record<string, unknown> } = {}) {
        record("findMany"); await tick();
        const sorted = sortRows(rows().filter((item) => matches(model, item, args.where)), args.orderBy);
        const start = args.skip ?? 0;
        return sorted.slice(start, args.take === undefined ? undefined : start + args.take).map((row) => shape(model, row, args));
      },
      async count(args: { where?: Where } = {}) {
        record("count"); await tick();
        return rows().filter((item) => matches(model, item, args.where)).length;
      },
      async aggregate(args: { where?: Where; _sum?: Record<string, boolean> }) {
        record("aggregate"); await tick();
        const selected = rows().filter((item) => matches(model, item, args.where));
        const _sum = Object.fromEntries(Object.keys(args._sum ?? {}).map((field) => [field, selected.length ? selected.reduce((total, item) => total + Number(item[field] ?? 0), 0) : null]));
        return { _sum };
      },
      async groupBy(args: { by: string[]; where?: Where; _count?: { _all: true } }) {
        record("groupBy"); await tick();
        const groups = new Map<string, Row>();
        for (const row of rows().filter((item) => matches(model, item, args.where))) {
          const key = JSON.stringify(args.by.map((field) => row[field]));
          const group = groups.get(key) ?? { ...Object.fromEntries(args.by.map((field) => [field, row[field]])), _count: { _all: 0 } };
          (group._count as { _all: number })._all += 1;
          groups.set(key, group);
        }
        return [...groups.values()];
      },
      async upsert(args: { where: Where; create: Row; update: Row }) {
        record("upsert"); await tick();
        const row = rows().find((item) => matches(model, item, args.where));
        if (!row) {
          const created: Row = { ...models[model].defaults(now()) };
          applyData(model, created, args.create);
          assertUnique(model, created);
          rows().push(created);
          undo(() => { tables[model] = rows().filter((item) => item !== created); });
          return clone(created);
        }
        const before = clone(row);
        applyData(model, row, args.update);
        undo(() => { for (const key of Object.keys(row)) delete row[key]; Object.assign(row, before); });
        return clone(row);
      },
    };
  }

  function client(journal?: Journal) {
    return Object.fromEntries(Object.keys(models).map((name) => [name, delegate(name, journal)]));
  }

  const db = {
    ...client(),
    calls,
    tables,
    ready: true,
    async $queryRaw() {
      calls.push("$queryRaw"); await tick();
      if (!db.ready) throw new Error("database unavailable");
      return [{ ok: 1 }];
    },
    async $transaction<T>(run: (tx: unknown) => Promise<T>): Promise<T> {
      calls.push("$transaction");
      const journal: Journal = [];
      try {
        return await run(client(journal));
      } catch (error) {
        for (const step of journal.reverse()) step();
        throw error;
      }
    },
    async $disconnect() {},
    /** Rows of one table, for assertions. */
    rows(model: ModelName) { return tables[model]; },
    /** Insert a row directly, bypassing call recording. */
    seed(model: ModelName, data: Row) {
      const row: Row = { ...models[model].defaults(now()), ...(models[model].updatedAt ? { updatedAt: now() } : {}), ...data };
      tables[model].push(row);
      return row;
    },
  };
  return db;
}

export type FakeDb = ReturnType<typeof createFakeDb>;

export const asPrisma = (db: FakeDb) => db as unknown as PrismaClient;
