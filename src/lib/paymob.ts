/**
 * Paymob helpers with no secrets or network access (the server side is src/server/paymob.ts).
 * Paymob signs transaction callbacks with HMAC-SHA512 over these fields, concatenated in this order.
 */
export const PAYMOB_HMAC_FIELDS = [
  "amount_cents",
  "created_at",
  "currency",
  "error_occured",
  "has_parent_transaction",
  "id",
  "integration_id",
  "is_3d_secure",
  "is_auth",
  "is_capture",
  "is_refunded",
  "is_standalone_payment",
  "is_voided",
  "order.id",
  "owner",
  "pending",
  "source_data.pan",
  "source_data.sub_type",
  "source_data.type",
  "success",
] as const;

function get(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

/** The string Paymob signs, from a webhook `obj` (nested JSON). */
export function hmacStringFromTransaction(obj: unknown): string {
  return PAYMOB_HMAC_FIELDS.map((f) => {
    const v = get(obj, f);
    return v === undefined || v === null ? "" : String(v);
  }).join("");
}

/** The string Paymob signs, from redirect query params (flat keys: `order`, `source_data.pan`, ...). */
export function hmacStringFromQuery(params: URLSearchParams): string {
  return PAYMOB_HMAC_FIELDS.map((f) => params.get(f === "order.id" ? "order" : f) ?? "").join("");
}

/** What we need from a Paymob transaction, from either the webhook or the redirect. */
export type PaymobResult = {
  transactionId: string;
  paymobOrderId: string;
  merchantOrderId: string | null;
  amountCents: number;
  currency: string;
  success: boolean;
  pending: boolean;
  /** A refund / void / capture transaction that points at an earlier payment. */
  isChild: boolean;
  /** The original payment, re-sent by Paymob after it was refunded or voided. */
  refunded: boolean;
};

const bool = (v: unknown) => v === true || v === "true";

export function resultFromTransaction(obj: Record<string, unknown>): PaymobResult {
  return {
    transactionId: String(obj.id ?? ""),
    paymobOrderId: String(get(obj, "order.id") ?? ""),
    merchantOrderId: (get(obj, "order.merchant_order_id") as string | undefined) ?? null,
    amountCents: Number(obj.amount_cents),
    currency: String(obj.currency ?? ""),
    success: bool(obj.success),
    pending: bool(obj.pending),
    isChild: bool(obj.has_parent_transaction) || bool(obj.is_refund) || bool(obj.is_void),
    refunded: bool(obj.is_refunded) || bool(obj.is_voided),
  };
}

export function resultFromQuery(params: URLSearchParams): PaymobResult {
  return {
    transactionId: params.get("id") ?? "",
    paymobOrderId: params.get("order") ?? "",
    merchantOrderId: params.get("merchant_order_id"),
    amountCents: Number(params.get("amount_cents")),
    currency: params.get("currency") ?? "",
    success: bool(params.get("success")),
    pending: bool(params.get("pending")),
    isChild: bool(params.get("has_parent_transaction")) || bool(params.get("is_refund")) || bool(params.get("is_void")),
    refunded: bool(params.get("is_refunded")) || bool(params.get("is_voided")),
  };
}

export type OrderPaymentState = { total: number; paymentStatus: "pending" | "paid" | "failed" | "refunded" };

/**
 * What to do with a verified result. Idempotent: repeats of the same callback change nothing,
 * and a late failure never overrides a payment that already succeeded.
 */
export function paymentOutcome(
  order: OrderPaymentState,
  r: PaymobResult,
): "markPaid" | "markFailed" | "markRefunded" | "ignore" | "amountMismatch" {
  // Refund / void transactions themselves (possibly partial) never change the order directly.
  if (r.pending || r.isChild) return "ignore";
  if (r.currency !== "EGP" || r.amountCents !== order.total) return "amountMismatch";
  // The original payment re-sent after a refund: a backup for when our own update didn't land.
  if (r.refunded) return r.success && order.paymentStatus === "paid" ? "markRefunded" : "ignore";
  if (order.paymentStatus !== "pending") return "ignore";
  return r.success ? "markPaid" : "markFailed";
}

/** Split a full name for Paymob's billing data (first_name / last_name are required). */
export function splitName(name: string): { first: string; last: string } {
  const parts = name.trim().split(/\s+/);
  return { first: parts[0] || "NA", last: parts.slice(1).join(" ") || parts[0] || "NA" };
}
