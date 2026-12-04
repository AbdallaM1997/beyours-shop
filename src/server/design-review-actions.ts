"use server";

import { revalidatePath } from "next/cache";
import { canReview, parseReviewForm, type DesignStatus } from "@/lib/design-review";
import type { OrderStatus } from "@/lib/order-status";
import { createServiceClient } from "@/lib/supabase/server";
import { getStaff } from "./session";

export type ReviewState = { error?: string; ok?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type OrderStatusRow = { order: { status: OrderStatus } | { status: OrderStatus }[] | null };

/** Approve a custom design, ask for changes (with a note), or put it back in the queue. Owner and designers. */
export async function reviewDesign(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const staff = await getStaff();
  if (!staff) return { error: "Please log in again." };
  if (staff.role !== "owner" && staff.role !== "designer") return { error: "Only designers and the owner check designs." };

  const id = String(formData.get("designId") ?? "");
  if (!UUID.test(id)) return { error: "Design not found." };
  const form = parseReviewForm({ decision: formData.get("decision"), note: formData.get("note") });
  if (!form.ok) return { error: form.field === "note" ? "Say what the customer should change (up to 1,000 characters)." : "Pick a decision." };

  const db = createServiceClient();
  const { data: design } = await db.from("designs").select("status, order_items(order:orders(status))").eq("id", id).maybeSingle();
  if (!design) return { error: "Design not found." };
  const orderStatuses = (design.order_items as OrderStatusRow[])
    .map((i) => (Array.isArray(i.order) ? i.order[0]?.status : i.order?.status))
    .filter((s): s is OrderStatus => !!s);

  const check = canReview(design.status as DesignStatus, orderStatuses, form.decision);
  if (!check.ok) {
    const reasons = {
      notOrdered: "This design isn't on an open order.",
      locked: "An order with this design is already printing, so the decision can't change.",
      same: "That's already the decision.",
    };
    return { error: reasons[check.reason] };
  }

  const { data: changed, error } = await db.rpc("review_design", {
    p_design_id: id,
    p_from: design.status,
    p_to: form.decision,
    p_note: form.note ?? "",
    p_actor: staff.id,
  });
  if (error) {
    if (error.message.includes("design_locked")) return { error: "An order with this design just moved to printing, so the decision can't change." };
    console.error("reviewDesign failed", error.message);
    return { error: "Couldn't save the decision." };
  }
  if (!changed) return { error: "Someone else just reviewed this design. Refresh and try again." };

  revalidatePath("/admin", "layout");
  return { ok: true };
}
