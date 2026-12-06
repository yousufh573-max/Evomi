import assert from "node:assert/strict";
import test from "node:test";
import { amountFromQuery, canCancel, canLeave, checksEndAt, clock, keepsChecking, proofProblem, secondsUntil, stepOf } from "./payment.ts";
import type { BinancePayment } from "./types.ts";

const payment = (status: BinancePayment["status"], transactionStatus: BinancePayment["transactionStatus"] = "waiting_payment", extra: Partial<BinancePayment> = {}) =>
  ({ status, transactionStatus, checkAttempt: 0, nextCheckAt: null, ...extra }) as BinancePayment;

test("only an unpaid payment can be cancelled or is stuck open", () => {
  assert.equal(canCancel(payment("AWAITING_PAYMENT")), true);
  assert.equal(canCancel(payment("CHECKING")), false, "after 'I have paid' only the checks can close it");
  assert.equal(canLeave(payment("AWAITING_PAYMENT")), false);
  assert.equal(canLeave(payment("CHECKING")), true);
  assert.equal(canLeave(payment("AWAITING_PAYMENT", "completed")), true);
});

test("checking stops at final states and at paid orders waiting on an operator", () => {
  assert.equal(keepsChecking(payment("CHECKING")), true);
  assert.equal(keepsChecking(payment("PROOF_REQUIRED")), true);
  for (const status of ["EXPIRED", "CANCELLED", "REJECTED"] as const) assert.equal(keepsChecking(payment(status)), false, status);
  assert.equal(keepsChecking(payment("PAID", "completed")), false);
  assert.equal(keepsChecking(payment("PAID", "review_required")), false);
  assert.equal(keepsChecking(payment("PAID", "processing")), true);
});

test("steps follow the payment", () => {
  assert.equal(stepOf(payment("AWAITING_PAYMENT")), "send");
  assert.equal(stepOf(payment("REVIEW_REQUIRED")), "check");
  assert.equal(stepOf(payment("PAID", "completed")), "done");
});

test("countdowns", () => {
  assert.equal(clock(0), "00:00");
  assert.equal(clock(605), "10:05");
  assert.equal(secondsUntil(new Date(10_500).toISOString(), 1_000), 10);
  assert.equal(secondsUntil(null, 0), 0);
  const first = payment("CHECKING", "waiting_payment", { nextCheckAt: new Date(5_000).toISOString(), checkAttempt: 0 });
  assert.equal(checksEndAt(first), 25_000, "the second check runs 20 seconds after the first");
  assert.equal(checksEndAt({ ...first, checkAttempt: 1 }), 5_000);
  assert.equal(checksEndAt(payment("AWAITING_PAYMENT")), null);
});

test("proof is checked before it is sent", () => {
  assert.equal(proofProblem({ kind: "transaction", id: " 4123_ab-CD " }), null);
  assert.ok(proofProblem({ kind: "transaction", id: "12345" }));
  assert.ok(proofProblem({ kind: "screenshot", file: null }));
  const image = (type: string, size: number) => ({ type, size }) as File;
  assert.equal(proofProblem({ kind: "screenshot", file: image("image/png", 1024) }), null);
  assert.ok(proofProblem({ kind: "screenshot", file: image("image/gif", 1024) }));
  assert.ok(proofProblem({ kind: "screenshot", file: image("image/png", 6 * 1024 * 1024) }));
});

test("an amount in the address bar must be 1 to 100 whole GB", () => {
  assert.equal(amountFromQuery("20"), 20);
  for (const bad of [null, "", "0", "101", "2.5", "x"]) assert.equal(amountFromQuery(bad), 5);
});
