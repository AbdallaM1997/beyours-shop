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
  await expect(page.getByRole("link", { name: /Cart · 2/ })).toBeVisible();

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
  await expect(page.getByRole("link", { name: /Cart · 0/ })).toBeVisible();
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
