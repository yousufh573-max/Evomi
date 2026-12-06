import assert from "node:assert/strict";
import test from "node:test";
import {
  binanceActions, canCorrect, canRetryProvider, correctionTargets, CORRECTION_TARGETS, firstTarget, needsReview, plainWords,
  providerOutcomeFor, trafficCeiling, usdtFromMills,
} from "./adminRules.ts";
import type { Tx } from "./adminTypes.ts";

const tx = (extra: Partial<Tx>) => ({ id: "t1", userId: "u1", amountGB: 5, paymentMethod: "MANUAL", status: "review_required", createdAt: "", ...extra }) as Tx;
const paid = { id: "b1", status: "PAID" } as Tx["binancePayment"];
const unpaid = (status: string) => ({ id: "b1", status }) as Tx["binancePayment"];

test("Binance orders are corrected only once paid and not being worked on", () => {
  assert.deepEqual(correctionTargets(tx({ paymentMethod: "BINANCE_PAY", binancePayment: unpaid("REVIEW_REQUIRED") })), []);
  assert.deepEqual(correctionTargets(tx({ paymentMethod: "BINANCE_PAY", binancePayment: paid, status: "processing" })), []);
  assert.deepEqual(correctionTargets(tx({ paymentMethod: "BINANCE_PAY", binancePayment: paid, status: "failed" })), [...CORRECTION_TARGETS]);
});

test("a recharge code may fail back for a retry only if nothing reached the provider", () => {
  assert.deepEqual(correctionTargets(tx({ paymentMethod: "CDK" })), ["completed", "cancelled", "failed"]);
  assert.deepEqual(correctionTargets(tx({ paymentMethod: "CDK", providerActions: [{ status: "UNKNOWN" } as never] })), ["completed", "cancelled"]);
  assert.equal(canCorrect(tx({ paymentMethod: "CDK", redeemedCdk: { id: "c", status: "REVIEW_REQUIRED" } })), true);
  assert.equal(canCorrect(tx({ paymentMethod: "CDK", redeemedCdk: { id: "c", status: "REDEEMED" } })), false);
});

test("orders still moving on their own cannot be corrected", () => {
  assert.equal(canCorrect(tx({ status: "waiting_payment" })), false);
  assert.equal(canCorrect(tx({ status: "completed" })), false);
  assert.equal(canCorrect(tx({ status: "failed" })), true);
});

test("the correction form opens on a sensible status and states the provider outcome", () => {
  assert.equal(firstTarget(tx({ status: "failed" })), "failed");
  assert.equal(firstTarget(tx({ status: "review_required" })), "failed");
  assert.equal(firstTarget(tx({ paymentMethod: "CDK", providerActions: [{ status: "SUCCESS" } as never] })), "completed");
  const open = tx({ providerActions: [{ status: "PENDING" } as never] });
  assert.equal(providerOutcomeFor(open, "completed"), "APPLIED");
  assert.equal(providerOutcomeFor(open, "cancelled"), "NOT_APPLIED");
  assert.equal(providerOutcomeFor(tx({}), "completed"), "UNCHANGED");
  assert.equal(canRetryProvider(tx({ status: "failed" })), true);
  assert.equal(canRetryProvider(open), false);
});

test("Binance review actions follow the payment state", () => {
  assert.deepEqual(binanceActions(tx({ binancePayment: unpaid("REVIEW_REQUIRED") })), { decide: true, recheck: true, reject: true, fulfil: false, claimed: false });
  assert.equal(binanceActions(tx({ binancePayment: unpaid("REJECTED") })).reject, false);
  assert.equal(binanceActions(tx({ status: "processing", binancePayment: unpaid("CHECKING") })).claimed, true);
  assert.equal(binanceActions(tx({ status: "failed", binancePayment: paid })).fulfil, true);
  assert.equal(binanceActions(tx({ status: "review_required", binancePayment: paid, providerActions: [{ status: "UNKNOWN" } as never] })).fulfil, false);
});

test("traffic limits, review flags and formatting", () => {
  assert.equal(trafficCeiling("add", 0), 100);
  assert.equal(trafficCeiling("remove", 7.9), 7);
  assert.equal(trafficCeiling("remove", 500), 100);
  assert.equal(needsReview(tx({ status: "completed", redeemedCdk: { id: "c", status: "REVIEW_REQUIRED" } })), true);
  assert.equal(usdtFromMills(45_001), "45.001");
  assert.equal(usdtFromMills(9_350), "9.35");
  assert.equal(usdtFromMills(12_000), "12");
  assert.equal(plainWords("REVIEW_REQUIRED"), "Review required");
});
