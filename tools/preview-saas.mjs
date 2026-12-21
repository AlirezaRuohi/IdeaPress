// Render the SaaS pages from a local Miniflare runtime and save screenshots for review.
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { readFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const base = 'https://ideapress.example';
const adminPath = '/manage-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const adminPassword = 'test-administrator-password-dedicated';
const ownerPassword = 'test-owner-passphrase-longer';
const bundle = await build({ entryPoints: ['cloudflare/saas-worker.js'], bundle: true, keepNames: true, format: 'esm',
  platform: 'browser', external: ['node:*', 'cloudflare:workers'], loader: { '.sql': 'text' }, write: false });
const runtime = new Miniflare({
  modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-07-01',
  compatibilityFlags: ['nodejs_compat'], d1Databases: { ACCOUNTS: 'ideapress-preview' },
  durableObjects: { WORKSPACES: { className: 'IdeaPressWorkspace', useSQLite: true } },
  bindings: { PUBLIC_URL: base, SAAS_ADMIN_PASSWORD: adminPassword, SAAS_ADMIN_PATH: adminPath, ENCRYPTION_KEY: 'a'.repeat(64) },
  serviceBindings: { ASSETS: async request => {
    const path = new URL(request.url).pathname;
    const assetPath = path === '/' ? '/index.html' : path;
    const ext = assetPath.split('.').at(-1);
    const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', woff2: 'font/woff2' };
    if (!Object.hasOwn(types, ext)) return new Response('Not found', { status: 404 });
    try { return new Response(readFileSync('public' + assetPath), { headers: { 'content-type': types[ext] } }); }
    catch { return new Response('Not found', { status: 404 }); }
  } }
});
const db = await runtime.getD1Database('ACCOUNTS');
const migration = readFileSync('cloudflare/saas-migrations/0001_accounts.sql', 'utf8');
await db.batch(migration.split(';').map(sql => sql.trim()).filter(Boolean).map(sql => db.prepare(sql)));
const call = (path, init) => runtime.dispatchFetch(base + path, { ...init, redirect: 'manual' });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
await context.route(base + '/**', async route => {
  const request = route.request();
  const response = await runtime.dispatchFetch(request.url(), {
    method: request.method(), headers: await request.allHeaders(), body: request.postDataBuffer(), redirect: 'manual'
  });
  await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
});
mkdirSync('dist/screens', { recursive: true });
const page = await context.newPage();
const shot = async name => page.screenshot({ path: `dist/screens/${name}.png`, fullPage: true });

await page.goto(base);
await page.waitForSelector('#owner-auth');
await shot('01-signup-light');
await page.locator('[data-theme-toggle]').click();
await shot('02-signup-dark');
await page.locator('[data-theme-toggle]').click();

await page.getByLabel('نام', { exact: true }).fill('نمونه کاربر');
await page.getByLabel('ایمیل', { exact: true }).fill('preview@example.com');
await page.getByLabel('رمز عبور', { exact: true }).fill(ownerPassword);
await page.getByRole('button', { name: 'ساخت حساب' }).click();
await page.getByRole('heading', { name: 'حساب کاربری' }).waitFor();
await page.getByLabel('نام دامنه', { exact: true }).fill('preview.example.com');
await page.getByRole('button', { name: 'درخواست بررسی' }).click();
await page.getByText('preview.example.com', { exact: true }).waitFor();
await shot('03-account-pending');

await page.goto(base + adminPath);
await page.getByLabel('رمز مدیریت', { exact: true }).fill(adminPassword);
await page.getByRole('button', { name: 'ورود', exact: true }).click();
await page.locator('#pending-domains tr').first().waitFor();
await shot('04-admin-review');
await page.locator('#pending-domains tr button', { hasText: 'تأیید' }).first().click();
await page.locator('#confirm-dialog').waitFor();
await shot('04b-confirm-dialog');
await page.locator('#confirm-dialog button[type=submit]').click();
await page.waitForTimeout(1500);
await page.locator('#admin-users tbody tr').first().locator('button').click();
await page.getByRole('dialog').waitFor();
await shot('05-admin-profile');
await page.locator('#close-profile').click();
await page.goto(base + '/account');
await page.getByRole('heading', { name: 'حساب کاربری' }).waitFor();
await shot('06-account-approved');
await page.setViewportSize({ width: 390, height: 844 });
await shot('07-account-mobile');
await page.goto(base + adminPath);
await page.locator('#admin-stats').waitFor();
await shot('08-admin-mobile');
await page.locator('[data-language-picker]').evaluate(select => { select.value = 'en'; select.dispatchEvent(new Event('change', { bubbles: true })); });
await page.waitForFunction(() => document.documentElement.dir === 'ltr');
await page.setViewportSize({ width: 1440, height: 960 });
await shot('09-admin-en-ltr');
await browser.close();
await runtime.dispose();
console.log('screens written to dist/screens');
