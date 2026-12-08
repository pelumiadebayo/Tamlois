import { expect, test } from "@playwright/test";

const invenieStorefrontUrl = "https://app.invenie.com/store/tamlois";

test.beforeEach(async ({ page }) => {
  await page.goto("/#/");
  await page.evaluate(() => {
    localStorage.removeItem("tamlois-featured-products-demo-v1");
    localStorage.removeItem("tamlois-product-settings-demo-v1");
  });
});

test("public shop renders the featured products and opens Invenie", async ({ page }) => {
  await page.goto("/#/shop");
  await expect(page.getByRole("heading", { name: "Care that continues at home" })).toBeVisible();
  await expect(page.getByText("Botanical scalp oil")).toBeVisible();
  await page.getByPlaceholder("Search products").fill("moisturising");
  await expect(page.getByText("Moisturising hair mist")).toBeVisible();
  await expect(page.getByText("Botanical scalp oil")).toHaveCount(0);
  const shopAll = page.getByRole("link", { name: /Shop all on Invenie.*new tab/i });
  await expect(shopAll).toHaveAttribute("href", invenieStorefrontUrl);
  const product = page.getByRole("link", { name: /Shop Moisturising hair mist on Invenie/i });
  await expect(product).toHaveAttribute("href", invenieStorefrontUrl);
});

test("owner adds the fourth homepage product and can hide all prices", async ({ page }) => {
  await page.goto("/#/admin/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Products" }).click();
  await page.getByRole("button", { name: "Add product" }).click();
  await page.getByLabel("Product name (required)").fill("E2E scalp treatment");
  await page.getByLabel("Price in naira (required)").fill("14500");
  await page.getByLabel("Image URL (required)").fill("/media/product-fallback.svg");
  await page.getByLabel("Invenie product URL (required)").fill(invenieStorefrontUrl);
  await page.getByRole("button", { name: "Add product" }).last().click();
  await expect(page.getByText("Featured product added.")).toBeVisible();
  await expect(page.getByText("E2E scalp treatment")).toBeVisible();
  await page.getByLabel("Show all product prices").uncheck();
  await expect(page.getByText("Product prices are now hidden.")).toBeVisible();
  await page.goto("/#/");
  await expect(page.getByText("E2E scalp treatment")).toBeVisible();
  await expect(page.getByText(/14,500/)).toHaveCount(0);
});

test("admin rejects non-Invenie product links and enforces four products", async ({ page }) => {
  await page.goto("/#/admin/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Products" }).click();
  await page.getByRole("button", { name: "Add product" }).click();
  await page.getByLabel("Product name (required)").fill("Fourth product");
  await page.getByLabel("Price in naira (required)").fill("15000");
  await page.getByLabel("Image URL (required)").fill("/media/product-fallback.svg");
  await page.getByLabel("Invenie product URL (required)").fill("https://example.com/product");
  await page.getByRole("button", { name: "Add product" }).last().click();
  await expect(page.getByRole("alert")).toContainText("app.invenie.com");
  await page.getByLabel("Invenie product URL (required)").fill(invenieStorefrontUrl);
  await page.getByRole("button", { name: "Add product" }).last().click();
  await expect(page.getByRole("button", { name: "Add product" }).first()).toBeDisabled();
});

test("product administration and public catalogue do not overflow on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/shop");
  await expect(page.getByRole("heading", { name: "Shop products" })).toBeVisible();
  let widths = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client + 1);
  await page.goto("/#/admin/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Open admin navigation" }).click();
  await page.getByRole("link", { name: "Products" }).click();
  await expect(page.getByRole("heading", { name: "Featured products" })).toBeVisible();
  widths = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client + 1);
});
