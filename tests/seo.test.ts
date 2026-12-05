import { describe, expect, it } from "vitest";
import { toProductDetail } from "@/lib/products";
import { sampleRows } from "@/lib/sample-products";
import { alternatesFor, jsonLdScript, pageMetadata, PRIVATE_PATHS, productJsonLd, robotsRules, schemaPrice, siteBaseUrl, sitemapEntries } from "@/lib/seo";

const BASE = "https://beyours.example";

describe("siteBaseUrl", () => {
  it("prefers the configured address, then Vercel's production domain, then localhost", () => {
    expect(siteBaseUrl({ NEXT_PUBLIC_SITE_URL: "https://beyours.example/", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe(BASE);
    expect(siteBaseUrl({ NEXT_PUBLIC_SITE_URL: " ", VERCEL_PROJECT_PRODUCTION_URL: "beyours-shop.vercel.app" })).toBe("https://beyours-shop.vercel.app");
    expect(siteBaseUrl({})).toBe("http://localhost:3000");
  });
});

describe("language alternates", () => {
  it("points each page at itself and its twin, Arabic by default", () => {
    expect(alternatesFor(BASE, "en", "/shop")).toEqual({
      canonical: `${BASE}/en/shop`,
      languages: { ar: `${BASE}/ar/shop`, en: `${BASE}/en/shop`, "x-default": `${BASE}/ar/shop` },
    });
    expect(alternatesFor(BASE, "ar").canonical).toBe(`${BASE}/ar`);
  });
});

describe("sitemap", () => {
  it("lists every public page and product in both languages", () => {
    const entries = sitemapEntries(BASE, ["thunder-kid-tee"]);
    expect(entries).toHaveLength((6 + 1) * 2);
    expect(entries[0]).toMatchObject({ url: `${BASE}/ar`, priority: 1, changeFrequency: "daily" });
    const product = entries.filter((e) => e.url.includes("/product/"));
    expect(product.map((e) => e.url)).toEqual([`${BASE}/ar/product/thunder-kid-tee`, `${BASE}/en/product/thunder-kid-tee`]);
    expect(product[1].alternates.languages.ar).toBe(`${BASE}/ar/product/thunder-kid-tee`);
    expect(entries.some((e) => /cart|checkout|account|admin/.test(e.url))).toBe(false);
  });

  it("adds approved extra pages at low priority", () => {
    const entries = sitemapEntries(BASE, [], ["/privacy", "/terms"]);
    expect(entries).toHaveLength((6 + 2) * 2);
    expect(entries.find((e) => e.url === `${BASE}/en/terms`)).toMatchObject({ priority: 0.2, changeFrequency: "monthly" });
  });

  it("keeps personal and staff pages out of search", () => {
    expect(PRIVATE_PATHS).toEqual(expect.arrayContaining(["/admin", "/api", "/ar/checkout", "/en/order", "/en/account", "/ar/cart"]));
  });
});

describe("product structured data", () => {
  const product = { ...toProductDetail(sampleRows[0]), images: ["https://cdn.example/a.jpg"] };

  it("describes the product with its EGP price and stock", () => {
    const ld = productJsonLd(product, "en", BASE);
    expect(ld).toMatchObject({
      "@type": "Product",
      name: "Thunder Kid Tee",
      url: `${BASE}/en/product/thunder-kid-tee`,
      image: ["https://cdn.example/a.jpg"],
      brand: { name: "BeYours" },
      offers: { priceCurrency: "EGP", price: "450.00", availability: "https://schema.org/InStock" },
    });
    expect(productJsonLd(product, "ar", BASE).name).toBe("تيشيرت ثاندر كيد");
  });

  it("says out of stock when no size × colour is left, and has no image without photos", () => {
    const empty = { ...product, images: [], variants: product.variants.map((v) => ({ ...v, stock: 0 })) };
    const ld = productJsonLd(empty, "en", BASE);
    expect(ld.offers.availability).toBe("https://schema.org/OutOfStock");
    expect(ld.image).toBeUndefined();
  });

  it("formats prices and escapes script endings", () => {
    expect(schemaPrice(45050)).toBe("450.50");
    expect(jsonLdScript({ name: "</script><b>" })).toBe('{"name":"\\u003c/script>\\u003cb>"}');
  });
});

describe("robots", () => {
  it("opens the shop, closes private paths and lists the sitemap", () => {
    const r = robotsRules(BASE, { VERCEL_ENV: "production" });
    expect(r.rules[0]).toMatchObject({ userAgent: "*", allow: "/" });
    expect(r.rules[0].disallow).toContain("/admin");
    expect(r.sitemap).toBe(`${BASE}/sitemap.xml`);
    expect(robotsRules(BASE, {}).sitemap).toBe(`${BASE}/sitemap.xml`);
  });

  it("closes Vercel preview deployments completely", () => {
    expect(robotsRules(BASE, { VERCEL_ENV: "preview" })).toEqual({ rules: [{ userAgent: "*", disallow: "/" }], sitemap: undefined });
  });
});

describe("pageMetadata", () => {
  it("sets canonical, hreflang and the sharing card for the page's language", () => {
    const m = pageMetadata({ locale: "ar", path: "/shop", title: "المتجر · BeYours", description: "تيشيرتات", base: BASE });
    expect(m.alternates).toEqual(alternatesFor(BASE, "ar", "/shop"));
    expect(m.openGraph).toMatchObject({ url: `${BASE}/ar/shop`, locale: "ar_EG", alternateLocale: ["en_US"], siteName: "BeYours", title: "المتجر · BeYours" });
    expect(m.openGraph).toMatchObject({ images: [{ url: "/ar/opengraph-image", width: 1200, height: 630 }] });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", description: "تيشيرتات" });
  });

  it("uses product photos when given", () => {
    const m = pageMetadata({ locale: "en", path: "/product/x", title: "X", images: ["https://cdn.example/x.jpg"], base: BASE });
    expect(m.openGraph).toMatchObject({ images: ["https://cdn.example/x.jpg"] });
    expect(m.twitter).toMatchObject({ images: ["https://cdn.example/x.jpg"] });
  });
});
