import { badRequest } from "./errors.ts";

/** `?page=&limit=` with the same bounds on every list endpoint. */
export function parsePagination(query: Record<string, unknown>) {
  const page = Number(query.page ?? 1);
  const limit = Number(query.limit ?? 20);
  if (!Number.isInteger(page) || page < 1 || page > 100000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw badRequest("Invalid page or limit.", "INVALID_PAGINATION");
  }
  return { page, limit, skip: (page - 1) * limit };
}

export function paginationMeta(page: number, limit: number, total: number) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/u;
/** Admin-set dates may lie at most this far ahead. */
export const MAX_FUTURE_MS = 5 * 366 * 24 * 60 * 60 * 1000;

/** An ISO 8601 date-time with a zone, such as the console's `toISOString()` output. */
export function parseIsoDate(value: unknown, name: string, code: string) {
  if (typeof value !== "string" || !ISO_DATE.test(value) || Number.isNaN(Date.parse(value))) throw badRequest(`${name} must be an ISO 8601 date and time with a zone.`, code);
  return new Date(value);
}

/** Operator decisions that change money or provider state must carry a written reason. */
export function requireAdminNote(body: unknown, minLength = 10) {
  const notes = (body as { adminNotes?: unknown } | null)?.adminNotes;
  if (typeof notes !== "string" || notes.trim().length < minLength || notes.length > 1000) {
    throw badRequest(`An admin note of ${minLength} to 1000 characters is required.`, "INVALID_ADMIN_NOTE");
  }
  return notes.trim();
}
