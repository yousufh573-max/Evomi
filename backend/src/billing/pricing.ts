// List prices in US cents. They mirror the storefront (`frontend/src/lib/trafficPricing.ts`):
// a flat $1.00 per GB at every amount. A test keeps the two in step.

/** The list price of one GB, in US cents, the same for every order size. */
export const LIST_RATE_CENTS = 100;

export const MIN_PRICED_GB = 1;
export const MAX_PRICED_GB = 1000;

export function listRateCents(amountGb: number) {
  if (!Number.isInteger(amountGb) || amountGb < MIN_PRICED_GB || amountGb > MAX_PRICED_GB) throw new RangeError("Traffic amount is out of the priced range.");
  return LIST_RATE_CENTS;
}

export function listPrice(amountGb: number) {
  const rateCents = listRateCents(amountGb);
  return { rateCents, totalCents: rateCents * amountGb };
}

/**
 * The discount applies to the total, but never below the coupon's per-GB floor and never above list.
 * All values are whole cents.
 */
export function couponPrice(amountGb: number, discountPercent: number, minimumRateCents: number) {
  const list = listPrice(amountGb);
  const percentageCents = Math.ceil((list.totalCents * (100 - discountPercent)) / 100);
  const floorCents = minimumRateCents * amountGb;
  const payableCents = Math.min(list.totalCents, Math.max(percentageCents, floorCents));
  return {
    listRateCents: list.rateCents,
    listAmountCents: list.totalCents,
    discountAmountCents: list.totalCents - payableCents,
    payableAmountCents: payableCents,
    effectiveRateCents: Math.ceil(payableCents / amountGb),
  };
}

export const formatUsdCents = (cents: number) => (cents / 100).toFixed(2);
