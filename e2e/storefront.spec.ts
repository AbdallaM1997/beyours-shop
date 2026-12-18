import { expect, test } from "@playwright/test";

test.describe("languages", () => {
  test.describe("Arabic browser", () => {
    test.use({ locale: "ar-EG" });

    test("opens in Arabic, right to left, and switches to English", async ({ page }) => {
      await page.goto("/");
      await expect(page).toHaveURL(/\/ar$/);
      await expect(page.locator("html")).toHaveAttribute("lang", "ar");
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

      await page.getByRole("button", { name: "English" }).click();
      await expect(page).toHaveURL(/\/en$/);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");

      await page.getByRole("button", { name: "عربي" }).click();
      await expect(page).toHaveURL(/\/ar$/);
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    });
  });

  test.describe("other languages", () => {
    test.use({ locale: "fr-FR" });

    test("fall back to Arabic", async ({ page }) => {
      await page.goto("/");
      await expect(page).toHaveURL(/\/ar$/);
    });
  });

  test.describe("English browser", () => {
    test.use({ locale: "en-US" });

    test("opens in English", async ({ page }) => {
      await page.goto("/");
      await expect(page).toHaveURL(/\/en$/);
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    });
  });
});

test.describe("shop", () => {
  test("lists the tees and filters by category", async ({ page }) => {
    await page.goto("/en/shop");
    await expect(page.getByRole("heading", { level: 1, name: "Shop" })).toBeVisible();
    await expect(page.getByText("4 tees")).toBeVisible();
    for (const name of ["Thunder Kid Tee", "Big Mouth Tee", "Peace Out Tee", "Electric Blue Tee"]) {
      await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
    }

    // Unisex tees show under both boys and girls.
    await page.goto("/en/shop?c=girls");
    await expect(page.getByRole("heading", { level: 1, name: "Girls" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Peace Out Tee/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Big Mouth Tee/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Thunder Kid Tee/ })).toHaveCount(0);
  });

  test("opens a product from the shop", async ({ page }) => {
    await page.goto("/ar/shop");
    await page.getByRole("link", { name: /تيشيرت بيس أوت/ }).click();
    await expect(page).toHaveURL(/\/ar\/product\/peace-out-tee$/);
    await expect(page.getByRole("heading", { level: 1, name: "تيشيرت بيس أوت" })).toBeVisible();
  });
});

// Every storefront page must fit a 375px phone without sideways scrolling, in both directions.
const PAGES = ["", "/shop", "/product/thunder-kid-tee", "/cart", "/checkout", "/size-guide", "/shipping", "/faq", "/login", "/privacy", "/terms"];
for (const locale of ["ar", "en"]) {
  test(`${locale} pages load without sideways scrolling`, async ({ page }) => {
    for (const path of PAGES) {
      const res = await page.goto(`/${locale}${path}`);
      expect(res?.status(), `${locale}${path}`).toBe(200);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `/${locale}${path} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(0);
    }
  });
}

test("unknown pages show the not-found page", async ({ page }) => {
  const res = await page.goto("/en/product/no-such-tee");
  expect(res?.status()).toBe(404);
});

test.describe("phone menu", () => {
  test("opens the shop sections and the Studio on small screens", async ({ page, isMobile }) => {
    await page.goto("/en");
    const menu = page.getByRole("button", { name: "Menu" });
    if (!isMobile) {
      // Wide screens show the links in the header instead.
      await expect(menu).toBeHidden();
      await expect(page.getByRole("banner").getByRole("link", { name: "Girls" })).toBeVisible();
      return;
    }

    await menu.click();
    const close = page.getByRole("button", { name: "Close menu" });
    await expect(close).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toBeFocused();

    await menu.click();
    await page.getByRole("banner").getByRole("link", { name: "Girls" }).click();
    await expect(page).toHaveURL(/\/en\/shop\?c=girls$/);
    await expect(page.getByRole("heading", { level: 1, name: "Girls" })).toBeVisible();
    await expect(menu).toHaveAttribute("aria-expanded", "false");

    await menu.click();
    await page.getByRole("banner").getByRole("link", { name: /Design Studio/ }).click();
    await expect(page).toHaveURL(/\/en\/studio$/);
  });

  test("works in Arabic", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone only");
    await page.goto("/ar");
    await page.getByRole("button", { name: "القائمة" }).click();
    await page.getByRole("banner").getByRole("link", { name: "المتجر" }).click();
    await expect(page).toHaveURL(/\/ar\/shop$/);
  });
});

// Pages that fill in after loading (the cart lives in the browser, the Studio editor loads
// later) must not push what's on screen around. Google counts a layout shift score above 0.1 as poor.
test("pages that load in the browser don't jump", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
        if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  for (const path of ["/ar/cart", "/ar/checkout", "/ar/studio", "/en/studio"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    expect(cls, `${path} layout shift`).toBeLessThan(0.1);
  }
});

test.describe("Studio and fonts load fast", () => {
  test("the Studio panels come from the server, before the editor code", async ({ browser }) => {
    // Without JavaScript the editor can't start, but the panels, toolbar and tee are all there.
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto("/en/studio");
    await expect(page.getByRole("heading", { level: 1, name: "Design Studio" })).toBeVisible();
    await expect(page.getByRole("button", { name: "+ Text" })).toBeVisible();
    await expect(page.getByRole("toolbar")).toBeVisible();
    await ctx.close();
  });

  test("the editor covers the whole tee and takes a text layer on the front and the back", async ({ page }) => {
    await page.goto("/en/studio");
    // One live canvas per side of the tee: front and back, sleeves included.
    await expect(page.locator(".upper-canvas")).toHaveCount(2);
    await expect(page.getByText("Put things anywhere on the tee, sleeves too.", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "+ Text" }).click();
    await expect(page.getByRole("button", { name: /Undo/ })).toBeEnabled();

    const sides = page.getByRole("group", { name: "Side of the tee" });
    await expect(sides.getByRole("button", { name: /Front/ })).toContainText("1");
    await sides.getByRole("button", { name: /Back/ }).click();
    await expect(sides.getByRole("button", { name: /Back/ })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: /Undo/ })).toBeDisabled();
    await page.getByRole("button", { name: "+ Text" }).click();
    await expect(sides.getByRole("button", { name: /Back/ })).toContainText("1");
    await expect(page.getByRole("heading", { name: /Layers · Back/ })).toBeVisible();

    // The selected text's font can be changed.
    const fonts = page.getByRole("group", { name: "Font" });
    await expect(fonts.getByRole("button", { name: "Fredoka" })).toHaveAttribute("aria-pressed", "true");
    await fonts.getByRole("button", { name: "Bungee" }).click();
    await expect(fonts.getByRole("button", { name: "Bungee" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: /Undo/ })).toBeEnabled();
  });

  test("Arabic pages preload the bold Arabic heading font, English pages don't", async ({ page }) => {
    const preload = 'link[rel="preload"][as="font"][href="/fonts/baloo-bhaijaan-2-arabic-700-normal.woff2"]';
    await page.goto("/ar");
    await expect(page.locator(preload)).toHaveCount(1);
    await page.goto("/en");
    await expect(page.locator(preload)).toHaveCount(0);
  });
});

test.describe("privacy policy and terms", () => {
  test("are linked from the footer and shown as drafts until approved", async ({ page, request }) => {
    await page.goto("/en");
    await page.getByRole("contentinfo").getByRole("link", { name: "Privacy policy" }).click();
    await expect(page).toHaveURL(/\/en\/privacy$/);
    await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
    await expect(page.getByRole("note")).toContainText("Draft");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

    await page.goto("/ar/terms");
    await expect(page.getByRole("heading", { level: 1, name: "شروط البيع" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: /^١\. / })).toBeVisible();

    // Drafts stay out of the sitemap.
    expect(await (await request.get("/sitemap.xml")).text()).not.toContain("/privacy");
  });
});

test("the Home banner says its line once in each language and opens the Studio on Cartoon my photo", async ({ page }) => {
  await page.goto("/ar");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("خليه يلبسشخصيته");
  await expect(page.getByRole("img", { name: /مازن/ })).toBeVisible();
  await page.goto("/en");
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toHaveText("Let them wearwho they are");
  await page.getByRole("link", { name: "Upload their photo now" }).click();
  await expect(page).toHaveURL(/\/en\/studio\?tab=cartoon$/);
  await expect(page.getByRole("tab", { name: "Cartoon my photo" })).toHaveAttribute("aria-selected", "true");
});
