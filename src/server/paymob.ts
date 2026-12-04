import "server-only";
import { splitName } from "@/lib/paymob";
import type { PaymentMethod, PricedLine } from "@/lib/checkout";

const API = "https://accept.paymob.com";

/** Paymob settings from the environment, or null when online payment isn't set up. */
export function paymobConfig(method: Exclude<PaymentMethod, "cod">) {
  const secretKey = process.env.PAYMOB_SECRET_KEY;
  const publicKey = process.env.NEXT_PUBLIC_PAYMOB_PUBLIC_KEY;
  const hmacSecret = process.env.PAYMOB_HMAC_SECRET;
  const integrationId = Number(method === "card" ? process.env.PAYMOB_CARD_INTEGRATION_ID : process.env.PAYMOB_WALLET_INTEGRATION_ID);
  if (!secretKey || !publicKey || !hmacSecret || !Number.isInteger(integrationId) || integrationId <= 0) return null;
  return { secretKey, publicKey, integrationId };
}

export function onlineMethodsAvailable(): { card: boolean; wallet: boolean } {
  return { card: !!paymobConfig("card"), wallet: !!paymobConfig("wallet") };
}

export type IntentionInput = {
  method: Exclude<PaymentMethod, "cod">;
  orderId: string;
  orderNumber: number;
  total: number;
  shippingFee: number;
  lines: PricedLine[];
  customer: { name: string; email: string; phone: string };
  address: { governorate: string; city: string; street: string; building: string; floor?: string; apartment?: string };
  baseUrl: string;
};

/**
 * Create a Paymob payment intention and return the hosted checkout URL.
 * Amounts are piasters, which is what Paymob calls cents. Item amounts must add up to the total.
 */
export async function createPaymobCheckout(input: IntentionInput): Promise<{ url: string; paymobOrderId: string }> {
  const config = paymobConfig(input.method);
  if (!config) throw new Error("Paymob is not configured");
  const { first, last } = splitName(input.customer.name);

  const items = input.lines.map((l) => ({
    name: `${l.nameEn} ${l.size} ${l.color}`.slice(0, 50),
    // Custom tees: the blank plus the print, so the items add up to the order total.
    amount: l.unitPrice + l.customPrint,
    description: l.designId ? `BeYours custom tee, ages ${l.size}, ${l.color}` : `BeYours tee, ages ${l.size}, ${l.color}`,
    quantity: l.qty,
  }));
  if (input.shippingFee > 0) items.push({ name: "Shipping", amount: input.shippingFee, description: "Delivery", quantity: 1 });

  const res = await fetch(`${API}/v1/intention/`, {
    method: "POST",
    headers: { Authorization: `Token ${config.secretKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: input.total,
      currency: "EGP",
      payment_methods: [config.integrationId],
      items,
      billing_data: {
        first_name: first,
        last_name: last,
        email: input.customer.email,
        phone_number: input.customer.phone,
        country: "EG",
        state: input.address.governorate,
        city: input.address.city,
        street: input.address.street,
        building: input.address.building,
        floor: input.address.floor || "NA",
        apartment: input.address.apartment || "NA",
      },
      customer: { first_name: first, last_name: last, email: input.customer.email },
      special_reference: input.orderId,
      extras: { order_id: input.orderId, order_number: input.orderNumber },
      notification_url: `${input.baseUrl}/api/paymob/webhook`,
      redirection_url: `${input.baseUrl}/api/paymob/return`,
    }),
    cache: "no-store",
  });

  const body = (await res.json().catch(() => null)) as { client_secret?: string; intention_order_id?: number | string } | null;
  if (!res.ok || !body?.client_secret || !body.intention_order_id) {
    // Log the status only: the body can echo customer data.
    console.error("Paymob intention failed", res.status);
    throw new Error(`Paymob intention failed (${res.status})`);
  }
  const url = new URL(`${API}/unifiedcheckout/`);
  url.searchParams.set("publicKey", config.publicKey);
  url.searchParams.set("clientSecret", body.client_secret);
  return { url: url.toString(), paymobOrderId: String(body.intention_order_id) };
}

export class PaymobRefundError extends Error {}

/**
 * Give a payment back in full. Tries a refund; for cards, falls back to a void (Paymob only allows
 * voids before settlement, usually the same day, and some acquirers refuse refunds until then).
 * Returns the refund / void transaction id. Throws PaymobRefundError with Paymob's message.
 */
export async function refundPaymobPayment(input: {
  method: Exclude<PaymentMethod, "cod">;
  transactionId: string;
  amountCents: number;
}): Promise<{ refundId: string; via: "refund" | "void" }> {
  const config = paymobConfig(input.method);
  if (!config) throw new PaymobRefundError("Paymob isn't configured on this server.");

  const call = async (path: "refund" | "void", body: Record<string, string>) => {
    const res = await fetch(`${API}/api/acceptance/void_refund/${path}`, {
      method: "POST",
      headers: { Authorization: `Token ${config.secretKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as { id?: number | string; success?: boolean; pending?: boolean; message?: string; detail?: string } | null;
    const ok = res.ok && json?.id != null && (json.success === true || json.pending === true);
    if (!ok) console.error(`Paymob ${path} failed`, res.status);
    return { ok, id: json?.id != null ? String(json.id) : "", message: json?.message ?? json?.detail ?? `HTTP ${res.status}` };
  };

  const refund = await call("refund", { transaction_id: input.transactionId, amount_cents: String(input.amountCents) });
  if (refund.ok) return { refundId: refund.id, via: "refund" };

  if (input.method === "card") {
    const voided = await call("void", { transaction_id: input.transactionId });
    if (voided.ok) return { refundId: voided.id, via: "void" };
  }
  throw new PaymobRefundError(refund.message);
}
