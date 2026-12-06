import bcrypt from "bcryptjs";

/** New passwords use cost 12. */
export async function hashPassword(value: string) { return bcrypt.hash(value, 12); }

// A cost-12 hash of a random value nobody knows. Checking against it when an account does not exist costs the same
// time as a real check, so response timing does not tell which emails are registered.
const ABSENT_ACCOUNT_HASH = "$2b$12$kYUAV1t.mRH3kyn8AlIjY.l6VVX3H1hCK6cy35CmQBiRPtkKwJb96";

/** Whether `value` matches `hash`; with no account (`hash` undefined) it takes as long and is always false. */
export async function verifyPassword(value: string, hash: string | undefined) {
  const matches = await bcrypt.compare(value, hash ?? ABSENT_ACCOUNT_HASH);
  return hash !== undefined && matches;
}

export function validAdminPasswordHash(value: string): boolean {
  const match = /^\$2[aby]\$(\d{2})\$[./A-Za-z0-9]{53}$/u.exec(value);
  return match !== null && Number(match[1]) >= 12 && Number(match[1]) <= 15;
}
