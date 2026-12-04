/**
 * Order status rules (see CLAUDE.md):
 * new → design_check (custom only) → printing → ready → shipped → delivered; side exits: cancelled, returned.
 */
export const ORDER_STATUSES = ["new", "design_check", "printing", "ready", "shipped", "delivered", "cancelled", "returned"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";

const NEXT: Record<OrderStatus, OrderStatus[]> = {
  new: ["design_check", "printing", "cancelled"],
  design_check: ["printing", "cancelled"],
  printing: ["ready", "cancelled"],
  ready: ["shipped", "cancelled"],
  shipped: ["delivered", "returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

export type OrderForStatus = {
  status: OrderStatus;
  paymentMethod: "cod" | "card" | "wallet";
  paymentStatus: PaymentStatus;
  /** True when any item carries a custom design: it must pass design_check before printing. */
  hasCustomDesign: boolean;
  /** Every custom design on the order is approved in Admin → Custom designs (true without designs). */
  designsApproved: boolean;
};

export type TransitionCheck = { ok: true } | { ok: false; reason: "notAllowed" | "unpaid" | "needsDesignCheck" | "notCustom" | "designsNotApproved" };

export function canTransition(order: OrderForStatus, to: OrderStatus): TransitionCheck {
  if (!NEXT[order.status].includes(to)) return { ok: false, reason: "notAllowed" };
  if (to === "design_check" && !order.hasCustomDesign) return { ok: false, reason: "notCustom" };
  if (order.status === "new" && to === "printing" && order.hasCustomDesign) return { ok: false, reason: "needsDesignCheck" };
  if (order.status === "design_check" && to === "printing" && !order.designsApproved) return { ok: false, reason: "designsNotApproved" };
  // Online orders are only worked on once paid. Cash on delivery is collected at the door.
  const paidEnough = order.paymentMethod === "cod" || order.paymentStatus === "paid";
  if (["design_check", "printing", "ready", "shipped"].includes(to) && !paidEnough) return { ok: false, reason: "unpaid" };
  return { ok: true };
}

/** Statuses staff may pick next for this order (for the admin dropdown). */
export function nextStatuses(order: OrderForStatus): OrderStatus[] {
  return NEXT[order.status].filter((s) => canTransition(order, s).ok);
}

/** Cancelling before shipping puts stock back (done by the cancel_order database function). */
export function restocksOnCancel(status: OrderStatus) {
  return ["new", "design_check", "printing", "ready"].includes(status);
}

export type OrderForRefund = { paymentMethod: "cod" | "card" | "wallet"; paymentStatus: PaymentStatus; paymobTransactionId: string | null };

/** Online payments that went through can be refunded through Paymob, once. */
export function canRefund(order: OrderForRefund): boolean {
  return order.paymentMethod !== "cod" && order.paymentStatus === "paid" && !!order.paymobTransactionId;
}

/** Cancelling a paid online order must refund it first. */
export function cancelNeedsRefund(order: Pick<OrderForRefund, "paymentMethod" | "paymentStatus">): boolean {
  return order.paymentMethod !== "cod" && order.paymentStatus === "paid";
}
