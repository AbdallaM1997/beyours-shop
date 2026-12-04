import { z } from "zod";
import { AGE_SIZES, CATEGORIES, TEE_COLORS } from "./products";
import type { Piasters } from "./price";

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_STOCK = 10_000;

/** "450", "450.5", "1,250.75" (EGP) → piasters. Null when it isn't a sensible price. */
export function egpToPiasters(input: string): Piasters | null {
  const clean = input.trim().replace(/,/g, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, frac = ""] = clean.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** Piasters → plain EGP text for an input field ("450" or "450.50"). */
export function piastersToEgp(amount: Piasters): string {
  return amount % 100 === 0 ? String(amount / 100) : (amount / 100).toFixed(2);
}

/** SKU used for new variants, matching the seed data: THUNDER-KID-TEE-2-3-white. */
export function skuFor(slug: string, size: string, color: string) {
  return `${slug.toUpperCase()}-${size}-${color}`;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

/** Product details form (admin). Field errors are keyed by input name. */
export const productSchema = z.object({
  slug: z.string().trim().toLowerCase().min(3).max(60).regex(SLUG_RE, "slug"),
  name_en: z.string().trim().min(2).max(80),
  name_ar: z.string().trim().min(2).max(80),
  description_en: optionalText(1000),
  description_ar: optionalText(1000),
  category: z.enum(CATEGORIES),
  price: z.string().transform((v, ctx) => {
    const p = egpToPiasters(v);
    if (p === null || p <= 0) ctx.addIssue({ code: "custom", message: "price" });
    return p ?? 0;
  }),
  display_color: z.enum(TEE_COLORS),
  is_active: checkbox,
  is_customizable: checkbox,
});
export type ProductInput = z.output<typeof productSchema>;

/**
 * Stock grid form: inputs named `stock:<variantId>`. Returns the changes, or the first bad id.
 * Empty inputs are skipped so a partly filled grid doesn't zero anything.
 */
export function parseStockForm(entries: Iterable<[string, FormDataEntryValue]>):
  | { ok: true; updates: { id: string; stock: number }[] }
  | { ok: false; id: string } {
  const updates: { id: string; stock: number }[] = [];
  for (const [key, raw] of entries) {
    if (!key.startsWith("stock:")) continue;
    const id = key.slice(6);
    const value = String(raw).trim();
    if (value === "") continue;
    const n = Number(value);
    if (!z.uuid().safeParse(id).success || !Number.isInteger(n) || n < 0 || n > MAX_STOCK) return { ok: false, id };
    updates.push({ id, stock: n });
  }
  return { ok: true, updates };
}

/** Variants to create so a product has every age size in the given colour. */
export function missingVariants(slug: string, color: string, existing: { age_size: string; color: string }[]) {
  const have = new Set(existing.filter((v) => v.color === color).map((v) => v.age_size));
  return AGE_SIZES.filter((s) => !have.has(s)).map((size) => ({ age_size: size, color, stock: 0, sku: skuFor(slug, size, color) }));
}
