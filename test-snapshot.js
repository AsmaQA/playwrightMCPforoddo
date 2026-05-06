const { chromium } = require('playwright');

(async () => {
  let browser = null;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();

    const url = 'https://www.saucedemo.com/';
    await page.goto(url, { waitUntil: 'domcontentloaded' });

    const html = await page.content();
    const png = await page.screenshot({ fullPage: true });

    console.log('HTML length:', html.length);
    console.log('Screenshot size:', png.length);
    console.log('Success!');

    await browser.close();
  } catch (error) {
    console.error('Error:', error.message);
    console.error('Stack:', error.stack);
    if (browser) await browser.close();
  }
})();
