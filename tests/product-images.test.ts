import { describe, expect, it } from "vitest";
import { checkImageFile, imagePathFor, isProductImagePath, isReorderOf, productImageUrl } from "@/lib/product-images";

const pid = "e68583d7-68c5-492f-9041-59333c987a51";
const img = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("product photos", () => {
  it("accepts JPEG, PNG and WebP up to 5 MB", () => {
    expect(checkImageFile({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(checkImageFile({ type: "image/webp", size: 5 * 1024 * 1024 })).toBeNull();
    expect(checkImageFile({ type: "image/gif", size: 10 })).toBe("type");
    expect(checkImageFile({ type: "image/svg+xml", size: 10 })).toBe("type");
    expect(checkImageFile({ type: "image/png", size: 5 * 1024 * 1024 + 1 })).toBe("size");
  });

  it("only accepts paths inside the product's own folder", () => {
    const path = imagePathFor(pid, img, "image/webp");
    expect(path).toBe(`${pid}/${img}.webp`);
    expect(isProductImagePath(pid, path)).toBe(true);
    expect(isProductImagePath(pid, `${pid}/../other/${img}.webp`)).toBe(false);
    expect(isProductImagePath(pid, `${img}/${img}.webp`)).toBe(false);
    expect(isProductImagePath(pid, `${pid}/${img}.svg`)).toBe(false);
    expect(isProductImagePath("not-a-uuid", `not-a-uuid/${img}.png`)).toBe(false);
  });

  it("builds public URLs", () => {
    expect(productImageUrl(`${pid}/${img}.png`, "https://x.supabase.co/")).toBe(
      `https://x.supabase.co/storage/v1/object/public/product-images/${pid}/${img}.png`,
    );
    expect(productImageUrl("a.png", "")).toBeNull();
  });

  it("checks a new photo order is the same photos", () => {
    expect(isReorderOf(["a", "b", "c"], ["c", "a", "b"])).toBe(true);
    expect(isReorderOf(["a", "b"], ["a", "a"])).toBe(false);
    expect(isReorderOf(["a", "b"], ["a", "b", "x"])).toBe(false);
    expect(isReorderOf(["a", "b"], ["a", "x"])).toBe(false);
  });
});
