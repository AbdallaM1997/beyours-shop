import { describe, expect, it } from "vitest";
import { egpToPiasters, missingVariants, parseStockForm, piastersToEgp, productSchema, skuFor } from "@/lib/admin-products";

const valid = {
  slug: "Thunder-Kid-Tee",
  name_en: "Thunder Kid Tee",
  name_ar: "تيشيرت ثاندر كيد",
  description_en: "",
  description_ar: "  ",
  category: "boys",
  price: "450",
  display_color: "white",
  is_active: "on",
};

describe("admin product form", () => {
  it("converts EGP to piasters exactly", () => {
    expect(egpToPiasters("450")).toBe(45000);
    expect(egpToPiasters("450.5")).toBe(45050);
    expect(egpToPiasters("1,250.75")).toBe(125075);
    expect(egpToPiasters("0.07")).toBe(7);
    for (const bad of ["", "-5", "4.555", "abc", "1e3"]) expect(egpToPiasters(bad)).toBeNull();
    expect(piastersToEgp(45000)).toBe("450");
    expect(piastersToEgp(45050)).toBe("450.50");
  });

  it("parses a product, normalising slug, blanks and checkboxes", () => {
    const r = productSchema.parse(valid);
    expect(r).toMatchObject({ slug: "thunder-kid-tee", price: 45000, description_en: null, description_ar: null, is_active: true, is_customizable: false });
  });

  it("rejects bad slugs, prices and categories", () => {
    expect(productSchema.safeParse({ ...valid, slug: "thunder kid" }).success).toBe(false);
    expect(productSchema.safeParse({ ...valid, slug: "-x-" }).success).toBe(false);
    expect(productSchema.safeParse({ ...valid, price: "0" }).success).toBe(false);
    expect(productSchema.safeParse({ ...valid, category: "adults" }).success).toBe(false);
    expect(productSchema.safeParse({ ...valid, display_color: "purple" }).success).toBe(false);
  });
});

describe("stock grid", () => {
  const id = "9bf8baf7-117a-46e7-ab97-91fa24b5a284";
  it("reads stock inputs and skips blanks", () => {
    expect(parseStockForm([["stock:" + id, "12"], ["other", "x"], ["stock:" + id.replace("9b", "8b"), ""]])).toEqual({
      ok: true,
      updates: [{ id, stock: 12 }],
    });
  });
  it("rejects negative, fractional and huge numbers and bad ids", () => {
    for (const v of ["-1", "2.5", "100000", "abc"]) expect(parseStockForm([["stock:" + id, v]]).ok).toBe(false);
    expect(parseStockForm([["stock:not-a-uuid", "1"]]).ok).toBe(false);
  });
  it("adds only the missing sizes for a colour", () => {
    const made = missingVariants("peace-out-tee", "lime", [{ age_size: "2-3", color: "lime" }, { age_size: "4-5", color: "pink" }]);
    expect(made.map((v) => v.age_size)).toEqual(["4-5", "6-7", "8-9", "10-11", "12-14"]);
    expect(made[0]).toEqual({ age_size: "4-5", color: "lime", stock: 0, sku: skuFor("peace-out-tee", "4-5", "lime") });
  });
});
