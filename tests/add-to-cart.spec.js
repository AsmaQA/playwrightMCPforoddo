const { test, expect } = require('@playwright/test');

test('Add backpack to cart and verify badge', async ({ page }) => {
  // Login
  await page.goto('/');
  await page.locator('#user-name').fill('standard_user');
  await page.locator('#password').fill('secret_sauce');
  await page.locator('#login-button').click();
  
  // Wait for inventory page to load
  await expect(page).toHaveURL(/inventory/);
  
  // Add backpack to cart
  const backpackAddBtn = page.locator('button[data-test="add-to-cart-sauce-labs-backpack"]');
  await expect(backpackAddBtn).toBeVisible();
  await backpackAddBtn.click();
  
  // Wait a moment for the cart to update
  await page.waitForTimeout(500);
  
  // Verify cart badge shows 1
  const cartBadge = page.locator('[data-test="shopping-cart-badge"]');
  await expect(cartBadge).toBeVisible();
  await expect(cartBadge).toHaveText('1');
});
