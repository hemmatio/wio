import { test, expect } from '@playwright/test';

const API_URL = process.env.API_URL || "http://localhost:3001";

test('index page loads', async ({ page }) => {
    await page.goto(`${API_URL}/`);

    await expect(page.getByText(/Your agent is waiting/)).toBeVisible();
});