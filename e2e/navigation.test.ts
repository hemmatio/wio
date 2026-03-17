import { test, expect } from "@playwright/test";

test.describe("Navigation", () => {
  test("landing page loads and nav links work", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/wio/i);
    await expect(page.locator("nav")).toBeVisible();
    await expect(page.locator('nav a[href="/login"]')).toBeVisible();
    await expect(page.locator('nav a[href="/register"]')).toBeVisible();
    await page.click('nav a[href="/login"]');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator("body")).toContainText("Login");
  });
  test("404 page renders for unknown routes", async ({ page }) => {
    await page.goto("/this-does-not-exist");
    await expect(page.locator("body")).toContainText("Page Not Found");
    await expect(page.locator("body")).toContainText("404");
    await expect(page.locator('a[href="https://wio.onl"]')).toBeVisible();
  });
});
