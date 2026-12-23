import assert from 'node:assert/strict';

// The signup screen's step list is the product's own description of the order of
// things: an account and a workspace come first, a WordPress domain only decides
// which hostname may be connected later on.
const expectedSteps = [
  'ایجاد حساب و ورود به فضای کاری',
  'ثبت دامنهٔ وردپرس',
  'تأیید دامنه برای اتصال',
  'اتصال وردپرس',
  'اتصال ChatGPT'
];

export async function checkBrowser(runtime, origin, adminPassword, ownerPassword, adminPath, openDb) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const workspaceTrace = [];
  const page = await context.newPage();
  const errors = [];
  const pathOf = value => new URL(value).pathname;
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
    page.on('pageerror', failure => errors.push(failure.message));
    page.on('dialog', dialog => dialog.accept());

    const fillSignup = async (name, email) => {
      await page.getByLabel('نام', { exact: true }).fill(name);
      await page.getByLabel('ایمیل', { exact: true }).fill(email);
      await page.getByLabel('رمز عبور', { exact: true }).fill(ownerPassword);
      await page.getByRole('button', { name: 'ساخت حساب' }).click();
    };
    const fillSignin = async email => {
      await page.locator('#show-login').waitFor({ state: 'visible' });
      await page.locator('#show-login').click();
      await page.getByLabel('ایمیل', { exact: true }).fill(email);
      await page.getByLabel('رمز عبور', { exact: true }).fill(ownerPassword);
      await page.locator('#auth-submit').click();
    };
    const accountHeading = page.getByRole('heading', { name: 'حساب کاربری' });
    const waitForAccount = async () => {
      await page.waitForFunction(() => location.pathname === '/account');
      await page.waitForFunction(() => document.querySelector('#account-email')?.textContent);
      await accountHeading.waitFor();
    };
    const signOut = async () => {
      await page.getByRole('button', { name: 'خروج', exact: true }).click();
      await page.waitForFunction(() => location.pathname === '/signin');
      await page.getByRole('heading', { name: 'ورود به حساب' }).waitFor();
    };

    // 1. A plain sign-up: account, session and the account page.
    await page.goto(origin);
    assert.deepEqual((await page.locator('.saas-steps li span').allInnerTexts()).map(text => text.trim()), expectedSteps,
      'The sign-up screen states the real order of the steps');
    await fillSignup('کاربر مرورگر', 'browser@example.com');
    await waitForAccount();
    assert.equal(pathOf(page.url()), '/account', 'A sign-up lands on /account');
    await page.getByText('browser@example.com', { exact: true }).waitFor();
    assert(await page.locator('#workspace-access-note').isVisible(), 'The account page explains the workspace state');
    await page.getByText('هنوز دامنه‌ای ثبت نکرده‌ای. می‌توانی وارد فضای کاری شوی و دامنهٔ وردپرس را همان‌جا ثبت کنی.', { exact: true }).waitFor();
    const freshCookies = await context.cookies(origin);
    assert(freshCookies.some(item => item.name === 'ideapress_account' && item.value), 'The sign-up creates a live session');
    const meAfterSignup = await runtime.dispatchFetch(origin + '/account/me', {
      headers: { cookie: freshCookies.map(item => item.name + '=' + item.value).join('; ') }
    });
    assert.equal((await meAfterSignup.json()).user.email, 'browser@example.com', 'The new session is recognised without signing in again');

    // 2. The account page is reachable straight after sign-up and the workspace opens
    // without any domain approval.
    const workspaceButton = page.getByRole('button', { name: 'ورود به فضای کاری' });
    assert(!await workspaceButton.isDisabled(), 'A fresh owner can open the workspace before registering any domain');
    await page.getByLabel('نام دامنه', { exact: true }).fill('browser.example.com');
    await page.getByRole('button', { name: 'درخواست بررسی' }).click();
    await page.getByText('browser.example.com', { exact: true }).waitFor();
    assert(!await workspaceButton.isDisabled(), 'The owner can open their workspace while a domain is awaiting review');
    await page.getByText('درخواست بررسی دامنه در انتظار مدیر است. می‌توانی همین حالا وارد فضای کاری شوی و پس از تأیید دامنه، وردپرس را متصل کنی.', { exact: true }).waitFor();
    assert(await page.getByRole('button', { name: 'خروج از همهٔ دستگاه‌ها' }).isVisible(), 'Account security actions are visible');
    await page.getByRole('button', { name: 'حذف حساب' }).click();
    const deleteDialog = page.locator('#delete-dialog');
    await deleteDialog.getByLabel('رمز فعلی', { exact: true }).fill(ownerPassword);
    await deleteDialog.getByRole('button', { name: 'بستن' }).click();
    await deleteDialog.waitFor({ state: 'hidden' });
    const blockedEntry = await runtime.dispatchFetch(origin + '/workspace', {
      headers: { cookie: (await context.cookies(origin)).map(item => item.name + '=' + item.value).join('; ') },
      redirect: 'manual'
    });
    assert.equal(blockedEntry.status, 303, 'Direct workspace entry redirects the signed-in owner');
    assert.match(new URL(blockedEntry.headers.get('location')).pathname, /^\/w\/[0-9a-f-]{36}\/$/,
      'Direct workspace entry lands in the owner workspace before domain approval');

    // 3. Signing up with ?next in the URL still lands on /account. The sign-up
    // screen allows five registrations per hour, so the extra cases clear it.
    // The browser-only run has no database handle; the runtime run clears the bucket.
    const clearRate = async () => { if (openDb) await openDb(); };
    await signOut();
    await clearRate();
    await page.goto(origin + '/?next=%2Fw%2F00000000-0000-0000-0000-000000000000%2F');
    await fillSignup('کاربر بعدی', 'next@example.com');
    await waitForAccount();
    assert.equal(pathOf(page.url()), '/account', 'A sign-up with ?next still lands on /account');
    await page.getByText('next@example.com', { exact: true }).waitFor();
    await signOut();

    // 4. Signing up with ?connect_site in the URL still lands on /account.
    await clearRate();
    await page.goto(origin + '/?connect_site=' + encodeURIComponent('https://connect.example.com/'));
    await fillSignup('کاربر سوم', 'connect@example.com');
    await waitForAccount();
    assert.equal(pathOf(page.url()), '/account', 'A sign-up with ?connect_site still lands on /account');
    await page.getByText('connect@example.com', { exact: true }).waitFor();
    await signOut();

    // 5. A plain sign-in lands on /account as well.
    await page.goto(origin + '/signin');
    await fillSignin('browser@example.com');
    await waitForAccount();
    assert.equal(pathOf(page.url()), '/account', 'A plain sign-in lands on /account');
    await signOut();

    // 6. A valid ?next to the signed-in owner's own workspace is still honoured.
    await page.goto(origin + '/signin');
    await fillSignin('browser@example.com');
    await waitForAccount();
    const me = await (await runtime.dispatchFetch(origin + '/account/me', {
      headers: { cookie: (await context.cookies(origin)).map(item => item.name + '=' + item.value).join('; ') }
    })).json();
    const ownWorkspace = me.workspace;
    assert.match(ownWorkspace, /^\/w\/[0-9a-f-]{36}\/$/, 'The account reports its own workspace');
    await signOut();
    await page.goto(origin + '/signin?next=' + encodeURIComponent(ownWorkspace));
    await fillSignin('browser@example.com');
    await page.waitForFunction(path => location.pathname === path, ownWorkspace);
    assert.equal(pathOf(page.url()), ownWorkspace, 'A valid ?next to the own workspace is honoured on sign-in');
    await page.goto(origin + '/account');
    await waitForAccount();
    await signOut();

    // 7. Invalid ?next values never leave /account.
    for (const invalid of ['https://evil.example/account', '//evil.example/w/x/', '/w/' + 'f'.repeat(8) + '-0000-0000-0000-' + '0'.repeat(12) + '/', '/account?next=/w/x/', '/../w/x/']) {
      await page.goto(origin + '/signin?next=' + encodeURIComponent(invalid));
      await fillSignin('browser@example.com');
      await waitForAccount();
      assert.equal(new URL(page.url()).origin, origin, 'An invalid ?next cannot leave the origin: ' + invalid);
      assert.equal(pathOf(page.url()), '/account', 'An invalid ?next falls back to /account: ' + invalid);
      await signOut();
    }

    // 8. A valid ?connect_site carried across sign-in prefills the account page: the
    // hostname of an unapproved site lands in the domain request form.
    await page.goto(origin + '/signin?connect_site=' + encodeURIComponent('https://connect.example.com/'));
    await fillSignin('browser@example.com');
    await waitForAccount();
    assert.equal(new URL(page.url()).pathname, '/account', 'A valid ?connect_site lands on the account page');
    assert.equal(new URL(page.url()).searchParams.get('connect_site'), 'https://connect.example.com/', 'The connect_site value is carried to the account page');
    await page.waitForFunction(() => document.querySelector('#request-domain [name=host]').value === 'connect.example.com');
    await signOut();

    // 9. An invalid ?next with a valid ?connect_site never leaves the origin and keeps the site.
    await page.goto(origin + '/signin?next=' + encodeURIComponent('https://evil.example/account') + '&connect_site=' + encodeURIComponent('https://connect.example.com/'));
    await fillSignin('browser@example.com');
    await waitForAccount();
    assert.equal(new URL(page.url()).origin, origin, 'An invalid ?next cannot leave the origin');
    assert.equal(new URL(page.url()).pathname, '/account', 'An invalid ?next still lands on the account page');
    assert.equal(new URL(page.url()).searchParams.get('connect_site'), 'https://connect.example.com/', 'A valid connect_site survives an invalid next');
    await signOut();

    // 10. Unsafe connect_site values are dropped and the sign-in lands on plain /account.
    for (const unsafe of ['http://connect.example.com/', 'https://user:pass@connect.example.com/', 'https://localhost/', 'https://not a host/', 'javascript:alert(1)', 'https://-bad-.example/', 'https://example/']) {
      await clearRate();
      await page.goto(origin + '/signin?connect_site=' + encodeURIComponent(unsafe));
      await fillSignin('browser@example.com');
      await waitForAccount();
      assert.equal(new URL(page.url()).origin, origin, 'An unsafe connect_site cannot leave the origin: ' + unsafe);
      assert.equal(page.url(), origin + '/account', 'An unsafe connect_site is dropped: ' + unsafe);
      await signOut();
    }

    await page.goto(origin + adminPath);
    await page.getByLabel('رمز مدیریت', { exact: true }).fill(adminPassword);
    await page.getByRole('button', { name: 'ورود', exact: true }).click();
    const pending = page.locator('#pending-domains tr').filter({ hasText: 'browser.example.com' });
    await pending.getByRole('button', { name: 'تأیید', exact: true }).click();
    const confirm = page.locator('#confirm-dialog');
    await confirm.waitFor({ state: 'visible' });
    await confirm.getByRole('button', { name: 'تأیید', exact: true }).click();
    await page.getByText('درخواستی در صف نیست.').waitFor();

    await page.goto(origin + '/signin');
    await fillSignin('browser@example.com');
    await waitForAccount();
    await page.getByText('دامنهٔ browser.example.com تأیید شده است؛ از داخل فضای کاری می‌توانی وردپرس را به آن متصل کنی.', { exact: true }).waitFor();
    const approvedWorkspaceButton = page.getByRole('button', { name: 'ورود به فضای کاری' });
    assert.equal(await approvedWorkspaceButton.isDisabled(), false, 'Workspace entry becomes enabled after domain approval');
    const entryResponsePromise = page.waitForResponse(response => {
      const pathname = new URL(response.url()).pathname;
      const parts = pathname.split('/').filter(Boolean);
      return parts.length === 2 && parts[0] === 'w' && /^[0-9a-f-]{36}$/.test(parts[1]) && pathname.endsWith('/');
    });
    await approvedWorkspaceButton.click({ noWaitAfter: true });
    const entryResponse = await entryResponsePromise;
    assert.equal(entryResponse.status(), 200, JSON.stringify(workspaceTrace));
    const workspaceUrl = new URL(entryResponse.url());
    assert.equal(workspaceUrl.origin, origin);
    const destinationParts = workspaceUrl.pathname.split('/').filter(Boolean);
    assert.equal(destinationParts[0], 'w');
    assert.match(destinationParts[1] || '', /^[0-9a-f-]{36}$/);
    assert.equal(workspaceUrl.pathname, `/w/${destinationParts[1]}/`);
    await page.locator('#workspace').waitFor({ state: 'visible' });
    await page.getByRole('heading', { name: 'نشانی اتصال مشترک' }).waitFor();
    const workspace = new URL(page.url()).pathname;
    const workspaceId = workspace.split('/')[2];
    assert.match(workspaceId, /^[0-9a-f-]{36}$/);
    assert.equal(workspace, `/w/${workspaceId}/`);
    assert.equal(new URL(await page.locator('#mcp-endpoint').innerText()).pathname, workspace + 'mcp');

    await page.goto(origin + adminPath);
    await page.getByLabel('جست‌وجوی نام یا ایمیل').fill('browser');
    await page.getByRole('button', { name: 'اعمال فیلتر' }).click();
    const account = page.locator('#admin-users tr').filter({ hasText: 'browser@example.com' });
    await account.getByRole('button', { name: 'جزئیات' }).click();
    const profile = page.getByRole('dialog');
    await profile.getByRole('button', { name: 'تعلیق حساب', exact: true }).click();
    await page.locator('#confirm-dialog').getByRole('button', { name: 'تعلیق حساب', exact: true }).click();
    await profile.getByRole('button', { name: 'فعال‌سازی حساب', exact: true }).waitFor();
    await profile.getByRole('button', { name: 'بستن' }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    console.log("ADMIN-OVERFLOW", JSON.stringify(await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, bsw: document.body.scrollWidth, wide: [...document.querySelectorAll("*")].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }).slice(0, 25).map(e => ({ tag: e.tagName, cls: String(e.className || "").slice(0, 50), id: e.id, right: Math.round(e.getBoundingClientRect().right), left: Math.round(e.getBoundingClientRect().left), w: Math.round(e.getBoundingClientRect().width) })) }))));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Admin layout fits the mobile viewport');
    // Theme toggle persists across reloads; the language picker switches direction for RTL/LTR locales.
    const themeButton = page.locator('[data-theme-toggle]');
    const beforeTheme = await page.evaluate(() => document.documentElement.dataset.theme || 'system');
    await themeButton.click();
    const afterTheme = await page.evaluate(() => document.documentElement.dataset.theme || 'system');
    assert.notEqual(afterTheme, beforeTheme, 'The theme toggle changes the active theme');
    await page.reload();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme || 'system'), afterTheme,
      'The chosen theme survives a reload');
    const picker = page.locator('[data-language-picker]');
    assert.equal(await picker.locator('option').count(), 21, 'The language list keeps every supported language');
    await picker.evaluate(select => { select.value = 'en'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction(() => document.documentElement.dir === 'ltr' && document.documentElement.lang === 'en');
    await page.getByRole('heading', { name: 'IdeaPress users' }).waitFor();
    await page.locator('[data-language-picker]').evaluate(select => { select.value = 'fa'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction(() => document.documentElement.dir === 'rtl' && document.documentElement.lang === 'fa');
    await page.getByRole('heading', { name: 'کاربران IdeaPress' }).waitFor();
    await page.goto(origin + '/account');
    await page.getByRole('heading', { name: 'ساخت حساب' }).waitFor();
    assert.deepEqual(errors, []);
    console.log('SAAS_BROWSER_PASSED: registration, workspace, domain review, search, suspension and mobile dashboard');
  } finally {
    await context.close();
    await browser.close();
  }
}
