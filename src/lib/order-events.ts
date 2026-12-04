/** Human wording for order history rows on the admin order page. */

export const statusLabel = (s: string) => (s.charAt(0).toUpperCase() + s.slice(1)).replace(/_/g, " ");

export type OrderEventLike = { kind: "placed" | "status" | "payment" | "design"; from: string | null; to: string; actor: string | null };

export function describeEvent(e: OrderEventLike, paymentMethod: string): { text: string; by: string } {
  if (e.kind === "placed") {
    const how = paymentMethod === "cod" ? "cash on delivery" : paymentMethod === "card" ? "card" : "mobile wallet";
    return { text: `Order placed (${how})`, by: e.actor ?? "customer" };
  }
  const change = `${e.from ? statusLabel(e.from) + " → " : ""}${statusLabel(e.to)}`;
  if (e.kind === "payment") return { text: `Payment: ${change}`, by: e.actor ?? "Paymob" };
  if (e.kind === "design") {
    const what = e.to === "approved" ? "approved" : e.to === "rejected" ? "needs changes" : "back in design check";
    return { text: `Custom design ${what}`, by: e.actor ?? "staff" };
  }
  return { text: `Status: ${change}`, by: e.actor ?? "system" };
}

/** WhatsApp chat link for an Egyptian number in +20 format. */
export function whatsappLink(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : null;
}
