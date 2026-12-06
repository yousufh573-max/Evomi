import assert from "node:assert/strict";
import { test } from "node:test";
import { createCipheriv, randomBytes } from "node:crypto";
import { decryptProxyKey, encryptProxyKey, isLegacyProxyKey, proxyKeyFingerprint } from "../src/secrets.ts";

test("provider proxy key is encrypted and authenticated at rest", () => {
  const key = "a".repeat(64);
  const ciphertext = encryptProxyKey("provider-secret", key);
  assert.equal(ciphertext.includes("provider-secret"), false);
  assert.equal(decryptProxyKey(ciphertext, key), "provider-secret");
  assert.throws(() => decryptProxyKey(ciphertext, "b".repeat(64)));
  assert.throws(() => decryptProxyKey(`${ciphertext}00`, key));
});

test("each encryption uses a fresh IV and the v2 purpose-key format", () => {
  const key = "a".repeat(64);
  const first = encryptProxyKey("same", key);
  const second = encryptProxyKey("same", key);
  assert.notEqual(first, second);
  assert.match(first, /^v2:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/u);
  assert.equal(isLegacyProxyKey(first), false);
});

test("legacy v1 keys made with the master key itself still decrypt", () => {
  const key = "a".repeat(64);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
  const data = Buffer.concat([cipher.update("old-key", "utf8"), cipher.final()]);
  const legacy = `v1:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${data.toString("hex")}`;
  assert.ok(isLegacyProxyKey(legacy));
  assert.equal(decryptProxyKey(legacy, key), "old-key");
  // The same bytes labelled v2 are under a different key and must not decrypt.
  assert.throws(() => decryptProxyKey(`v2:${legacy.slice(3)}`, key));
});

test("key fingerprints are keyed and stable", () => {
  assert.equal(proxyKeyFingerprint("k", "a".repeat(64)), proxyKeyFingerprint("k", "a".repeat(64)));
  assert.notEqual(proxyKeyFingerprint("k", "a".repeat(64)), proxyKeyFingerprint("k", "b".repeat(64)));
  assert.notEqual(proxyKeyFingerprint("k", "a".repeat(64)), proxyKeyFingerprint("j", "a".repeat(64)));
});

test("malformed keys and stored values are rejected", () => {
  const key = "a".repeat(64);
  for (const bad of ["", "a".repeat(63), "g".repeat(64), "a".repeat(65)]) {
    assert.throws(() => encryptProxyKey("x", bad), /not configured/u);
  }
  const [, iv, tag, data] = encryptProxyKey("x", key).split(":");
  for (const stored of [`v3:${iv}:${tag}:${data}`, `v1:${iv}:${tag}`, `v1::${tag}:${data}`, `v2:${iv}:${tag}`, "plaintext"]) {
    assert.throws(() => decryptProxyKey(stored, key), /invalid/u);
  }
});
