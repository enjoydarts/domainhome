import { expect, test } from '@playwright/test';

test('login or setup is the unauthenticated entry', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBeLessThan(500);
  await expect(page).toHaveURL(/\/(setup|login|app)/);
});
