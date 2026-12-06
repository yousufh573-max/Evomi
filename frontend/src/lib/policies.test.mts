import assert from "node:assert/strict";
import test from "node:test";
import { isValidPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "./passwordPolicy.ts";
import {
  clampTraffic, formatTrafficAmount, getTrafficPricing, getTrafficRate, MAX_TRAFFIC_GB, MIN_TRAFFIC_GB,
} from "./trafficPricing.ts";

test("the password policy matches the backend's 8 to 128 character rule", () => {
  assert.equal(PASSWORD_MIN_LENGTH, 8);
  assert.equal(PASSWORD_MAX_LENGTH, 128);
  assert.equal(isValidPassword("p".repeat(7)), false);
  assert.equal(isValidPassword("p".repeat(8)), true);
  assert.equal(isValidPassword("p".repeat(128)), true);
  assert.equal(isValidPassword("p".repeat(129)), false);
});

test("traffic amounts are whole gigabytes within one order's 1 to 100 GB", () => {
  assert.deepEqual([MIN_TRAFFIC_GB, MAX_TRAFFIC_GB], [1, 100]);
  assert.equal(clampTraffic(0), MIN_TRAFFIC_GB);
  assert.equal(clampTraffic(Number.NaN), MIN_TRAFFIC_GB);
  assert.equal(clampTraffic(12.6), 13);
  assert.equal(clampTraffic(MAX_TRAFFIC_GB + 1), MAX_TRAFFIC_GB);
  assert.equal(formatTrafficAmount(5000), "100 GB", "nothing larger than one order is ever shown");
});

test("every order size costs $1.00 per GB", () => {
  assert.equal(getTrafficRate(1), 1);
  assert.equal(getTrafficRate(100), 1);
  let previous = Infinity;
  for (let gb = MIN_TRAFFIC_GB; gb <= MAX_TRAFFIC_GB; gb += 1) {
    const rate = getTrafficRate(gb);
    assert.ok(rate <= previous, `rate rose at ${gb} GB`);
    previous = rate;
  }
});

test("pricing totals rate times amount", () => {
  assert.deepEqual(getTrafficPricing(100), { rate: 1, total: 100 });
  assert.deepEqual(getTrafficPricing(1), { rate: 1, total: 1 });
});
