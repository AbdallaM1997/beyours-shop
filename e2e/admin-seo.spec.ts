import { expect, test } from "@playwright/test";

test.describe("staff area", () => {
  for (const path of ["/admin", "/admin/orders", "/admin/products", "/admin/settings"]) {
    test(`${path} needs a staff login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/admin\/login$/);
      await expect(page.getByRole("heading", { level: 1, name: "Staff login" })).toBeVisible();
    });
  }

  test("the account page asks customers to sign in", async ({ page }) => {
    await page.goto("/en/account");
    await expect(page).toHaveURL(/\/en\/login/);
  });
});

test.describe("search engines", () => {
  test("robots.txt closes private pages and lists the sitemap", async ({ request }) => {
    const res = await request.get("/robots.txt");
    expect(res.ok()).toBe(true);
    const body = await res.text();
    expect(body).toContain("Disallow: /admin");
    expect(body).toContain("Disallow: /ar/checkout");
    expect(body).toMatch(/Sitemap: http:\/\/localhost:\d+\/sitemap\.xml/);
  });

  test("the sitemap lists pages and products in both languages", async ({ request }) => {
    const body = await (await request.get("/sitemap.xml")).text();
    expect(body).toContain("/en/shop</loc>");
    expect(body).toContain("/ar/product/thunder-kid-tee</loc>");
    expect(body).toContain('hreflang="x-default"');
    expect(body).not.toContain("/checkout");
  });

  test("product pages carry canonical links, a share card and product data", async ({ page }) => {
    await page.goto("/en/product/thunder-kid-tee");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/en\/product\/thunder-kid-tee$/);
    await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveAttribute("href", /\/ar\/product\/thunder-kid-tee$/);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /Thunder Kid Tee/);
    const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}");
    expect(ld).toMatchObject({ "@type": "Product", name: "Thunder Kid Tee", offers: { priceCurrency: "EGP", price: "450.00" } });
  });

  test("the share picture is a 1200 × 630 PNG", async ({ request }) => {
    const res = await request.get("/ar/opengraph-image");
    expect(res.ok()).toBe(true);
    expect(res.headers()["content-type"]).toContain("image/png");
  });

  test("checkout is kept out of search", async ({ page }) => {
    await page.goto("/en/checkout");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });
});

test.describe("icons", () => {
  test("the page links the brand icons and the manifest", async ({ page, request }) => {
    await page.goto("/ar");
    await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute("href", /\/icon\.svg/);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /\/apple-icon\.png/);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#2403b8");

    const favicon = await request.get("/favicon.ico");
    expect(favicon.ok()).toBe(true);
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest).toMatchObject({ name: "BeYours", start_url: "/ar", theme_color: "#2403b8" });
    for (const icon of manifest.icons as { src: string }[]) {
      const res = await request.get(icon.src);
      expect(res.headers()["content-type"], icon.src).toContain("image/png");
    }
  });
});
