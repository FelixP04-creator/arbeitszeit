import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ORIGIN = 'https://stundenklar.test';
const DIST = path.resolve('dist');
const OUT = 'shots';

fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--no-proxy-server', '--disable-gpu'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  locale: 'de-DE',
  timezoneId: 'Europe/Berlin',
  acceptDownloads: true,
  serviceWorkers: 'block',
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(`PAGEERROR ${error.message}`));
page.on('console', (message) => {
  if (message.type() !== 'error') return;
  const text = message.text();
  if (/ServiceWorker|sw\.js|Failed to register a ServiceWorker/.test(text)) return;
  errors.push(`CONSOLE ${text}`);
});

await page.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.origin !== ORIGIN) {
    await route.continue();
    return;
  }
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/arbeitszeit') pathname = '/arbeitszeit/';
  if (pathname.endsWith('/')) pathname += 'index.html';
  const relative = pathname.startsWith('/arbeitszeit/')
    ? pathname.slice('/arbeitszeit/'.length)
    : pathname.replace(/^\//, '');
  const file = path.join(DIST, relative);
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    await route.fulfill({ status: 404, body: `not found: ${relative}` });
    return;
  }
  const ext = path.extname(file).toLowerCase();
  await route.fulfill({
    status: 200,
    contentType: MIME[ext] ?? 'application/octet-stream',
    body: fs.readFileSync(file),
  });
});

function step(name) {
  console.log(`\n=== ${name}`);
}

async function bodyText() {
  const text = await page.locator('body').innerText();
  return text.replace(/[\u00a0\u202f]/g, ' ');
}

async function expectText(needle) {
  const text = await bodyText();
  const ok = text.includes(needle);
  console.log(`${ok ? 'OK  ' : 'FAIL'} "${needle}"`);
  if (!ok) throw new Error(`Text nicht gefunden: ${needle}\n\n${text.slice(0, 1500)}`);
}

await page.goto(`${ORIGIN}/arbeitszeit/`, { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(1200);

step('Leerer Zustand');
await expectText('Noch keine Einträge');
await page.screenshot({ path: `${OUT}/01-dashboard-empty.png`, fullPage: true });

step('Manueller Eintrag');
await page.getByRole('button', { name: 'Schicht manuell eintragen' }).click();
await page.waitForTimeout(300);
await page.fill('#entry-date', '2026-12-19');
await page.fill('#entry-start', '09:00');
await page.fill('#entry-end', '17:00');
await page.fill('#entry-pause', '30');
await page.fill('#entry-tips', '5,00');
await page.fill('#entry-note', 'Optimahl');
console.log('PREVIEW', (await page.locator('.calc-preview').innerText()).replace(/[\u00a0\u202f]/g, ' '));
await page.screenshot({ path: `${OUT}/02-entry-form.png`, fullPage: false });
await page.getByRole('button', { name: 'Eintrag speichern' }).click();
await page.waitForTimeout(800);
await expectText('110,00 €');
await expectText('7,50 Std.');
await expectText('1 Eintrag');
await page.screenshot({ path: `${OUT}/03-dashboard-filled.png`, fullPage: true });

step('Persistenz nach Reload');
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(1000);
await expectText('110,00 €');
await page.screenshot({ path: `${OUT}/04-dashboard-persisted.png`, fullPage: true });

step('Verlauf');
await page.getByRole('tab', { name: 'Verlauf' }).click();
await page.waitForTimeout(500);
await expectText('Verdienst pro Monat');
await expectText('Optimahl');
await expectText('1 Eintrag');
await page.screenshot({ path: `${OUT}/05-history.png`, fullPage: true });

step('CSV-Export');
const downloadPromise = page.waitForEvent('download');
await page.getByRole('button', { name: 'CSV-Export' }).click();
const download = await downloadPromise;
const csvPath = path.join(OUT, 'export.csv');
await download.saveAs(csvPath);
const csv = fs.readFileSync(csvPath, 'utf8');
console.log('CSV HEAD', JSON.stringify(csv.split('\r\n').slice(0, 3), null, 2));

step('Stundenzettel');
await page.getByRole('button', { name: 'Stundenzettel' }).click();
await page.waitForTimeout(400);
await expectText('Stundenzettel · Dezember 2026');
await page.screenshot({ path: `${OUT}/06-timesheet.png`, fullPage: false });
await page.getByRole('button', { name: 'Schließen' }).click();
await page.waitForTimeout(300);

step('Setup');
await page.getByRole('tab', { name: 'Setup' }).click();
await page.waitForTimeout(500);
await expectText('OAuth-Client-ID');
await expectText('603 € (2026)');
await page.screenshot({ path: `${OUT}/07-setup.png`, fullPage: true });

step('Dark Mode');
await page.getByRole('button', { name: 'Zum dunklen Modus' }).click();
await page.waitForTimeout(500);
console.log('THEME', await page.evaluate(() => document.documentElement.dataset.theme));
await page.screenshot({ path: `${OUT}/08-setup-dark.png`, fullPage: true });
await page.getByRole('tab', { name: 'Erfassen' }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/09-dashboard-dark.png`, fullPage: true });

step('Live-Timer');
await page.evaluate(() => {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  localStorage.setItem(
    'stundenklar.timer',
    JSON.stringify({
      startMs: Date.now() - 2 * 3600 * 1000,
      date,
      breakMin: 0,
      note: 'Kirmes',
      rateKind: 'special',
      rateCents: 1500,
      tipsCents: 0,
    }),
  );
});
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(1600);
await expectText('Aktiv');
console.log('TIMER', await page.locator('.timer-value').innerText());
console.log('TIMER NOTE', await page.inputValue('#timer-note'));
await page.screenshot({ path: `${OUT}/10-timer-running.png`, fullPage: true });
await page.getByRole('button', { name: 'Schicht beenden' }).click();
await page.waitForTimeout(900);
await expectText('Schicht gespeichert');
await expectText('140,00 €');
await expectText('9,50 Std.');
await page.screenshot({ path: `${OUT}/11-dashboard-after-timer.png`, fullPage: true });

step('Eintrag bearbeiten');
await page.getByRole('tab', { name: 'Verlauf' }).click();
await page.waitForTimeout(500);
await page.locator('.entry').first().click();
await page.waitForTimeout(400);
await page.fill('#entry-note', 'Kirmes Abbau');
await page.getByRole('button', { name: 'Eintrag speichern' }).click();
await page.waitForTimeout(800);
await expectText('Kirmes Abbau');
await expectText('140,00 €');
await page.screenshot({ path: `${OUT}/12-history-updated.png`, fullPage: true });

step('Aufräumen');
await page.getByRole('button', { name: 'Schließen' }).click().catch(() => {});
await page.getByRole('tab', { name: 'Setup' }).click();
await page.waitForTimeout(300);

console.log('\nERRORS', JSON.stringify(errors, null, 2));
await browser.close();
