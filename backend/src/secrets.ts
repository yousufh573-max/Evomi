import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

function key(hex: string) {
  if (!/^[0-9a-fA-F]{64}$/u.test(hex)) {
    throw new Error("PROXY_KEY_ENCRYPTION_KEY is not configured.");
  }
  return Buffer.from(hex, "hex");
}

// Proxy keys: "v2:" ciphertext is under the "proxy-key" purpose key. "v1:" ciphertext was made
// with the master key itself before purpose keys existed; it still decrypts, and housekeeping
// re-encrypts it as v2.

export function encryptProxyKey(plain: string, keyHex: string): string {
  return `v2:${encryptWithKey(plain, purposeKey(keyHex, "proxy-key")).slice("v1:".length)}`;
}

export function decryptProxyKey(value: string, keyHex: string): string {
  if (value.startsWith("v2:")) return decryptWithKey(`v1:${value.slice("v2:".length)}`, purposeKey(keyHex, "proxy-key"));
  // Legacy v1 has the same layout under the master key, so it gets the same strict checks.
  return decryptWithKey(value, key(keyHex));
}

/** True for a proxy key still encrypted with the master key directly. */
export const isLegacyProxyKey = (value: string) => value.startsWith("v1:");

/** Short keyed fingerprint of a proxy key, so a reset can be checked without storing either key in plain text. */
export function proxyKeyFingerprint(plain: string, keyHex: string): string {
  return createHmac("sha256", purposeKey(keyHex, "proxy-key-fingerprint")).update(plain).digest("hex").slice(0, 32);
}

/**
 * A 32-byte key for one purpose, derived from the master key with HKDF-SHA256.
 * Different purposes never share key material, so a leaked lookup hash says nothing about ciphertext.
 */
export function purposeKey(masterHex: string, purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", key(masterHex), Buffer.from("opproxy/v1"), Buffer.from(purpose), 32));
}

export function encryptWithKey(plain: string, purposeKeyBytes: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", purposeKeyBytes, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptWithKey(value: string, purposeKeyBytes: Buffer): string {
  const [version, ivHex, tagHex, encryptedHex, extra] = value.split(":");
  if (version !== "v1" || extra !== undefined || !/^[0-9a-f]{24}$/u.test(ivHex ?? "") || !/^[0-9a-f]{32}$/u.test(tagHex ?? "") || !/^[0-9a-f]+$/u.test(encryptedHex ?? "")) {
    throw new Error("Stored secret is invalid.");
  }
  // A full 16-byte tag only: GCM would otherwise accept a truncated one and weaken the authentication.
  const decipher = createDecipheriv("aes-256-gcm", purposeKeyBytes, Buffer.from(ivHex, "hex"), { authTagLength: 16 });
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return decipher.update(Buffer.from(encryptedHex, "hex"), undefined, "utf8") + decipher.final("utf8");
}
