"use server";

import { revalidatePath } from "next/cache";
import { allApproved } from "@/lib/design-review";
import { emailForStatus } from "@/lib/order-email";
import { cancelNeedsRefund, canRefund, canTransition, ORDER_STATUSES, type OrderStatus } from "@/lib/order-status";
import { formatPrice } from "@/lib/price";
import { createServiceClient } from "@/lib/supabase/server";
import { notifyOrder } from "./order-notifications";
import { designStatuses } from "./orders";
import { PaymobRefundError, refundPaymobPayment } from "./paymob";
import { getStaff } from "./session";

export type StatusChangeState = { error?: string; ok?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RefundableOrder = { id: string; total: number; payment_method: "cod" | "card" | "wallet"; payment_status: "pending" | "paid" | "failed" | "refunded"; paymob_transaction_id: string | null };

/**
 * Refund an order's Paymob payment in full and record it (with the staff member) in the history.
 * Returns an error message for staff, or null when the money is on its way back.
 */
async function refundOrder(db: ReturnType<typeof createServiceClient>, order: RefundableOrder, staffId: string): Promise<string | null> {
  if (!canRefund({ paymentMethod: order.payment_method, paymentStatus: order.payment_status, paymobTransactionId: order.paymob_transaction_id })) {
    return "This order has no paid Paymob transaction to refund.";
  }
  let refundId: string;
  try {
    ({ refundId } = await refundPaymobPayment({
      method: order.payment_method as "card" | "wallet",
      transactionId: order.paymob_transaction_id!,
      amountCents: order.total,
    }));
  } catch (e) {
    const reason = e instanceof PaymobRefundError ? e.message : "no answer from Paymob";
    return `Paymob didn't refund this payment (${reason}). Nothing was changed. You can refund it in the Paymob dashboard.`;
  }
  const { error } = await db.rpc("mark_refunded", { p_order_id: order.id, p_refund_id: refundId, p_actor: staffId });
  if (error) {
    console.error("refundOrder: mark_refunded failed", error.message);
    return `Paymob refunded ${formatPrice(order.total, "en")} (refund ${refundId}), but saving it here failed. Refresh; Paymob's callback should also update it.`;
  }
  return null;
}

/** Move an order to its next status. Staff only; the order-status rules decide what's allowed. */
export async function changeOrderStatus(_prev: StatusChangeState, formData: FormData): Promise<StatusChangeState> {
  const staff = await getStaff();
  if (!staff) return { error: "Please log in again." };

  const id = String(formData.get("orderId") ?? "");
  const to = String(formData.get("status") ?? "") as OrderStatus;
  if (!UUID.test(id) || !ORDER_STATUSES.includes(to)) return { error: "Pick a status." };

  const db = createServiceClient();
  const { data: order } = await db
    .from("orders")
    .select("id, status, total, payment_method, payment_status, paymob_transaction_id, order_items(design_id, design:designs(status))")
    .eq("id", id)
    .maybeSingle();
  if (!order) return { error: "Order not found." };

  // Designers only approve custom designs; fulfilment and the owner run the rest.
  if (staff.role === "designer" && order.status !== "design_check") return { error: "Designers can only move orders out of design check." };

  const check = canTransition(
    {
      status: order.status,
      paymentMethod: order.payment_method,
      paymentStatus: order.payment_status,
      hasCustomDesign: order.order_items.some((i: { design_id: string | null }) => !!i.design_id),
      designsApproved: allApproved(designStatuses(order.order_items)),
    },
    to,
  );
  if (!check.ok) {
    const reasons = {
      notAllowed: "That step isn't allowed from the current status.",
      unpaid: "This online order isn't paid yet.",
      needsDesignCheck: "Custom designs need a design check before printing.",
      notCustom: "Only orders with a custom design go to design check.",
      designsNotApproved: "Approve every custom design on this order first (Custom designs).",
    };
    return { error: reasons[check.reason] };
  }

  // Both functions record the change, and who made it, in the order history.
  if (to === "cancelled") {
    // A paid card / wallet order gets its money back first. If Paymob refuses, nothing changes.
    if (cancelNeedsRefund({ paymentMethod: order.payment_method, paymentStatus: order.payment_status })) {
      if (staff.role !== "owner") return { error: "This order is paid online. Only the owner can cancel it, because it refunds the customer." };
      const refundError = await refundOrder(db, order, staff.id);
      if (refundError) return { error: refundError };
    }
    // Restocks and cancels in one database transaction.
    const { data: cancelled, error } = await db.rpc("staff_cancel_order", { p_order_id: id, p_actor: staff.id });
    if (error || !cancelled) return { error: "Couldn't cancel this order." };
  } else {
    // Only applies if nobody changed it meanwhile.
    const { data: changed, error } = await db.rpc("set_order_status", { p_order_id: id, p_from: order.status, p_to: to, p_actor: staff.id });
    if (error) return { error: "Couldn't save the change." };
    if (!changed) return { error: "Someone else just changed this order. Refresh and try again." };
  }

  // Shipped, delivered and cancelled orders get an email (when the customer gave an address).
  const email = emailForStatus(to);
  if (email) await notifyOrder(id, email);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export type NoteState = { error?: string; saved?: boolean; note?: string };

/** Internal note on an order (never shown to the customer). Any staff role. */
export async function saveStaffNote(_prev: NoteState, formData: FormData): Promise<NoteState> {
  const staff = await getStaff();
  if (!staff) return { error: "Please log in again." };
  const id = String(formData.get("orderId") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  if (!UUID.test(id)) return { error: "Order not found." };
  if (note.length > 2000) return { error: "Keep the note under 2,000 characters.", note };

  const { data, error } = await createServiceClient().from("orders").update({ staff_note: note || null }).eq("id", id).select("id");
  if (error || !data?.length) return { error: "Couldn't save the note.", note };
  revalidatePath(`/admin/orders/${id}`);
  return { saved: true, note };
}

export type RefundState = { error?: string; ok?: boolean };

/** Refund a paid online order without changing its status (e.g. after a return). Owner only. */
export async function refundOrderPayment(_prev: RefundState, formData: FormData): Promise<RefundState> {
  const staff = await getStaff();
  if (staff?.role !== "owner") return { error: "Only the owner can refund payments." };
  const id = String(formData.get("orderId") ?? "");
  if (!UUID.test(id)) return { error: "Order not found." };

  const db = createServiceClient();
  const { data: order } = await db
    .from("orders")
    .select("id, total, payment_method, payment_status, paymob_transaction_id")
    .eq("id", id)
    .maybeSingle<RefundableOrder>();
  if (!order) return { error: "Order not found." };

  const error = await refundOrder(db, order, staff.id);
  if (error) return { error };
  await notifyOrder(id, "refunded");
  revalidatePath("/admin", "layout");
  return { ok: true };
}
