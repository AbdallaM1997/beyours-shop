import { expect, test } from "@playwright/test";

test("adds a tee to the cart, changes the quantity and removes it", async ({ page }) => {
  await page.goto("/en/product/thunder-kid-tee");
  const add = page.getByRole("button", { name: "Choose a size" });
  await expect(add).toBeDisabled();

  await page.getByRole("button", { name: "Blue" }).click();
  await page.getByRole("button", { name: "6–7 yrs" }).click();
  await page.getByRole("button", { name: "Increase quantity" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByRole("status")).toContainText("Added to cart");
  await expect(page.getByRole("link", { name: "Cart 2", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "View cart" }).click();
  await expect(page).toHaveURL(/\/en\/cart$/);
  await expect(page.getByRole("heading", { level: 1, name: "Your cart" })).toBeVisible();
  await expect(page.getByText("Size: 6–7 yrs · Colour: Blue")).toBeVisible();
  const subtotal = page.locator("aside");
  await expect(subtotal).toContainText("900");

  await page.getByRole("button", { name: "Increase quantity" }).click();
  await expect(subtotal).toContainText("1,350");

  // The cart lives in the browser, so it survives a reload.
  await page.reload();
  await expect(subtotal).toContainText("1,350");

  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Your cart is empty.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Cart 0", exact: true })).toBeVisible();
});

test("checkout asks for the missing details without placing an order", async ({ page }) => {
  await page.goto("/en/product/big-mouth-tee");
  await page.getByRole("button", { name: "8–9 yrs" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByRole("status")).toBeVisible();

  await page.goto("/en/checkout");
  await expect(page.getByRole("heading", { level: 1, name: "Checkout" })).toBeVisible();
  await expect(page.getByLabel("Full name")).toBeVisible();
  await expect(page.getByLabel("Mobile number")).toBeVisible();
  await expect(page.getByRole("main").getByText("Cash on delivery")).toBeVisible();

  await expect(page.getByRole("main").getByRole("link", { name: "terms of sale" })).toHaveAttribute("href", "/en/terms");
  await expect(page.getByRole("main").getByRole("link", { name: "privacy policy" })).toHaveAttribute("href", "/en/privacy");
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Some details need a fix");
  await expect(page.getByLabel("Full name")).toHaveAttribute("aria-invalid", "true");
  await expect(page).toHaveURL(/\/en\/checkout$/);
});

test("the Arabic cart shows Arabic sizes and prices", async ({ page }) => {
  await page.goto("/ar/product/peace-out-tee");
  await expect(page.getByRole("button", { name: "اختار المقاس" })).toBeDisabled();
  await page.getByRole("button", { name: /^٤–٥/ }).click();
  await page.getByRole("button", { name: "أضف للسلة" }).click();
  await page.goto("/ar/cart");
  await expect(page.getByRole("heading", { level: 1, name: "سلتك" })).toBeVisible();
  await expect(page.locator("aside")).toContainText("٤٢٠");
});

test("an empty checkout sends people back to the shop", async ({ page }) => {
  await page.goto("/en/checkout");
  await expect(page.getByText("Your cart is empty.")).toBeVisible();
  await page.getByRole("link", { name: "Shop the drop" }).click();
  await expect(page).toHaveURL(/\/en\/shop$/);
});

test("the product page follows Figma frame 02", async ({ page }) => {
  await page.goto("/en/product/thunder-kid-tee");
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs.getByRole("link", { name: "Boys" })).toHaveAttribute("href", "/en/shop?c=boys");
  await expect(crumbs.getByText("Thunder Kid Tee")).toHaveAttribute("aria-current", "page");

  // The button shows the total for the chosen quantity.
  await page.getByRole("button", { name: "4–5 yrs" }).click();
  await expect(page.getByRole("button", { name: "4–5 yrs" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Increase quantity" }).click();
  await expect(page.getByRole("button", { name: /^Add to cart — EGP\s?900$/ })).toBeVisible();

  await expect(page.getByRole("link", { name: /Customize this tee/ })).toHaveAttribute("href", "/en/studio");
  await expect(page.getByRole("link", { name: /Returns within 14 days/ })).toHaveAttribute("href", "/en/shipping");
  await expect(page.getByRole("link", { name: /Open Design Studio/ })).toHaveAttribute("href", "/en/studio");

  // Unisex tees point back to the whole shop.
  await page.goto("/ar/product/big-mouth-tee");
  await expect(page.getByRole("navigation", { name: "مسار الصفحة" }).getByRole("link", { name: "المتجر" })).toHaveAttribute("href", "/ar/shop");
});

test("an order with a custom design can't be paid on delivery", async ({ page }) => {
  await page.goto("/en/cart");
  await page.evaluate(() => {
    const id = "11111111-1111-4111-8111-111111111111";
    const line = { variantId: id, slug: "custom-tee", name: { en: "Custom tee", ar: "تيشيرت بتصميمك" }, size: "6-7", color: "white", unitPrice: 40000, customPrint: 14900, qty: 1, maxQty: 5, designId: id };
    localStorage.setItem("beyours-cart-v1", JSON.stringify([line]));
  });
  await page.reload();
  await expect(page.locator("aside")).toContainText("paid online");

  // The tests run without Paymob, so there is no way to pay for it.
  await page.goto("/en/checkout");
  await expect(page.getByRole("main").getByText("online payment isn’t working")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.locator("aside").getByRole("button")).toBeDisabled();
});
