import { z } from "zod";
import { normalizeEgyptPhone } from "./auth";
import { MAX_QTY_PER_LINE } from "./cart";
import { customPrintPrice, type PrintPrices } from "./custom-tee";
import type { Garment } from "./garments";
import { cartSubtotal, type Piasters } from "./price";
import type { StudioSide } from "./studio";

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
      .array(z.object({ variantId: z.uuid(), qty: z.number().int().min(1).max(MAX_QTY_PER_LINE), designId: z.uuid().optional() }))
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

export type OrderItemInput = { variantId: string; qty: number; designId?: string };

/**
 * Custom prints are made for one child and can't be sold again if the parcel is refused, so an
 * order with one is paid online (card or wallet). Ready-made tees can still be paid on delivery.
 */
export function needsOnlinePayment(items: { designId?: string }[]): boolean {
  return items.some((i) => !!i.designId);
}

/** The delivery fee after the "free from" offer (null: no offer). */
export function deliveryFee(subtotal: Piasters, zoneFee: Piasters, freeFrom: Piasters | null): Piasters {
  return freeFrom !== null && subtotal >= freeFrom ? 0 : zoneFee;
}

/** Combine duplicate lines (same tee, or same design, added twice) into one line. */
export function mergeItems(items: OrderItemInput[]): OrderItemInput[] {
  const map = new Map<string, OrderItemInput>();
  for (const i of items) {
    const key = i.designId ?? i.variantId;
    const seen = map.get(key);
    map.set(key, seen ? { ...seen, qty: seen.qty + i.qty } : { ...i });
  }
  return [...map.values()];
}

/** Variant row as loaded by the server for pricing (prices from the database, never the browser). */
export type PricingVariant = {
  id: string;
  stock: number;
  /** `blank_garment`: which garment a Studio blank is (missing on older rows: the tee). */
  product: { name_en: string; name_ar: string; base_price: number; is_active: boolean; is_blank: boolean; blank_garment?: string | null };
  age_size: string;
  color: string;
};

export type PricedLine = {
  variantId: string;
  qty: number;
  unitPrice: Piasters;
  /** Print price per tee for custom designs (0 for ready-made tees). */
  customPrint: Piasters;
  designId?: string;
  nameEn: string;
  nameAr: string;
  size: string;
  color: string;
};

/** A saved design as checkout sees it, already checked to belong to this customer or browser. */
export type OrderDesign = { garment?: Garment; color: string; size: string; sides: StudioSide[] };
export type CustomPricing = { designs: Map<string, OrderDesign>; prices: PrintPrices };
const NO_CUSTOM: CustomPricing = { designs: new Map(), prices: { printPrice: null, secondSidePrice: 0, sleevePrice: null } };

export type PricingResult =
  | { ok: true; lines: PricedLine[]; subtotal: Piasters; shippingFee: Piasters; total: Piasters }
  | { ok: false; error: "unavailable" | "outOfStock"; variantId: string };

/**
 * Recalculate the order from database rows. The browser cart's prices are ignored.
 * Custom lines print a saved design on a hidden blank (one per garment): the blank must be the
 * design's garment and the variant must match the design's colour and size, custom tees must be on sale (blank active, print price set), and the
 * price is the blank's price plus the print price for the design's printed sides.
 */
export function priceOrder(items: OrderItemInput[], variants: PricingVariant[], zoneFee: Piasters, custom: CustomPricing = NO_CUSTOM, freeShippingFrom: Piasters | null = null): PricingResult {
  const byId = new Map(variants.map((v) => [v.id, v]));
  const lines: PricedLine[] = [];
  const wanted = new Map<string, number>();
  for (const item of mergeItems(items)) {
    const v = byId.get(item.variantId);
    if (!v || !v.product.is_active) return { ok: false, error: "unavailable", variantId: item.variantId };

    let customPrint = 0;
    if (item.designId || v.product.is_blank) {
      const design = item.designId ? custom.designs.get(item.designId) : undefined;
      const print = design ? customPrintPrice(design.sides, custom.prices) : null;
      // A blank alone, someone else's design, another garment, a mismatched variant or no print price yet.
      const sameGarment = (v.product.blank_garment ?? "tee") === (design?.garment ?? "tee");
      if (!v.product.is_blank || !design || !sameGarment || print === null || design.color !== v.color || design.size !== v.age_size) {
        return { ok: false, error: "unavailable", variantId: item.variantId };
      }
      customPrint = print;
    }

    // Several designs can use the same blank variant: check stock against their total.
    const total = (wanted.get(v.id) ?? 0) + item.qty;
    if (v.stock < total) return { ok: false, error: "outOfStock", variantId: item.variantId };
    wanted.set(v.id, total);

    lines.push({
      variantId: v.id,
      qty: item.qty,
      unitPrice: v.product.base_price,
      customPrint,
      designId: item.designId,
      nameEn: v.product.name_en,
      nameAr: v.product.name_ar,
      size: v.age_size,
      color: v.color,
    });
  }
  const subtotal = cartSubtotal(lines.map((l) => ({ unitPrice: l.unitPrice, qty: l.qty, customPrint: l.customPrint })));
  const shippingFee = deliveryFee(subtotal, zoneFee, freeShippingFrom);
  return { ok: true, lines, subtotal, shippingFee, total: subtotal + shippingFee };
}
