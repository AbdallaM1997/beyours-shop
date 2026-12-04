import "server-only";
import { after } from "next/server";
import { buildOrderEmail, type OrderEmailKind } from "@/lib/order-email";
import { createServiceClient } from "@/lib/supabase/server";
import { emailConfigured, sendEmail } from "./email";
import { getOrderById } from "./orders";
import { siteUrl } from "./site-url";

export type NotifyResult = "sent" | "skipped" | "duplicate" | "failed";

/**
 * Email the customer about their order, once per order and kind. Skipped when email isn't set up or
 * the order has no email address (cash on delivery doesn't ask for one).
 */
export async function sendOrderEmail(orderId: string, kind: OrderEmailKind, baseUrl: string): Promise<NotifyResult> {
  if (!emailConfigured()) return "skipped";
  const order = await getOrderById(orderId);
  if (!order?.email) return "skipped";

  // Claim the message first: a second webhook or a double click finds the row and stops here.
  const db = createServiceClient();
  const key = { order_id: orderId, kind, channel: "email" };
  const { error: claimError } = await db.from("order_notifications").insert(key);
  if (claimError) {
    if (claimError.code === "23505") return "duplicate";
    console.error("sendOrderEmail: claim failed", claimError.message);
    return "failed";
  }

  try {
    const message = buildOrderEmail(kind, order, baseUrl);
    const providerId = await sendEmail({ to: order.email, ...message, idempotencyKey: `order-${orderId}-${kind}` });
    await db.from("order_notifications").update({ provider_id: providerId }).match(key);
    // The cancellation email already tells the customer about their refund.
    if (kind === "cancelled" && order.paymentStatus === "refunded") {
      await db.from("order_notifications").upsert({ ...key, kind: "refunded" }, { onConflict: "order_id,kind,channel", ignoreDuplicates: true });
    }
    return "sent";
  } catch (e) {
    console.error(`sendOrderEmail: ${kind} for order ${orderId} failed`, e instanceof Error ? e.message : e);
    // Free the claim so it can be sent again later.
    await db.from("order_notifications").delete().match(key);
    return "failed";
  }
}

/**
 * Send a customer email after the response has gone out, so it never slows down or breaks the
 * checkout, webhook or staff action that triggered it.
 */
export async function notifyOrder(orderId: string, kind: OrderEmailKind) {
  if (!emailConfigured()) return;
  const base = await siteUrl();
  after(() => sendOrderEmail(orderId, kind, base).catch((e) => console.error("notifyOrder", e)));
}
