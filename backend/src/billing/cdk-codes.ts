import { createHmac, randomBytes } from "node:crypto";
import { decryptWithKey, encryptWithKey, purposeKey } from "../secrets.ts";

// Recharge codes: "OP", the code's traffic in GB, and seven groups of four characters from a
// 32-symbol alphabet without 0, 1, I, or O, e.g. OP25-7KQ2-M9XD-…: 140 bits of randomness.
// The whole normalized code, amount included, is what the lookup hashes, so a code typed with
// the wrong amount is simply not found; the credit always comes from the stored batch amount.
// Codes issued before this format ("CDK-" and 32 hex digits, 128 bits) stay redeemable.
// Stored encrypted, found by a keyed hash of the normalized code, and shown masked.

export const CDK_PREFIX = "OP";
const LEGACY_PREFIX = "CDK";
/** Unambiguous symbols: 32 of them, so one random byte masked to 5 bits picks one without bias. */
export const CDK_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const RANDOM_LENGTH = 28;
const GROUP = 4;
/** The format holds up to three amount digits, so a later change of the per-code limit never invalidates issued codes. */
const MAX_FORMAT_GB = 999;
const PATTERN = /^OP([1-9][0-9]{0,2})([2-9A-HJ-NP-Z]{28})$/u;
const LEGACY_PATTERN = /^CDK([0-9A-F]{32})$/u;
const MASK = "••••";

export type ParsedCdkCode =
  | { format: "op"; amountGb: number; random: string }
  | { format: "legacy"; amountGb: null; random: string };

/** Splits a normalized code. The random part has a fixed length, so the amount digits are never ambiguous. */
export function parseCdkCode(normalized: string): ParsedCdkCode | null {
  const current = PATTERN.exec(normalized);
  if (current) return { format: "op", amountGb: Number(current[1]), random: current[2] };
  const legacy = LEGACY_PATTERN.exec(normalized);
  return legacy ? { format: "legacy", amountGb: null, random: legacy[1] } : null;
}

export function generateCdkCode(amountGb: number) {
  if (!Number.isInteger(amountGb) || amountGb < 1 || amountGb > MAX_FORMAT_GB) throw new RangeError("A recharge code holds a whole number of GB from 1 to 999.");
  const random = Array.from(randomBytes(RANDOM_LENGTH), (byte) => CDK_ALPHABET[byte & 31]).join("");
  return formatCdkCode(`${CDK_PREFIX}${amountGb}${random}`);
}

/** Case, spaces, and dashes do not matter when a customer types a code. */
export function normalizeCdkCode(raw: unknown) {
  return typeof raw === "string" && raw.length <= 200 ? raw.trim().toUpperCase().replace(/[^A-Z0-9]/gu, "") : "";
}

export const isValidCdkCode = (normalized: string) => parseCdkCode(normalized) !== null;

function parsed(normalized: string) {
  const code = parseCdkCode(normalized);
  if (!code) throw new Error("Not a recharge code.");
  return code;
}

const groups = (random: string) => random.match(new RegExp(`.{${GROUP}}`, "gu"))!;
const head = (code: ParsedCdkCode) => code.format === "op" ? `${CDK_PREFIX}${code.amountGb}` : LEGACY_PREFIX;

export function formatCdkCode(normalized: string) {
  const code = parsed(normalized);
  return [head(code), ...groups(code.random)].join("-");
}

/**
 * What a list may show and search without decrypting: the last four characters, after the
 * amount prefix for current codes ("OP25-M9XD"). Legacy rows hold the last four alone.
 */
export function cdkSuffix(normalized: string) {
  const code = parsed(normalized);
  const last = code.random.slice(-GROUP);
  return code.format === "op" ? `${head(code)}-${last}` : last;
}

/** The prefix and last four characters; every other group is hidden. */
export function maskCdkCode(suffix: string) {
  const split = suffix.lastIndexOf("-");
  const [prefix, last] = split === -1 ? [LEGACY_PREFIX, suffix] : [suffix.slice(0, split), suffix.slice(split + 1)];
  const hidden = (prefix === LEGACY_PREFIX ? 32 : RANDOM_LENGTH) / GROUP - 1;
  return [prefix, ...Array.from({ length: hidden }, () => MASK), last].join("-");
}

export function cdkKeys(masterHex: string) {
  return { encryption: purposeKey(masterHex, "cdk-encrypt"), lookup: purposeKey(masterHex, "cdk-lookup") };
}
export type CdkKeys = ReturnType<typeof cdkKeys>;

export const cdkLookup = (normalized: string, keys: CdkKeys) => createHmac("sha256", keys.lookup).update(normalized).digest("hex");
export const encryptCdkCode = (normalized: string, keys: CdkKeys) => encryptWithKey(formatCdkCode(normalized), keys.encryption);
export const decryptCdkCode = (stored: string, keys: CdkKeys) => decryptWithKey(stored, keys.encryption);

/** What the console and customer see. A claimed code's state follows its transaction. */
export type CdkDisplayStatus = "ACTIVE" | "PROCESSING" | "RESOLVING" | "REDEEMED" | "DISABLED" | "REVIEW_REQUIRED" | "EXPIRED";

export function cdkDisplayStatus(code: { status: string; expiresAt: Date | null }, transactionStatus: string | null | undefined, now: Date): CdkDisplayStatus {
  if (code.status === "DISABLED") return "DISABLED";
  if (code.status === "ACTIVE") return code.expiresAt && code.expiresAt <= now ? "EXPIRED" : "ACTIVE";
  // Claimed with no transaction only happens if the transaction was deleted; the code is spent either way.
  if (!transactionStatus) return "REDEEMED";
  switch (transactionStatus) {
    case "APPROVED": case "CANCELLED": case "REJECTED": return "REDEEMED";
    case "REVIEW_REQUIRED": case "FAILED": return "REVIEW_REQUIRED";
    default: return "PROCESSING";
  }
}

/** Transaction statuses behind each claimed display status, for list filters. */
export const CLAIMED_STATUS_FILTER = {
  PROCESSING: ["PENDING", "PROCESSING"],
  REVIEW_REQUIRED: ["REVIEW_REQUIRED", "FAILED"],
  REDEEMED: ["APPROVED", "CANCELLED", "REJECTED"],
  RESOLVING: [],
} as const;
