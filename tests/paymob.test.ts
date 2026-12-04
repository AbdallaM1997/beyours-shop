import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hmacStringFromQuery, hmacStringFromTransaction, paymentOutcome, resultFromQuery, resultFromTransaction, splitName } from "@/lib/paymob";
import { verifyHmac } from "@/server/paymob-hmac";

const tx = {
  id: 192036465,
  pending: false,
  amount_cents: 144000,
  success: true,
  is_auth: false,
  is_capture: false,
  is_standalone_payment: true,
  is_voided: false,
  is_refunded: false,
  is_3d_secure: true,
  integration_id: 6091285,
  has_parent_transaction: false,
  order: { id: 217503754, merchant_order_id: "abc" },
  created_at: "2026-12-04T05:20:00.000000",
  currency: "EGP",
  source_data: { pan: "2346", type: "card", sub_type: "MasterCard" },
  error_occured: false,
  owner: 302852,
};

const expected =
  "1440002026-12-04T05:20:00.000000EGPfalsefalse1920364656091285truefalsefalsefalsetruefalse217503754302852false2346MasterCardcardtrue";

describe("paymob hmac", () => {
  it("builds the signed string in Paymob's field order", () => {
    expect(hmacStringFromTransaction(tx)).toBe(expected);
  });

  it("builds the same string from redirect query params", () => {
    const q = new URLSearchParams({
      amount_cents: "144000", created_at: tx.created_at, currency: "EGP", error_occured: "false", has_parent_transaction: "false",
      id: "192036465", integration_id: "6091285", is_3d_secure: "true", is_auth: "false", is_capture: "false", is_refunded: "false",
      is_standalone_payment: "true", is_voided: "false", order: "217503754", owner: "302852", pending: "false",
      "source_data.pan": "2346", "source_data.sub_type": "MasterCard", "source_data.type": "card", success: "true",
    });
    expect(hmacStringFromQuery(q)).toBe(expected);
    expect(resultFromQuery(q)).toMatchObject({ transactionId: "192036465", paymobOrderId: "217503754", amountCents: 144000, success: true, pending: false });
  });

  it("verifies signatures with the secret and rejects tampering", () => {
    const secret = "test-secret";
    const good = createHmac("sha512", secret).update(expected).digest("hex");
    expect(verifyHmac(expected, good, secret)).toBe(true);
    expect(verifyHmac(expected, good.toUpperCase(), secret)).toBe(true);
    expect(verifyHmac(expected.replace("144000", "100"), good, secret)).toBe(false);
    expect(verifyHmac(expected, "nope", secret)).toBe(false);
    expect(verifyHmac(expected, null, secret)).toBe(false);
  });
});

describe("payment outcome", () => {
  const r = resultFromTransaction(tx);
  it("marks paid once, only for the right amount", () => {
    expect(paymentOutcome({ total: 144000, paymentStatus: "pending" }, r)).toBe("markPaid");
    expect(paymentOutcome({ total: 144000, paymentStatus: "paid" }, r)).toBe("ignore");
    expect(paymentOutcome({ total: 150000, paymentStatus: "pending" }, r)).toBe("amountMismatch");
  });

  it("handles failures and pending results", () => {
    expect(paymentOutcome({ total: 144000, paymentStatus: "pending" }, { ...r, success: false })).toBe("markFailed");
    expect(paymentOutcome({ total: 144000, paymentStatus: "paid" }, { ...r, success: false })).toBe("ignore");
    expect(paymentOutcome({ total: 144000, paymentStatus: "pending" }, { ...r, pending: true })).toBe("ignore");
  });

  it("splits names for billing data", () => {
    expect(splitName("Mona Ali Hassan")).toEqual({ first: "Mona", last: "Ali Hassan" });
    expect(splitName("Mona")).toEqual({ first: "Mona", last: "Mona" });
  });
});

describe("refund callbacks", () => {
  const paid = resultFromTransaction(tx);
  it("marks a paid order refunded when Paymob re-sends the refunded payment", () => {
    const refundedParent = resultFromTransaction({ ...tx, is_refunded: true });
    expect(refundedParent.refunded).toBe(true);
    expect(paymentOutcome({ total: 144000, paymentStatus: "paid" }, refundedParent)).toBe("markRefunded");
    expect(paymentOutcome({ total: 144000, paymentStatus: "refunded" }, refundedParent)).toBe("ignore");
    const voidedParent = resultFromTransaction({ ...tx, is_voided: true });
    expect(paymentOutcome({ total: 144000, paymentStatus: "paid" }, voidedParent)).toBe("markRefunded");
  });
  it("ignores the refund transaction itself, even a partial one", () => {
    const refundTx = resultFromTransaction({ ...tx, id: 999, amount_cents: 5000, is_refund: true, has_parent_transaction: true });
    expect(refundTx.isChild).toBe(true);
    expect(paymentOutcome({ total: 144000, paymentStatus: "paid" }, refundTx)).toBe("ignore");
    expect(paymentOutcome({ total: 144000, paymentStatus: "pending" }, refundTx)).toBe("ignore");
  });
  it("still treats a normal payment as before", () => {
    expect(paid.isChild).toBe(false);
    expect(paymentOutcome({ total: 144000, paymentStatus: "pending" }, paid)).toBe("markPaid");
  });
});
