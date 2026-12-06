import assert from "node:assert/strict";
import { test } from "node:test";
import { couponPrice, listPrice, listRateCents } from "../src/billing/pricing.ts";
import { MAX_TRAFFIC_GB, MIN_TRAFFIC_GB, getTrafficRate } from "../../frontend/src/lib/trafficPricing.ts";
import { COUPON_MAX_GB, COUPON_MIN_GB } from "../src/billing/coupons.ts";

test("server list prices match the storefront at every amount a customer can buy", () => {
  // The storefront offers exactly what one checkout accepts.
  assert.deepEqual([MIN_TRAFFIC_GB, MAX_TRAFFIC_GB], [COUPON_MIN_GB, COUPON_MAX_GB]);
  for (let gb = MIN_TRAFFIC_GB; gb <= MAX_TRAFFIC_GB; gb += 1) {
    assert.equal(listRateCents(gb), Math.round(getTrafficRate(gb) * 100), `${gb} GB`);
  }
  assert.deepEqual(listPrice(1), { rateCents: 100, totalCents: 100 });
  assert.deepEqual(listPrice(100), { rateCents: 100, totalCents: 10000 });
  for (const outside of [0, 1001, 1.5, Number.NaN]) assert.throws(() => listRateCents(outside), RangeError);
});

test("a coupon discounts the total but never goes below its floor or above list", () => {
  assert.deepEqual(couponPrice(1, 50, 95), { listRateCents: 100, listAmountCents: 100, discountAmountCents: 5, payableAmountCents: 95, effectiveRateCents: 95 });
  // The percentage gives 33 cents, but the floor of 60 cents wins.
  assert.equal(couponPrice(1, 67, 60).payableAmountCents, 60);
  assert.equal(couponPrice(5, 50, 95).payableAmountCents, 475);
  assert.equal(couponPrice(100, 50, 95).payableAmountCents, 9500);
  assert.equal(couponPrice(1, 1, 98).payableAmountCents, 99);
  // A floor above list never raises the price.
  assert.equal(couponPrice(1, 10, 500).payableAmountCents, 100);
  assert.equal(couponPrice(1, 10, 500).discountAmountCents, 0);
  // 100% off still pays the floor.
  assert.equal(couponPrice(10, 100, 50).payableAmountCents, 500);
});
