import { describe, expect, it } from "vitest";
import { cancelNeedsRefund, canRefund, canTransition, nextStatuses, restocksOnCancel, type OrderForStatus } from "@/lib/order-status";

const cod: OrderForStatus = { status: "new", paymentMethod: "cod", paymentStatus: "pending", hasCustomDesign: false, designsApproved: true };

describe("order status", () => {
  it("follows the happy path for a ready-made COD order", () => {
    expect(canTransition(cod, "printing").ok).toBe(true);
    expect(canTransition({ ...cod, status: "printing" }, "ready").ok).toBe(true);
    expect(canTransition({ ...cod, status: "ready" }, "shipped").ok).toBe(true);
    expect(canTransition({ ...cod, status: "shipped" }, "delivered").ok).toBe(true);
  });

  it("does not skip steps or move backwards", () => {
    expect(canTransition(cod, "shipped")).toEqual({ ok: false, reason: "notAllowed" });
    expect(canTransition({ ...cod, status: "ready" }, "printing")).toEqual({ ok: false, reason: "notAllowed" });
    expect(canTransition({ ...cod, status: "cancelled" }, "new")).toEqual({ ok: false, reason: "notAllowed" });
  });

  it("sends custom designs through design check", () => {
    const custom = { ...cod, hasCustomDesign: true };
    expect(canTransition(custom, "printing")).toEqual({ ok: false, reason: "needsDesignCheck" });
    expect(canTransition(custom, "design_check").ok).toBe(true);
    expect(canTransition({ ...custom, status: "design_check" }, "printing").ok).toBe(true);
    expect(canTransition({ ...custom, status: "design_check", designsApproved: false }, "printing")).toEqual({ ok: false, reason: "designsNotApproved" });
    expect(nextStatuses({ ...custom, status: "design_check", designsApproved: false })).toEqual(["cancelled"]);
    expect(canTransition(cod, "design_check")).toEqual({ ok: false, reason: "notCustom" });
  });

  it("holds unpaid online orders but allows cancelling them", () => {
    const card = { ...cod, paymentMethod: "card" as const };
    expect(canTransition(card, "printing")).toEqual({ ok: false, reason: "unpaid" });
    expect(canTransition({ ...card, paymentStatus: "paid" }, "printing").ok).toBe(true);
    expect(nextStatuses(card)).toEqual(["cancelled"]);
  });

  it("lists next steps for the admin and knows when stock comes back", () => {
    expect(nextStatuses(cod)).toEqual(["printing", "cancelled"]);
    expect(nextStatuses({ ...cod, status: "shipped" })).toEqual(["delivered", "returned"]);
    expect(restocksOnCancel("printing")).toBe(true);
    expect(restocksOnCancel("shipped")).toBe(false);
  });
});

describe("refunds", () => {
  it("only refunds paid online orders with a Paymob transaction", () => {
    expect(canRefund({ paymentMethod: "card", paymentStatus: "paid", paymobTransactionId: "123" })).toBe(true);
    expect(canRefund({ paymentMethod: "wallet", paymentStatus: "paid", paymobTransactionId: "123" })).toBe(true);
    expect(canRefund({ paymentMethod: "card", paymentStatus: "refunded", paymobTransactionId: "123" })).toBe(false);
    expect(canRefund({ paymentMethod: "card", paymentStatus: "paid", paymobTransactionId: null })).toBe(false);
    expect(canRefund({ paymentMethod: "cod", paymentStatus: "paid", paymobTransactionId: null })).toBe(false);
  });
  it("requires a refund when cancelling a paid online order", () => {
    expect(cancelNeedsRefund({ paymentMethod: "card", paymentStatus: "paid" })).toBe(true);
    expect(cancelNeedsRefund({ paymentMethod: "card", paymentStatus: "pending" })).toBe(false);
    expect(cancelNeedsRefund({ paymentMethod: "cod", paymentStatus: "pending" })).toBe(false);
  });
});
