import { chromium } from 'playwright-core';

const URL = 'https://felixp04-creator.github.io/arbeitszeit/';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--no-proxy-server', '--disable-gpu'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  locale: 'de-DE',
  timezoneId: 'Europe/Berlin',
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(`PAGEERROR ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`CONSOLE ${message.text()}`);
});

const response = await page.goto(URL, { waitUntil: 'load', timeout: 45000 });
await page.waitForTimeout(3000);
console.log('HTTP', response?.status());
console.log('TITLE', await page.title());
console.log('TEXT', (await page.locator('body').innerText()).replace(/[\u00a0\u202f]/g, ' ').slice(0, 400));
console.log(
  'MANIFEST',
  await page.getAttribute('link[rel="manifest"]', 'href'),
);
console.log('ICON', await page.getAttribute('link[rel="apple-touch-icon"]', 'href'));
console.log(
  'SW',
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'unsupported';
    const regs = await navigator.serviceWorker.getRegistrations();
    return regs.map((r) => `${r.scope} active=${Boolean(r.active)}`).join(', ') || 'none';
  }),
);
await page.getByRole('tab', { name: 'Setup' }).click();
await page.waitForTimeout(600);
console.log('SETUP OK', (await page.locator('body').innerText()).includes('OAuth-Client-ID'));
await page.screenshot({ path: 'shots/13-live-setup.png', fullPage: true });
await page.getByRole('tab', { name: 'Erfassen' }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: 'shots/14-live-dashboard.png', fullPage: true });
console.log('ERRORS', JSON.stringify(errors));
await browser.close();
