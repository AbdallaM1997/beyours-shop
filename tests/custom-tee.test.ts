import { describe, expect, it } from "vitest";
import { addItem, lineKey, lineTotal, parseCart, removeItem, setQty, toPriceLines, type CartItem } from "@/lib/cart";
import { customPrintPrice } from "@/lib/custom-tee";
import { cartSubtotal } from "@/lib/price";
import { parsePrintPricesForm } from "@/lib/shop-settings";

describe("customPrintPrice", () => {
  const prices = { printPrice: 15000, secondSidePrice: 8000 };
  it("charges one side, plus the extra for a second side", () => {
    expect(customPrintPrice(1, prices)).toBe(15000);
    expect(customPrintPrice(2, prices)).toBe(23000);
  });
  it("is off sale without a print price, and needs something to print", () => {
    expect(customPrintPrice(1, { printPrice: null, secondSidePrice: 0 })).toBeNull();
    expect(customPrintPrice(0, prices)).toBeNull();
  });
});

describe("parsePrintPricesForm", () => {
  it("reads EGP into piasters", () => {
    expect(parsePrintPricesForm({ printPrice: "150", secondSidePrice: "80.5" })).toEqual({ ok: true, prices: { printPrice: 15000, secondSidePrice: 8050 } });
  });
  it("treats an empty print price as not on sale and an empty second side as free", () => {
    expect(parsePrintPricesForm({ printPrice: " ", secondSidePrice: "" })).toEqual({ ok: true, prices: { printPrice: null, secondSidePrice: 0 } });
  });
  it("flags nonsense and a zero print price", () => {
    expect(parsePrintPricesForm({ printPrice: "abc", secondSidePrice: "-5" })).toEqual({ ok: false, fields: { printPrice: "price", secondSidePrice: "price" } });
    expect(parsePrintPricesForm({ printPrice: "0" })).toEqual({ ok: false, fields: { printPrice: "price" } });
  });
});

describe("cart lines with designs", () => {
  const BLANK = "33333333-3333-4333-8333-333333333333";
  const line = (over: Partial<CartItem> = {}): CartItem => ({
    variantId: BLANK,
    slug: "custom-tee",
    name: { en: "Custom tee", ar: "تيشيرت بتصميمك" },
    size: "6-7",
    color: "pink",
    unitPrice: 30000,
    qty: 1,
    maxQty: 5,
    designId: "d1",
    customPrint: 15000,
    preview: "data:image/jpeg;base64,AAAA",
    ...over,
  });

  it("keeps two designs on the same blank tee as two lines, and merges the same design", () => {
    let items = addItem([], line());
    items = addItem(items, line({ designId: "d2" }));
    items = addItem(items, line({ qty: 2 }));
    expect(items.map((i) => [lineKey(i), i.qty])).toEqual([["d1", 3], ["d2", 1]]);
    expect(setQty(items, "d2", 4).map((i) => i.qty)).toEqual([3, 4]);
    expect(removeItem(items, "d1").map(lineKey)).toEqual(["d2"]);
  });

  it("adds the print to the line and the subtotal", () => {
    expect(lineTotal(line({ qty: 2 }))).toBe(90000);
    expect(cartSubtotal(toPriceLines([line({ qty: 2 }), line({ designId: undefined, customPrint: undefined, variantId: "v", unitPrice: 45000 })]))).toBe(135000);
  });

  it("keeps stored design lines and drops bad previews", () => {
    expect(parseCart(JSON.stringify([line()]))).toHaveLength(1);
    expect(parseCart(JSON.stringify([line({ preview: "javascript:alert(1)" })]))).toHaveLength(0);
    expect(parseCart(JSON.stringify([line({ customPrint: -1 })]))).toHaveLength(0);
  });
});
