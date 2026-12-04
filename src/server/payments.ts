import "server-only";
import { paymentOutcome, type PaymobResult } from "@/lib/paymob";
import { createServiceClient } from "@/lib/supabase/server";
import { notifyOrder } from "./order-notifications";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Apply a verified Paymob result (from the webhook or the customer's redirect) to our order.
 * Safe to run twice for the same transaction. Returns the order id and locale for redirects.
 */
export async function applyPaymobResult(r: PaymobResult): Promise<{ id: string; locale: string } | null> {
  const db = createServiceClient();
  let query = db.from("orders").select("id, locale, total, payment_status, payment_method");
  query = r.paymobOrderId ? query.eq("paymob_order_id", r.paymobOrderId) : query.eq("id", r.merchantOrderId ?? "");
  let { data: order } = await query.maybeSingle();

  // Fall back to our own id, which we send to Paymob as the special reference.
  if (!order && r.merchantOrderId && UUID.test(r.merchantOrderId)) {
    ({ data: order } = await db.from("orders").select("id, locale, total, payment_status, payment_method").eq("id", r.merchantOrderId).maybeSingle());
  }
  if (!order || order.payment_method === "cod") return null;

  const outcome = paymentOutcome({ total: order.total, paymentStatus: order.payment_status }, r);
  if (outcome === "amountMismatch") {
    console.error("Paymob amount mismatch for order", order.id);
  } else if (outcome === "markPaid") {
    const { data: changed } = await db
      .from("orders")
      .update({ payment_status: "paid", paymob_transaction_id: r.transactionId })
      .eq("id", order.id)
      .eq("payment_status", "pending")
      .select("id");
    // Online orders are confirmed to the customer once the money is in.
    if (changed?.length) await notifyOrder(order.id, "placed");
  } else if (outcome === "markRefunded") {
    // Refunded from the Paymob dashboard (our own refunds are already recorded by now).
    const { data: refunded } = await db.rpc("mark_refunded", { p_order_id: order.id, p_refund_id: null, p_actor: null });
    if (refunded) await notifyOrder(order.id, "refunded");
  } else if (outcome === "markFailed") {
    const { data: changed } = await db
      .from("orders")
      .update({ payment_status: "failed", paymob_transaction_id: r.transactionId })
      .eq("id", order.id)
      .eq("payment_status", "pending")
      .select("id");
    // Put the tees back on the shelf.
    if (changed?.length) await db.rpc("cancel_order", { p_order_id: order.id });
  }
  return { id: order.id, locale: order.locale };
}
