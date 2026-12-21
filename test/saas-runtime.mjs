import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { strFromU8, unzipSync } from 'fflate';
import { checkBrowser } from './saas-browser.mjs';

const base = 'https://ideapress.example';
const adminPath = '/manage-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const adminApi = path => adminPath + '/api' + path;
const adminPassword = 'test-administrator-password-dedicated';
const ownerPassword = 'test-owner-passphrase-longer';
const accountDir = mkdtempSync(join(tmpdir(), 'ideapress-saas-'));
const noAdminDir = mkdtempSync(join(tmpdir(), 'ideapress-saas-no-admin-'));
const connectionFixtures = new Map();
const bundle = await build({
  entryPoints: ['cloudflare/saas-worker.js'], bundle: true, keepNames: true, format: 'esm',
  platform: 'browser', external: ['node:*', 'cloudflare:workers'], loader: { '.sql': 'text' }, write: false
});
const options = {
  modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-07-01',
  compatibilityFlags: ['nodejs_compat'], d1Databases: { ACCOUNTS: 'ideapress-saas-test' }, d1Persist: accountDir,
  durableObjects: { WORKSPACES: { className: 'IdeaPressWorkspace', useSQLite: true } }, durableObjectsPersist: accountDir,
  bindings: { PUBLIC_URL: base, SAAS_ADMIN_PASSWORD: adminPassword, SAAS_ADMIN_PATH: adminPath, ENCRYPTION_KEY: 'a'.repeat(64) },
  serviceBindings: { ASSETS: async request => {
    const path = new URL(request.url).pathname;
    // Match Cloudflare Static Assets' canonical handling: /index.html redirects
    // to /, while / serves the root index document directly.
    if (path === '/index.html') return Response.redirect(base + '/', 307);
    const assetPath = path === '/' ? '/index.html' : path;
    const ext = assetPath.split('.').at(-1);
    const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', woff2: 'font/woff2' };
    if (assetPath === '/LICENSE') return new Response(readFileSync('public/LICENSE'));
    if (!/^\/(?:fonts\/)?[a-z0-9.-]+$/i.test(assetPath) || !Object.hasOwn(types, ext)) return new Response('Not found', { status: 404 });
    try { return new Response(readFileSync('public' + assetPath), { headers: { 'content-type': types[ext] } }); }
    catch { return new Response('Not found', { status: 404 }); }
  } },
  outboundService: async request => {
    const url = new URL(request.url);
    if (url.hostname === 'cloudflare-dns.com') return Response.json({ Status: 0, Answer: [{ type: 1, data: '93.184.216.34' }] });
    assert(['one.example.com','two.example.com'].includes(url.hostname), 'Only the approved fixture WordPress destinations are used');
    if (url.pathname === '/wp-json/ideapress/v1/connect/info') {
      assert(!request.headers.has('authorization'));
      return Response.json({ protocol: 1, site_url: url.origin, application_passwords_available: true });
    }
    const fixture = connectionFixtures.get(url.hostname);
    assert(fixture && request.headers.get('authorization')?.startsWith('Basic '));
    if (url.pathname === '/wp-json/wp/v2/users/me') {
      return Response.json({ id: 1, capabilities: { manage_options: true, edit_theme_options: true } });
    }
    if (url.pathname === '/wp-json/ideapress/v1/connection/self') return Response.json(fixture);
    if (url.pathname === '/wp-json/ideapress/v1/info') return Response.json({ site_url: url.origin, name: url.hostname, bridge: '1.0.0' });
    return Response.json({}, { status: 404 });
  }
};

let runtime;
const call = (path, { method = 'GET', data, cookie, origin = base, headers = {} } = {}) => runtime.dispatchFetch(base + path, {
  method, headers: { ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}),
    ...(data === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
  ...(data === undefined ? {} : { body: JSON.stringify(data) }), redirect: 'manual'
});
const value = async (response, status = 200) => {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
};
const session = response => response.headers.get('set-cookie').split(';')[0];
const signup = async (name, email) => {
  const response = await call('/account/register', { method: 'POST', data: { name, email, password: ownerPassword } });
  const { workspace } = await value(response, 201);
  return { workspace, cookie: session(response), id: workspace.split('/')[2], email };
};
const submit = (path, cookie, data, method = 'POST') => call(path, { method, cookie, data });

async function connect(account, host, admin) {
  const url = 'https://' + host;
  const route = account.workspace;
  await value(await submit('/account/domains', account.cookie, { host }), 201);
  const blockedConnection = await submit(route + 'api/connections', account.cookie, { site_url: url });
  assert.equal(blockedConnection.status, 303, 'Workspace APIs remain blocked until a domain is approved');
  assert.equal(new URL(blockedConnection.headers.get('location')).pathname, '/account');
  await value(await submit(adminApi('/users/') + account.id + '/domains', admin, { host, status: 'approved' }, 'PUT'));
  const pending = await value(await submit(route + 'api/connections', account.cookie, { site_url: url, access: 'read' }));
  assert.equal(pending.phase, 'authorization', JSON.stringify(pending));
  const approval = new URL(pending.authorization_url);
  assert.equal(approval.searchParams.get('server'), base + route.slice(0, -1));
  const binding = { connection_id: pending.connection_id, state: approval.searchParams.get('state'), site_url: url, access: 'read' };
  const grant = await value(await submit(route + 'connect/verify', null, binding), 403);
  assert(grant.error, 'Browser requests cannot impersonate the Bridge callback');
  const backend = (path, data) => call(route + 'connect/' + path, { method: 'POST', data, origin: null });
  const { exchange_token } = await value(await backend('verify', binding));
  assert(exchange_token);
  const credential_uuid = randomUUID();
  connectionFixtures.set(host, { credential_uuid, connection_id: binding.connection_id, access: 'read' });
  const { state, ...other } = binding;
  const result = await value(await backend('complete', {
    ...other, exchange_token, credential_uuid, user_id: 1, username: 'wp-owner', password: 'wordpress-application-password'
  }));
  assert.equal(result.status, 'verified', JSON.stringify(result));
  return result.site_id;
}

async function oauth(user) {
  const endpoint = base + user.workspace + 'mcp';
  const challenge = await call(user.workspace + 'mcp', { method: 'POST', data: { jsonrpc: '2.0', method: 'initialize' }, origin: null });
  assert.equal(challenge.status, 401);
  const discovery = challenge.headers.get('www-authenticate').match(/resource_metadata="([^"]+)"/)[1];
  const metadata = await value(await call(new URL(discovery).pathname));
  assert.equal(metadata.resource, endpoint);
  const auth = await value(await call('/.well-known/oauth-authorization-server' + user.workspace.slice(0, -1)));
  assert.equal(auth.issuer, base + user.workspace.slice(0, -1));
  const redirect = 'https://client.example.com/callback';
  const { client_id } = await value(await submit(new URL(auth.registration_endpoint).pathname, null, { redirect_uris: [redirect] }), 201);
  const verifier = '9'.repeat(64);
  const query = new URLSearchParams({
    client_id, redirect_uri: redirect, response_type: 'code', resource: endpoint, code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url')
  });
  const pending = await call(new URL(auth.authorization_endpoint).pathname + '?' + query);
  assert.equal(pending.status, 302);
  const approval = new URL(pending.headers.get('location'));
  assert.equal(approval.pathname, user.workspace);
  const { redirect: done } = await value(await submit(user.workspace + 'api/consent/' + approval.searchParams.get('consent'), user.cookie, { allow: true }));
  const token = await runtime.dispatchFetch(auth.token_endpoint, { method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({
      client_id, redirect_uri: redirect, code: new URL(done).searchParams.get('code'), code_verifier: verifier,
      resource: endpoint, grant_type: 'authorization_code'
    })
  });
  return (await value(token)).access_token;
}

try {
  runtime = new Miniflare(options);
  const db = await runtime.getD1Database('ACCOUNTS');
  const migration = readFileSync('cloudflare/saas-migrations/0001_accounts.sql', 'utf8');
  await db.batch(migration.split(';').map(sql => sql.trim()).filter(Boolean).map(sql => db.prepare(sql)));
  assert.equal((await call('/admin')).status, 404, 'The predictable legacy admin URL is not an alias');
  assert.equal((await call('/admin/api/session')).status, 404, 'The predictable legacy admin API is disabled');
  assert.equal((await call(adminPath)).status, 200, 'The configured private admin route serves the admin app');
  assert.equal((await call(adminApi('/session'))).status, 200, 'The private admin API is reachable at the configured route');
  const landing = await (await call('/')).text();
  assert.match(landing, /data-i18n="authHeadingRegister"/);
  assert.match(landing, /id="workspace-link"/);

  // The missing optional admin credential must not take public health or user signup offline.
  const isolated = await new Miniflare({ ...options, d1Persist: noAdminDir, durableObjectsPersist: noAdminDir, bindings: {
    PUBLIC_URL: base, SAAS_ADMIN_PATH: adminPath, ENCRYPTION_KEY: 'a'.repeat(64)
  } });
  try {
    const health = await isolated.dispatchFetch(base + '/health');
    assert.equal(health.status, 200);
    const unavailableAdmin = await isolated.dispatchFetch(base + adminApi('/login'), {
      method: 'POST', headers: { origin: base, 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'a-long-enough-admin-password' })
    });
    assert.equal(unavailableAdmin.status, 503);
  } finally { await isolated.dispose(); }

  assert.equal((await call('/account/register', { method: 'POST', origin: 'https://unrelated.example.com', data: {} })).status, 403);
  const alice = await signup('کاربر اول', 'alice@example.com');
  const bob = await signup('کاربر دوم', 'bob@example.com');
  const lockedLanding = await call(alice.workspace, { cookie: alice.cookie });
  assert.equal(lockedLanding.status, 303, 'An owner without an approved domain cannot open the tenant dashboard');
  assert.equal(new URL(lockedLanding.headers.get('location')).pathname, '/account');
  assert.equal(new URL(lockedLanding.headers.get('location')).searchParams.get('domain_status'), 'none',
    'An account without any domain request is told to register one first');
  const anonymousLanding = await call(alice.workspace);
  assert.equal(anonymousLanding.status, 303, 'Anonymous tenant visitors still go through sign-in');
  const lockedTenantApi = await call(alice.workspace + 'api/sites', { cookie: alice.cookie });
  assert.equal(lockedTenantApi.status, 303, 'Tenant APIs remain blocked before domain approval');
  const workspaceEntry = await call('/workspace', { cookie: alice.cookie });
  assert.equal(workspaceEntry.status, 303);
  assert.equal(new URL(workspaceEntry.headers.get('location')).pathname, '/account');
  assert.equal(new URL(workspaceEntry.headers.get('location')).searchParams.get('domain_status'), 'none');
  const anonymousWorkspaceEntry = await call('/workspace');
  assert.equal(anonymousWorkspaceEntry.status, 303);
  assert.equal(new URL(anonymousWorkspaceEntry.headers.get('location')).pathname, '/signin');
  assert.notEqual(alice.id, bob.id);
  const duplicate = await submit('/account/register', null, { name: 'Duplicate', email: 'ALICE@EXAMPLE.COM', password: ownerPassword });
  assert.equal(duplicate.status, 409);
  assert.equal((await call(adminApi('/users'), { cookie: alice.cookie })).status, 403);
  assert.equal((await call(alice.workspace + 'api/sites', { cookie: bob.cookie })).status, 403, 'An unrelated account cannot reach a workspace before domain approval');
  assert.equal((await call(alice.workspace, { cookie: bob.cookie })).status, 403, 'A different signed-in account is forbidden from another tenant workspace');
  assert.equal((await call(alice.workspace)).status, 303);
  const passwordRows = await db.prepare('SELECT password_hash FROM saas_accounts').all();
  assert.equal(new Set(passwordRows.results.map(r => r.password_hash)).size, 2);
  for (const row of passwordRows.results) {
    const [scheme, iterations, salt, hash] = row.password_hash.split(String.fromCharCode(36));
    assert.equal(scheme, 'pbkdf2-sha256-hmac-sha256-v1');
    assert.equal(iterations, '100000');
    assert.match(salt, /^[a-f0-9]{32}$/);
    assert.match(hash, /^[a-f0-9]{64}$/);
  }

  const adminLogin = await submit(adminApi('/login'), null, { password: adminPassword });
  await value(adminLogin);
  const admin = session(adminLogin);
  const list = await value(await call(adminApi('/users?q=alice'), { cookie: admin }));
  assert.equal(list.items.length, 1);
  assert.equal(list.stats.active, 2);
  assert(!JSON.stringify(list).includes('password_hash'));
  assert.equal((await call(alice.workspace + 'api/sites', { cookie: admin })).status, 403, 'An admin session cannot bypass the owner workspace approval gate');
  assert.equal((await submit('/account/domains', alice.cookie, { host: '127.0.0.1' })).status, 400);

  const aliceSite = await connect(alice, 'one.example.com', admin);
  const approvedWorkspaceEntry = await call('/workspace', { cookie: alice.cookie });
  assert.equal(approvedWorkspaceEntry.status, 303, 'Workspace entry is enabled after domain approval');
  assert.equal(new URL(approvedWorkspaceEntry.headers.get('location')).pathname, alice.workspace);
  const tenantLanding = await call(alice.workspace, { cookie: alice.cookie });
  assert.equal(tenantLanding.status, 200, 'Approved tenant root serves the workspace document');
  assert.match(await tenantLanding.text(), /id="workspace"/);
  const bobSite = await connect(bob, 'two.example.com', admin);
  assert.notEqual(aliceSite, bobSite);
  assert.deepEqual((await value(await call(alice.workspace + 'api/sites', { cookie: alice.cookie }))).map(s => s.id), [aliceSite]);
  assert.deepEqual((await value(await call(bob.workspace + 'api/sites', { cookie: bob.cookie }))).map(s => s.id), [bobSite]);
  assert.equal((await call(bob.workspace + 'api/approval-policies/' + aliceSite, { cookie: bob.cookie })).status, 404);
  const pack = await call(alice.workspace + 'api/plugin/archive', { cookie: alice.cookie });
  const files = unzipSync(new Uint8Array(await pack.arrayBuffer()));
  assert.equal(JSON.parse(strFromU8(files['ideapress/mcp.json'])).mcpServers.ideapress.url, base + alice.workspace + 'mcp');

  const access = await oauth(alice);
  const endpoint = path => new URL(base + path + 'mcp');
  const transport = new StreamableHTTPClientTransport(endpoint(alice.workspace), {
    requestInit: { headers: { authorization: 'Bearer ' + access } },
    fetch: (request, init) => runtime.dispatchFetch(request instanceof URL ? request.href : request, init)
  });
  const client = new Client({ name: 'workspace-isolation-test', version: '1.0.0' });
  await client.connect(transport);
  const result = await client.callTool({ name: 'list_sites', arguments: {} });
  assert.match(JSON.stringify(result), /one\.example\.com/);
  assert(!JSON.stringify(result).includes('two.example.com'));
  await client.close();
  const tokenRequest = workspace => call(workspace + 'mcp', { method: 'POST', origin: null,
    headers: { authorization: 'Bearer ' + access }, data: { jsonrpc: '2.0', method: 'initialize' } });
  assert.equal((await tokenRequest(bob.workspace)).status, 401);

  await value(await submit(adminApi('/users/') + alice.id + '/status', admin, { status: 'suspended' }, 'PUT'));
  assert.equal((await tokenRequest(alice.workspace)).status, 404);
  assert.equal((await value(await call('/account/me', { cookie: alice.cookie }))).user, null);
  assert.equal((await submit('/account/login', null, { email: alice.email, password: ownerPassword })).status, 401);
  assert.equal((await call(bob.workspace + 'api/sites', { cookie: bob.cookie })).status, 200);
  await value(await submit(adminApi('/users/') + alice.id + '/status', admin, { status: 'active' }, 'PUT'));
  assert.equal((await tokenRequest(alice.workspace)).status, 401, 'Old MCP grants stay invalid after reactivation');
  const again = await submit('/account/login', null, { email: alice.email, password: ownerPassword });
  await value(again);
  assert.equal((await call(alice.workspace + 'api/sites', { cookie: session(again) })).status, 200);
  const logs = await value(await call(adminApi('/users/') + alice.id, { cookie: admin }));
  assert.deepEqual(logs.events.map(item => item.action), ['active', 'suspended', 'domain_approved']);

  // Account security: a wrong current password is refused, a change rotates the hash and
  // invalidates every other device, and account deletion needs the password.
  const wrongChange = await submit('/account/password', alice.cookie, { current: 'wrong-current-passphrase', password: 'new-owner-passphrase-longer' });
  assert.equal(wrongChange.status, 403);
  const oldSession = alice.cookie;
  const secondLogin = await submit('/account/login', null, { email: alice.email, password: ownerPassword });
  await value(secondLogin);
  const secondDevice = session(secondLogin);
  const changed = await submit('/account/password', secondDevice, { current: ownerPassword, password: 'new-owner-passphrase-longer' });
  await value(changed);
  assert.equal((await value(await call('/account/me', { cookie: session(changed) }))).user.email, alice.email,
    'The device that changed the password keeps a fresh session');
  assert.equal((await value(await call('/account/me', { cookie: oldSession }))).user, null,
    'Other devices are signed out after a password change');
  assert.equal((await submit('/account/login', null, { email: alice.email, password: ownerPassword })).status, 401);
  const relogin = await submit('/account/login', null, { email: alice.email, password: 'new-owner-passphrase-longer' });
  await value(relogin);
  const thirdLogin = await submit('/account/login', null, { email: alice.email, password: 'new-owner-passphrase-longer' });
  await value(thirdLogin);
  const thirdDevice = session(thirdLogin);
  await value(await submit('/account/sessions', session(relogin), {}, 'DELETE'));
  assert.equal((await value(await call('/account/me', { cookie: thirdDevice }))).user, null,
    'Sign out everywhere ends every owner session');
  const freshLogin = await submit('/account/login', null, { email: alice.email, password: 'new-owner-passphrase-longer' });
  await value(freshLogin);
  const fresh = session(freshLogin);
  const wrongDelete = await submit('/account', fresh, { password: ownerPassword }, 'DELETE');
  assert.equal(wrongDelete.status, 403);
  await value(await submit('/account', fresh, { password: 'new-owner-passphrase-longer' }, 'DELETE'));
  assert.equal((await submit('/account/login', null, { email: alice.email, password: 'new-owner-passphrase-longer' })).status, 401,
    'A deleted account can no longer sign in');
  const deleted = await db.prepare('SELECT count(*) AS n FROM saas_domains WHERE account_id=?').bind(alice.id).first();
  assert.equal(deleted.n, 0, 'Deleting an account removes its domains');

  await runtime.dispose();
  runtime = new Miniflare(options);
  const saved = await value(await call(bob.workspace + 'api/sites', { cookie: bob.cookie }));
  assert.equal(saved[0].id, bobSite);
  if (process.argv.includes('--browser')) await checkBrowser(runtime, base, adminPassword, ownerPassword, adminPath);
  console.log('SAAS_RUNTIME_PASSED: signup, admin, domain review, Bridge, tenant isolation, real MCP OAuth, suspension/revocation, persistence');
} finally {
  await runtime?.dispose();
  rmSync(accountDir, { recursive: true, force: true });
  rmSync(noAdminDir, { recursive: true, force: true });
}
