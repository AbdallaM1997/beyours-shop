import { describe, expect, it } from "vitest";
import { checkoutSchema, deliveryFee, fieldErrors, mergeItems, needsOnlinePayment, priceOrder, type OrderDesign, type PricingVariant } from "@/lib/checkout";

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
  product: { name_en: "Thunder Kid Tee", name_ar: "تيشيرت ثاندر كيد", base_price: 45000, is_active: true, is_blank: false },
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

describe("delivery and payment rules", () => {
  it("makes delivery free from the set subtotal", () => {
    expect(deliveryFee(139900, 9000, 140000)).toBe(9000);
    expect(deliveryFee(140000, 9000, 140000)).toBe(0);
    expect(deliveryFee(999999, 9000, null)).toBe(9000);
    expect(priceOrder([{ variantId: V1, qty: 4 }], [variant(V1)], 9000, undefined, 140000)).toMatchObject({ ok: true, shippingFee: 0, total: 180000 });
  });

  it("asks for online payment as soon as one line is a custom design", () => {
    expect(needsOnlinePayment([{}, {}])).toBe(false);
    expect(needsOnlinePayment([{}, { designId: V2 }])).toBe(true);
  });
});

describe("priceOrder with custom designs", () => {
  const BLANK = "33333333-3333-4333-8333-333333333333";
  const D1 = "44444444-4444-4444-8444-444444444444";
  const D2 = "55555555-5555-4555-8555-555555555555";
  const blank = (over: Partial<PricingVariant> = {}) =>
    variant(BLANK, { age_size: "6-7", color: "pink", stock: 3, product: { name_en: "Custom tee", name_ar: "تيشيرت بتصميمك", base_price: 30000, is_active: true, is_blank: true }, ...over });
  const custom = (designs: Record<string, OrderDesign>, printPrice: number | null = 15000, sleevePrice: number | null = 4000) => ({
    designs: new Map(Object.entries(designs)),
    prices: { printPrice, secondSidePrice: 8000, sleevePrice },
  });
  const pinkFront: OrderDesign = { color: "pink", size: "6-7", sides: ["front"] };

  it("prices the blank plus the print, with the second side extra", () => {
    const r = priceOrder(
      [{ variantId: BLANK, qty: 1, designId: D1 }, { variantId: BLANK, qty: 2, designId: D2 }, { variantId: V1, qty: 1 }],
      [blank(), variant(V1)],
      5000,
      custom({ [D1]: pinkFront, [D2]: { ...pinkFront, sides: ["front", "back"] } }),
    );
    expect(r.ok && r.lines.map((l) => [l.designId, l.unitPrice, l.customPrint, l.qty])).toEqual([
      [D1, 30000, 15000, 1],
      [D2, 30000, 23000, 2],
      [undefined, 45000, 0, 1],
    ]);
    expect(r).toMatchObject({ subtotal: 45000 + 2 * 53000 + 45000, total: 196000 + 5000 });
  });

  it("checks stock across designs that use the same blank tee", () => {
    const r = priceOrder([{ variantId: BLANK, qty: 2, designId: D1 }, { variantId: BLANK, qty: 2, designId: D2 }], [blank()], 0, custom({ [D1]: pinkFront, [D2]: pinkFront }));
    expect(r).toEqual({ ok: false, error: "outOfStock", variantId: BLANK });
  });

  it("refuses a blank alone, unknown designs, mismatched tees and custom tees that aren't on sale", () => {
    const off = { ok: false, error: "unavailable", variantId: BLANK };
    expect(priceOrder([{ variantId: BLANK, qty: 1 }], [blank()], 0, custom({}))).toEqual(off);
    expect(priceOrder([{ variantId: BLANK, qty: 1, designId: D1 }], [blank()], 0, custom({}))).toEqual(off);
    expect(priceOrder([{ variantId: BLANK, qty: 1, designId: D1 }], [blank()], 0, custom({ [D1]: { ...pinkFront, color: "blue" } }))).toEqual(off);
    expect(priceOrder([{ variantId: BLANK, qty: 1, designId: D1 }], [blank()], 0, custom({ [D1]: pinkFront }, null))).toEqual(off);
    expect(priceOrder([{ variantId: BLANK, qty: 1, designId: D1 }], [blank({ product: { ...blank().product, is_active: false } })], 0, custom({ [D1]: pinkFront }))).toEqual(off);
    // Sleeve prints without a sleeve price.
    expect(priceOrder([{ variantId: BLANK, qty: 1, designId: D1 }], [blank()], 0, custom({ [D1]: { ...pinkFront, sides: ["front", "leftSleeve"] } }, 15000, null))).toEqual(off);
    // A design can't be printed on a ready-made tee.
    expect(priceOrder([{ variantId: V1, qty: 1, designId: D1 }], [variant(V1)], 0, custom({ [D1]: pinkFront }))).toMatchObject({ error: "unavailable" });
  });

  it("prints a design only on its own garment's blank", () => {
    const hoodie = blank({ product: { ...blank().product, name_en: "Custom hoodie", blank_garment: "hoodie" } });
    const off = { ok: false, error: "unavailable", variantId: BLANK };
    expect(priceOrder([{ variantId: BLANK, qty: 1, designId: D1 }], [hoodie], 0, custom({ [D1]: pinkFront }))).toEqual(off);
    expect(priceOrder([{ variantId: BLANK, qty: 1, designId: D1 }], [blank()], 0, custom({ [D1]: { ...pinkFront, garment: "hoodie" } }))).toEqual(off);
    expect(priceOrder([{ variantId: BLANK, qty: 1, designId: D1 }], [hoodie], 0, custom({ [D1]: { ...pinkFront, garment: "hoodie" } }))).toMatchObject({ ok: true });
  });

  it("keeps two designs on the same blank as separate lines", () => {
    expect(mergeItems([{ variantId: BLANK, qty: 1, designId: D1 }, { variantId: BLANK, qty: 1, designId: D2 }, { variantId: BLANK, qty: 2, designId: D1 }])).toEqual([
      { variantId: BLANK, qty: 3, designId: D1 },
      { variantId: BLANK, qty: 1, designId: D2 },
    ]);
  });
});
