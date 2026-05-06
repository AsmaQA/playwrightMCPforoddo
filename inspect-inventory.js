const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  
  // Login
  await page.goto('https://www.saucedemo.com/');
  await page.locator('#user-name').fill('standard_user');
  await page.locator('#password').fill('secret_sauce');
  await page.locator('#login-button').click();
  
  // Wait for inventory to load
  await page.waitForURL('**/inventory.html');
  
  // Get HTML of the page
  const html = await page.content();
  
  // Extract just the first product item to see structure
  const startIdx = html.indexOf('class="inventory_item"');
  const endIdx = html.indexOf('class="inventory_item"', startIdx + 100) > 0 
    ? html.indexOf('class="inventory_item"', startIdx + 100)
    : html.length;
  
  console.log('=== First Product Item HTML ===');
  console.log(html.substring(startIdx, Math.min(startIdx + 1500, endIdx)));
  
  // Also look for cart badge
  const cartIdx = html.indexOf('[data-test="shopping-cart-badge"]');
  if (cartIdx > 0) {
    console.log('\n=== Cart Badge HTML ===');
    console.log(html.substring(cartIdx - 100, cartIdx + 150));
  }
  
  await browser.close();
})().catch(console.error);
