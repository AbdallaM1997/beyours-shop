import { describe, expect, it } from "vitest";
import { checkoutSchema, fieldErrors, mergeItems, priceOrder, type PricingVariant } from "@/lib/checkout";

const V1 = "11111111-1111-4111-8111-111111111111";
const V2 = "22222222-2222-4222-8222-222222222222";

const valid = {
  name: "Mona Ali",
  phone: "010 1234 5678",
  email: "",
  zoneId: "1",
  city: "Nasr City",
  street: "Abbas El Akkad",
  building: "12",
  floor: "3",
  apartment: "",
  landmark: "",
  notes: "",
  paymentMethod: "cod",
  locale: "ar",
  items: [{ variantId: V1, qty: 2 }],
};

const variant = (id: string, over: Partial<PricingVariant> = {}): PricingVariant => ({
  id,
  stock: 5,
  age_size: "4-5",
  color: "white",
  product: { name_en: "Thunder Kid Tee", name_ar: "تيشيرت ثاندر كيد", base_price: 45000, is_active: true },
  ...over,
});

describe("checkoutSchema", () => {
  it("accepts a cash-on-delivery order and normalises fields", () => {
    const r = checkoutSchema.safeParse(valid);
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.phone).toBe("+201012345678");
    expect(r.data.zoneId).toBe(1);
    expect(r.data.email).toBeUndefined();
    expect(r.data.apartment).toBeUndefined();
  });

  it("reports field errors by name", () => {
    const r = checkoutSchema.safeParse({ ...valid, name: "M", phone: "0223456789", building: "" });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(fieldErrors(r.error)).toMatchObject({ name: "invalid", phone: "phone", building: "invalid" });
  });

  it("requires an email for card and wallet payments", () => {
    const r = checkoutSchema.safeParse({ ...valid, paymentMethod: "card" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).email).toBe("emailRequired");
    expect(checkoutSchema.safeParse({ ...valid, paymentMethod: "wallet", email: "Mona@Example.com" }).success).toBe(true);
  });

  it("rejects bad carts", () => {
    expect(checkoutSchema.safeParse({ ...valid, items: [] }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...valid, items: [{ variantId: "sample-x", qty: 1 }] }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...valid, items: [{ variantId: V1, qty: 11 }] }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...valid, paymentMethod: "bitcoin" }).success).toBe(false);
  });
});

describe("priceOrder", () => {
  it("prices from database rows, not the browser, and adds shipping", () => {
    const r = priceOrder([{ variantId: V1, qty: 2 }, { variantId: V2, qty: 1 }], [variant(V1), variant(V2, { product: { ...variant(V2).product, base_price: 48000 } })], 6000);
    expect(r).toMatchObject({ ok: true, subtotal: 138000, shippingFee: 6000, total: 144000 });
  });

  it("merges duplicate lines before checking stock", () => {
    expect(mergeItems([{ variantId: V1, qty: 2 }, { variantId: V1, qty: 3 }])).toEqual([{ variantId: V1, qty: 5 }]);
    expect(priceOrder([{ variantId: V1, qty: 3 }, { variantId: V1, qty: 3 }], [variant(V1)], 0)).toEqual({ ok: false, error: "outOfStock", variantId: V1 });
  });

  it("rejects missing or inactive products", () => {
    expect(priceOrder([{ variantId: V2, qty: 1 }], [variant(V1)], 0)).toEqual({ ok: false, error: "unavailable", variantId: V2 });
    expect(priceOrder([{ variantId: V1, qty: 1 }], [variant(V1, { product: { ...variant(V1).product, is_active: false } })], 0)).toMatchObject({ ok: false, error: "unavailable" });
  });
});
