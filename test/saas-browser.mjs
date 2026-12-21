import assert from 'node:assert/strict';

export async function checkBrowser(runtime, origin, adminPassword, ownerPassword) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const workspaceTrace = [];
  try {
    await context.route(origin + '/**', async route => {
      const request = route.request();
      const headers = await request.allHeaders();
      const response = await runtime.dispatchFetch(request.url(), {
        method: request.method(), headers, body: request.postDataBuffer(), redirect: 'manual'
      });
      const pathname = new URL(request.url()).pathname;
      if (pathname === '/workspace' || pathname.startsWith('/w/')) {
        workspaceTrace.push({ pathname, status: response.status, location: response.headers.get('location'), hasAccountCookie: Boolean(headers.cookie?.includes('ideapress_account=')) });
      }
      await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers),
        body: Buffer.from(await response.arrayBuffer()) });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', failure => errors.push(failure.message));
    page.on('dialog', dialog => dialog.accept());
    await page.goto(origin);
    await page.getByLabel('نام', { exact: true }).fill('کاربر مرورگر');
    await page.getByLabel('ایمیل', { exact: true }).fill('browser@example.com');
    await page.getByLabel('رمز عبور', { exact: true }).fill(ownerPassword);
    await page.getByRole('button', { name: 'ساخت حساب' }).click();
    await page.getByRole('heading', { name: 'حساب کاربری' }).waitFor();
    await page.getByLabel('نام دامنه', { exact: true }).fill('browser.example.com');
    await page.getByRole('button', { name: 'درخواست بررسی' }).click();
    await page.getByText('browser.example.com', { exact: true }).waitFor();
    const workspaceButton = page.getByRole('button', { name: 'ورود به فضای کاری' });
    assert(await workspaceButton.isDisabled(), 'Workspace entry stays disabled while the domain is awaiting review');
    await page.getByText('درخواست دامنه در انتظار بررسی مدیر است. پس از تأیید، دکمهٔ ورود فعال می‌شود.', { exact: true }).waitFor();
    const blockedEntry = await runtime.dispatchFetch(origin + '/workspace', {
      headers: { cookie: (await context.cookies(origin)).map(item => item.name + '=' + item.value).join('; ') },
      redirect: 'manual'
    });
    assert.equal(blockedEntry.status, 303, 'Direct workspace entry is blocked before domain approval');
    assert.equal(new URL(blockedEntry.headers.get('location')).pathname, '/account');

    await page.goto(origin + '/admin');
    await page.getByLabel('رمز مدیریت', { exact: true }).fill(adminPassword);
    await page.getByRole('button', { name: 'ورود', exact: true }).click();
    const pending = page.locator('#pending-domains tr').filter({ hasText: 'browser.example.com' });
    await pending.getByRole('button', { name: 'تأیید', exact: true }).click();
    await page.getByText('درخواستی در صف نیست.').waitFor();

    await page.goto(origin + '/account');
    const approvedWorkspaceButton = page.getByRole('button', { name: 'ورود به فضای کاری' });
    assert.equal(await approvedWorkspaceButton.isDisabled(), false, 'Workspace entry becomes enabled after domain approval');
    const entryResponsePromise = page.waitForResponse(response => new URL(response.url()).pathname === '/workspace');
    await approvedWorkspaceButton.click({ noWaitAfter: true });
    const entryResponse = await entryResponsePromise;
    assert.equal(entryResponse.status(), 303, JSON.stringify(workspaceTrace));
    const destination = entryResponse.headers()['location'];
    const workspaceUrl = new URL(destination);
    assert.equal(workspaceUrl.origin, origin);
    const destinationParts = workspaceUrl.pathname.split('/').filter(Boolean);
    assert.equal(destinationParts[0], 'w');
    assert.match(destinationParts[1] || '', /^[0-9a-f-]{36}$/);
    assert.equal(workspaceUrl.pathname, `/w/${destinationParts[1]}/`);
    // Miniflare's browser route fulfiller does not follow a fulfilled 303 navigation
    // reliably; validate the server redirect above, then load its exact destination.
    await page.goto(destination);
    await page.locator('#workspace').waitFor({ state: 'visible' });
    await page.getByRole('heading', { name: 'نشانی اتصال مشترک' }).waitFor();
    const workspace = new URL(page.url()).pathname;
    const workspaceId = workspace.split('/')[2];
    assert.match(workspaceId, /^[0-9a-f-]{36}$/);
    assert.equal(workspace, `/w/${workspaceId}/`);
    assert.equal(new URL(await page.locator('#mcp-endpoint').innerText()).pathname, workspace + 'mcp');

    await page.goto(origin + '/admin');
    await page.getByLabel('جست‌وجوی نام یا ایمیل').fill('browser');
    await page.getByRole('button', { name: 'اعمال فیلتر' }).click();
    const account = page.locator('#admin-users tr').filter({ hasText: 'browser@example.com' });
    await account.getByRole('button', { name: 'جزئیات' }).click();
    const profile = page.getByRole('dialog');
    await profile.getByRole('button', { name: 'تعلیق حساب', exact: true }).click();
    await profile.getByRole('button', { name: 'فعال‌سازی حساب', exact: true }).waitFor();
    await profile.getByRole('button', { name: 'بستن' }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Admin layout fits the mobile viewport');
    await page.goto(origin + '/account');
    await page.getByRole('heading', { name: 'ساخت حساب' }).waitFor();
    assert.deepEqual(errors, []);
    console.log('SAAS_BROWSER_PASSED: registration, workspace, domain review, search, suspension and mobile dashboard');
  } finally {
    await context.close();
    await browser.close();
  }
}
