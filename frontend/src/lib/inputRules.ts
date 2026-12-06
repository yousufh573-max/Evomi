// The limits the server enforces on what people type, in one place. Forms take their HTML constraints from here
// and show `hint` in a tooltip, so a rule is known before submitting instead of learned from an error.
// backend/test/contracts.test.ts checks these numbers against the server's own.

export interface TextRule {
  minLength: number;
  maxLength: number;
  hint: string;
}

export interface NumberRule {
  min: number;
  max: number;
  step: number;
  hint: string;
}

const text = (minLength: number, maxLength: number, hint: string): TextRule => ({ minLength, maxLength, hint });
const whole = (min: number, max: number, hint: string): NumberRule => ({ min, max, step: 1, hint });

export const inputRules = {
  // Admin notes go to the audit log. Routine actions need any note; corrections and settlements need a real one.
  adminNote: text(1, 1000, 'Required: 1 to 1000 characters. Saved to the audit log.'),
  adminInvestigationNote: text(10, 1000, 'Required: 10 to 1000 characters explaining what you checked. Saved to the audit log.'),
  trafficAdjustment: whole(1, 100, 'A whole number of GB from 1 to 100 per adjustment.'),
  password: text(8, 128, '8 to 128 characters.'),
  fullName: text(1, 120, 'Up to 120 characters.'),
  email: text(3, 254, 'A valid email address, up to 254 characters.'),
  binanceRejectionReason: text(3, 500, 'Required: 3 to 500 characters. The customer sees this reason.'),
  binanceTransactionId: text(6, 128, '6 to 128 letters, digits, hyphens, or underscores, as shown in the payment details.'),
  binancePayId: text(1, 128, '1 to 128 visible characters, no spaces.'),
  binanceCredential: text(1, 512, '1 to 512 visible characters. Use a read-only API key.'),
  cdkQuantity: whole(1, 100, 'A whole number of codes from 1 to 100 per batch.'),
  cdkAmount: whole(1, 100, 'A whole number of GB from 1 to 100 per code. The amount becomes part of the code, e.g. OP25-….'),
  cdkLabel: text(0, 120, 'Optional, up to 120 characters. Only operators see it.'),
  cdkExpiry: { hint: 'Optional. Must be in the future and within five years.' },
  couponCode: text(4, 32, '4 to 32 letters, digits, hyphens, or underscores. Customers type this at checkout.'),
  couponLabel: text(0, 100, 'Optional, up to 100 characters. Only operators see it.'),
  couponDiscount: whole(1, 100, 'A whole percentage from 1 to 100.'),
  couponTrafficRange: whole(1, 100, 'Whole GB from 1 to 100; the minimum must not exceed the maximum.'),
  couponMaxUses: whole(1, 1_000_000, 'Total uses from 1 to 1,000,000, or empty for unlimited.'),
  couponPerUser: whole(1, 100, 'Uses per customer from 1 to 100, and no more than the total.'),
  couponMinimumRate: { hint: 'Lowest price per GB after the discount; must be below the cheapest list price in the range.' },
  couponDates: { hint: 'Optional. The end must be after the start and in the future, within five years.' },
} as const;

/** The first rule a value breaks, as a message to show before submitting; null when it is acceptable. */
export function textRuleError(label: string, value: string, rule: TextRule): string | null {
  const length = value.trim().length;
  if (length < rule.minLength) return rule.minLength === 1 ? `${label} is required.` : `${label} needs at least ${rule.minLength} characters.`;
  if (length > rule.maxLength) return `${label} can be at most ${rule.maxLength} characters.`;
  return null;
}

export function numberRuleError(label: string, value: number, rule: NumberRule): string | null {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < rule.min || value > rule.max) {
    return `${label} must be a whole number from ${rule.min} to ${rule.max.toLocaleString('en-US')}.`;
  }
  return null;
}
