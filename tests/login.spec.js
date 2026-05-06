const { test, expect } = require('@playwright/test');

test('Swag Labs - login (generated locators)', async ({ page }) => {
  await page.goto('/');

  // Auto-generated locators (verified in HTML)
  const username = page.getByRole('textbox', { name: 'Username' });
  const password = page.getByRole('textbox', { name: 'Password' });
  const loginBtn = page.getByRole('button', { name: 'Login' });

  await username.fill('standard_user');
  await password.fill('secret_sauce');
  await loginBtn.click();

  await expect(page).toHaveURL(/inventory/);
  await expect(page.locator('.title')).toHaveText('Products');
});
