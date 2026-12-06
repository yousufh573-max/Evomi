import assert from "node:assert/strict";
import { test } from "node:test";
import { validAdminPasswordHash } from "../src/auth/password-hash.ts";
import { hashPassword, verifyPassword } from "../src/auth/password-hash.ts";
import { normalizeEmail } from "../src/auth/session.ts";

test("administrator credentials use normalized email and a validated bcrypt hash", async () => {
  const hash = await hashPassword("a-long-test-password");
  assert.equal(normalizeEmail("  ADMIN@Example.COM  "), "admin@example.com");
  assert.equal(validAdminPasswordHash(hash), true);
  assert.equal(await verifyPassword("a-long-test-password", hash), true);
  assert.equal(await verifyPassword("not-the-password", hash), false);
  assert.equal(validAdminPasswordHash("a-long-test-password"), false);
  assert.equal(validAdminPasswordHash(hash.replace("$12$", "$10$")), false);
  assert.equal(validAdminPasswordHash(`${hash}extra`), false);
});
