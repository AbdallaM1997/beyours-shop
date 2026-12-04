"use server";

import { revalidatePath } from "next/cache";
import { canTransition, ORDER_STATUSES, type OrderStatus } from "@/lib/order-status";
import { createServiceClient } from "@/lib/supabase/server";
import { getStaff } from "./session";

export type StatusChangeState = { error?: string; ok?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    .select("id, status, payment_method, payment_status, order_items(design_id)")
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
    },
    to,
  );
  if (!check.ok) {
    const reasons = {
      notAllowed: "That step isn't allowed from the current status.",
      unpaid: "This online order isn't paid yet.",
      needsDesignCheck: "Custom designs need a design check before printing.",
      notCustom: "Only orders with a custom design go to design check.",
    };
    return { error: reasons[check.reason] };
  }

  // Both functions record the change, and who made it, in the order history.
  if (to === "cancelled") {
    // Restocks and cancels in one database transaction.
    const { data: cancelled, error } = await db.rpc("staff_cancel_order", { p_order_id: id, p_actor: staff.id });
    if (error || !cancelled) return { error: "Couldn't cancel this order." };
  } else {
    // Only applies if nobody changed it meanwhile.
    const { data: changed, error } = await db.rpc("set_order_status", { p_order_id: id, p_from: order.status, p_to: to, p_actor: staff.id });
    if (error) return { error: "Couldn't save the change." };
    if (!changed) return { error: "Someone else just changed this order. Refresh and try again." };
  }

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
