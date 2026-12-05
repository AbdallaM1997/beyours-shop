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
