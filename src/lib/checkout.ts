import { z } from "zod";
import { normalizeEgyptPhone } from "./auth";
import { MAX_QTY_PER_LINE } from "./cart";
import { cartSubtotal, type Piasters } from "./price";

export const PAYMENT_METHODS = ["cod", "card", "wallet"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const MAX_LINES = 20;

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** What the checkout form sends. Field errors use these keys so the form can show them next to inputs. */
export const checkoutSchema = z
  .object({
    name: text(2, 80),
    phone: z.string().transform((v, ctx) => {
      const n = normalizeEgyptPhone(v);
      if (!n) ctx.addIssue({ code: "custom", message: "phone" });
      return n ?? "";
    }),
    email: z
      .string()
      .trim()
      .max(254)
      .optional()
      .transform((v) => (v ? v.toLowerCase() : undefined))
      .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), "email"),
    zoneId: z.coerce.number().int().positive(),
    city: text(2, 80),
    street: text(2, 160),
    building: text(1, 40),
    floor: optionalText(20),
    apartment: optionalText(20),
    landmark: optionalText(160),
    notes: optionalText(500),
    paymentMethod: z.enum(PAYMENT_METHODS),
    locale: z.enum(["ar", "en"]),
    items: z
      .array(z.object({ variantId: z.uuid(), qty: z.number().int().min(1).max(MAX_QTY_PER_LINE) }))
      .min(1)
      .max(MAX_LINES),
  })
  // Paymob needs an email for card and wallet payments.
  .refine((d) => d.paymentMethod === "cod" || !!d.email, { path: ["email"], message: "emailRequired" });

export type CheckoutInput = z.input<typeof checkoutSchema>;
export type CheckoutData = z.output<typeof checkoutSchema>;

/** Field name → error code, for the form. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.code === "custom" ? issue.message : "invalid";
  }
  return out;
}

/** Combine duplicate variants (same tee added twice) into one line. */
export function mergeItems(items: { variantId: string; qty: number }[]) {
  const map = new Map<string, number>();
  for (const i of items) map.set(i.variantId, (map.get(i.variantId) ?? 0) + i.qty);
  return [...map].map(([variantId, qty]) => ({ variantId, qty }));
}

/** Variant row as loaded by the server for pricing (prices from the database, never the browser). */
export type PricingVariant = {
  id: string;
  stock: number;
  product: { name_en: string; name_ar: string; base_price: number; is_active: boolean };
  age_size: string;
  color: string;
};

export type PricedLine = { variantId: string; qty: number; unitPrice: Piasters; nameEn: string; nameAr: string; size: string; color: string };

export type PricingResult =
  | { ok: true; lines: PricedLine[]; subtotal: Piasters; shippingFee: Piasters; total: Piasters }
  | { ok: false; error: "unavailable" | "outOfStock"; variantId: string };

/** Recalculate the order from database rows. The browser cart's prices are ignored. */
export function priceOrder(
  items: { variantId: string; qty: number }[],
  variants: PricingVariant[],
  shippingFee: Piasters,
): PricingResult {
  const byId = new Map(variants.map((v) => [v.id, v]));
  const lines: PricedLine[] = [];
  for (const item of mergeItems(items)) {
    const v = byId.get(item.variantId);
    if (!v || !v.product.is_active) return { ok: false, error: "unavailable", variantId: item.variantId };
    if (v.stock < item.qty) return { ok: false, error: "outOfStock", variantId: item.variantId };
    lines.push({
      variantId: v.id,
      qty: item.qty,
      unitPrice: v.product.base_price,
      nameEn: v.product.name_en,
      nameAr: v.product.name_ar,
      size: v.age_size,
      color: v.color,
    });
  }
  const subtotal = cartSubtotal(lines.map((l) => ({ unitPrice: l.unitPrice, qty: l.qty })));
  return { ok: true, lines, subtotal, shippingFee, total: subtotal + shippingFee };
}
