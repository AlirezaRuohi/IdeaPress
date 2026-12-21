import { DurableObject } from 'cloudflare:workers';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { digest, equal } from '../server/crypto.js';
import { createWorker } from './worker.js';
import { createD1Store } from './store.js';
import { readBounded, validateWorkerSite } from './wordpress.js';
import { workspaceDatabase } from './workspace-sql.js';
import { createAccounts } from './saas-accounts.js';

const uuid = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}';
const tenantPattern = new RegExp('^/w/(' + uuid + ')(/.*)?$');
const discoveryPattern = new RegExp('^/(\\.well-known/oauth-(?:authorization-server|protected-resource))/w/(' + uuid + ')(/mcp)?$');
const adminPathPattern = /^\/manage-[a-f0-9]{64}$/;
const configuredAdminPath = value => typeof value === 'string' && adminPathPattern.test(value) ? value : null;
const credentials = z.object({ email: z.email().max(254).transform(v => v.toLowerCase()), password: z.string().min(12).max(200) }).strict();
const registration = credentials.extend({ name: z.string().trim().min(1).max(80) });
const domains = z.object({ host: z.string().trim().min(1).max(253) }).strict();
const statusInput = z.object({ status: z.enum(['active', 'suspended']) }).strict();
const domainReview = domains.extend({ status: z.enum(['approved', 'rejected']), add: z.boolean().optional() }).strict();
const loginAdmin = z.object({ password: z.string().min(1).max(200) }).strict();
const passwordChange = z.object({ current: z.string().min(12).max(200), password: z.string().min(12).max(200) }).strict();
const accountDelete = z.object({ password: z.string().min(12).max(200) }).strict();
const pageInput = z.coerce.number().int().min(1).max(1000);

const error = (message, status) => Object.assign(Error(message), { status });
const notFound = () => error('موردی پیدا نشد.', 404);
const denied = () => error('به این بخش دسترسی نداری.', 403);
const isLocal = hostname => ['localhost', '127.0.0.1', '[::1]'].includes(hostname);

function protect(response) {
  const headers = new Headers(response.headers);
  headers.set('cache-control', 'no-store');
  headers.set('referrer-policy', 'no-referrer');
  headers.set('x-content-type-options', 'nosniff');
  headers.set('x-frame-options', 'DENY');
  headers.set('content-security-policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  return new Response(response.body, { status: response.status, headers });
}

const json = (body, status = 200, headers) => protect(Response.json(body, { status, headers }));
const cookie = (request, name) => (request.headers.get('cookie') || '').split(';').map(v => v.trim())
  .find(v => v.startsWith(name + '='))?.slice(name.length + 1);
const cookieHeader = (name, raw, path, age, secure) =>
  `${name}=${raw}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;

async function input(request, schema) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') throw error('JSON required', 415);
  let value;
  try { value = JSON.parse(await readBounded(request, 16384)); }
  catch { throw error('درخواست نامعتبر است.', 400); }
  return schema.parse(value);
}

function configuredOrigin(env, request) {
  const u = new URL(env.PUBLIC_URL || request.url);
  if ((env.PUBLIC_URL && (u.pathname !== '/' || u.search || u.hash || u.username || u.password))
      || (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLocal(u.hostname)))) throw error('PUBLIC_URL must be a public HTTPS origin', 503);
  if (!/^[a-f0-9]{64}$/i.test(env.ENCRYPTION_KEY || '')
      || !env.ACCOUNTS || !env.WORKSPACES) throw error('Configure SaaS bindings and secrets', 503);
  return u.origin;
}

function domainName(value) {
  try {
    if (/[/:@?#\s%]/.test(value) || value.endsWith('.')) throw Error();
    const url = new URL('https://' + value);
    if (!/^[a-z0-9.-]+$/.test(url.hostname) || url.hostname.length > 253) throw Error();
    validateWorkerSite(url.href, [url.hostname]);
    return url.hostname;
  } catch { throw error('یک نام دامنهٔ عمومی وردپرس وارد کن.', 400); }
}

function workspaceNamespace(env) {
  // Production config explicitly enables EU-only Durable Object compute and storage.
  // workerd currently does not simulate jurisdiction restrictions, so local runtime tests
  // use the ordinary namespace while production sets WORKSPACE_JURISDICTION=eu.
  return env.WORKSPACE_JURISDICTION === 'eu'
    ? env.WORKSPACES.jurisdiction('eu')
    : env.WORKSPACES;
}

function routing(rows, id, origin) {
  if (!rows.length || rows[0].status !== 'active') return null;
  const path = '/w/' + id;
  return { id, path, base: origin + path, epoch: rows[0].auth_epoch, hosts: rows.map(r => r.host).filter(Boolean) };
}

function credentialsRedirect(url, path) {
  const target = new URL('/signin', url.origin);
  target.searchParams.set('next', path + '/' + url.search);
  return protect(Response.redirect(target, 303));
}

export function createSaasWorker() {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const { pathname: path, origin, searchParams } = url;
      const method = request.method;
      let accounts, secure;
      try {
        if (origin !== configuredOrigin(env, request)) throw error('Invalid request origin', 400);
        secure = url.protocol === 'https:';
        accounts = createAccounts(env.ACCOUNTS, env.ENCRYPTION_KEY);
        const adminToken = cookie(request, 'ideapress_admin');
        const ownerToken = cookie(request, 'ideapress_account');
        const ip = request.headers.get('cf-connecting-ip') || 'local';
        const adminPath = configuredAdminPath(env.SAAS_ADMIN_PATH);
        const adminApiPrefix = adminPath ? `${adminPath}/api/` : null;
        const isAdminApi = !!adminApiPrefix && path.startsWith(adminApiPrefix);
        const isAdminPage = !!adminPath && (path === adminPath || path === `${adminPath}/`);
        const profilePrefix = adminApiPrefix ? `${adminApiPrefix}users/` : null;
        // Never retain the predictable legacy management URL as an alias.
        if (path === '/admin' || path === '/admin/' || path.startsWith('/admin/api/')) throw notFound();

        // Resolve the current user's workspace from the authenticated account session.
        // The dashboard entry must not depend on a client-supplied workspace URL.
        if ((path === '/workspace' || path === '/workspace/') && ['GET', 'HEAD'].includes(method)) {
          const owner = ownerToken ? await accounts.owner(ownerToken) : null;
          if (!owner) return protect(Response.redirect(new URL('/signin', origin), 303));
          const ownerWorkspace = routing(await accounts.routing(owner.id), owner.id, origin);
          if (!ownerWorkspace) throw notFound();
          if (!ownerWorkspace.hosts.length) {
            const status = await accounts.domainStatus(owner.id);
            return protect(Response.redirect(new URL('/account?domain_status=' + status, origin), 303));
          }
          return protect(Response.redirect(new URL('/w/' + owner.id + '/', origin), 303));
        }

        const tenant = tenantPattern.exec(path);
        const metadata = discoveryPattern.exec(path);
        if (tenant || metadata) {
          const id = tenant?.[1] ?? metadata[2];
          const innerPath = tenant ? tenant[2] || '/' : '/' + metadata[1] + (metadata[3] || '');
          const [rows, owner] = await Promise.all([
            accounts.routing(id),
            ownerToken ? accounts.owner(ownerToken) : null
          ]);
          const workspace = routing(rows, id, origin);
          if (!workspace) throw notFound();
          workspace.owner = owner?.id === id;
          if (!workspace.hosts.length) {
            if (workspace.owner) {
              const status = await accounts.domainStatus(id);
              return protect(Response.redirect(new URL('/account?domain_status=' + status, origin), 303));
            }
            if (owner) throw denied();
            if (innerPath === '/') return credentialsRedirect(url, workspace.path);
            throw denied();
          }
          if (innerPath === '/' && !workspace.owner) {
            if (owner) throw denied();
            return credentialsRedirect(url, workspace.path);
          }
          if (innerPath === '/' && path === workspace.path) return protect(Response.redirect(workspace.base + '/' + url.search, 308));
          if (innerPath === '/api/login' || innerPath === '/api/logout') throw notFound();
          const forwarded = new URL(url);
          // Keep the tenant URL at its root path. Asking Static Assets for
          // /index.html can trigger Cloudflare's canonical redirect to /,
          // which would escape the /w/<tenant>/ route and show the public SaaS page.
          forwarded.pathname = innerPath;
          return await workspaceNamespace(env).getByName(id).serve(new Request(forwarded, request), workspace);
        }

        if (path === '/health' && method === 'GET') return json({ ok: true, runtime: 'cloudflare-saas' });
        const accountApi = path === '/account'
          ? !['GET', 'HEAD'].includes(method)
          : path.startsWith('/account/');
        if (accountApi || isAdminApi) {
          if (!['GET', 'HEAD'].includes(method) && request.headers.get('origin') !== origin) throw denied();

          if (path === '/account/register' && method === 'POST') {
            await accounts.rate('register:' + ip, 5, 60 * 60 * 1000);
            const values = await input(request, registration);
            await accounts.rate('register:platform', 250, 24 * 60 * 60 * 1000);
            const id = await accounts.register(values);
            const session = await accounts.session('owner', id);
            if (ownerToken) await accounts.logout(ownerToken);
            return json({ workspace: '/w/' + id + '/' }, 201, {
              'set-cookie': cookieHeader('ideapress_account', session, '/', 28800, secure)
            });
          }
          if (path === '/account/login' && method === 'POST') {
            await accounts.rate('login:' + ip, 12);
            const { email, password } = await input(request, credentials);
            const id = await accounts.login(email, password);
            const session = await accounts.session('owner', id);
            if (ownerToken) await accounts.logout(ownerToken);
            return json({ workspace: '/w/' + id + '/' }, 200, {
              'set-cookie': cookieHeader('ideapress_account', session, '/', 28800, secure)
            });
          }
          if (path === '/account/logout' && method === 'POST') {
            await accounts.logout(ownerToken);
            return json({ ok: true }, 200, { 'set-cookie': cookieHeader('ideapress_account', '', '/', 0, secure) });
          }
          if (path === '/account/me' && method === 'GET') {
            const user = await accounts.owner(ownerToken);
            return user ? json({ user, workspace: '/w/' + user.id + '/', domains: await accounts.domains(user.id) }) : json({ user: null });
          }
          if (path === '/account/domains' && method === 'POST') {
            const user = await accounts.owner(ownerToken);
            if (!user) throw denied();
            await accounts.rate('domain:' + user.id, 20, 24 * 60 * 60 * 1000);
            const { host } = await input(request, domains);
            await accounts.requestDomain(user.id, domainName(host));
            return json({ ok: true }, 201);
          }
          if (path === '/account/password' && method === 'POST') {
            const user = await accounts.owner(ownerToken);
            if (!user) throw denied();
            await accounts.rate('password:' + user.id, 5, 60 * 60 * 1000);
            const values = await input(request, passwordChange);
            await accounts.changePassword(user.id, values.current, values.password);
            // Every other device is signed out; this browser keeps one fresh session.
            const session = await accounts.session('owner', user.id);
            return json({ ok: true }, 200, {
              'set-cookie': cookieHeader('ideapress_account', session, '/', 28800, secure)
            });
          }
          if (path === '/account/sessions' && method === 'DELETE') {
            const user = await accounts.owner(ownerToken);
            if (!user) throw denied();
            await accounts.logoutAll(user.id);
            return json({ ok: true }, 200, { 'set-cookie': cookieHeader('ideapress_account', '', '/', 0, secure) });
          }
          if (path === '/account' && method === 'DELETE') {
            const user = await accounts.owner(ownerToken);
            if (!user) throw denied();
            await accounts.rate('delete:' + user.id, 5, 60 * 60 * 1000);
            const { password } = await input(request, accountDelete);
            await accounts.deleteAccount(user.id, password);
            return json({ ok: true }, 200, { 'set-cookie': cookieHeader('ideapress_account', '', '/', 0, secure) });
          }

          if (adminApiPrefix && path === adminApiPrefix + 'login' && method === 'POST') {
            if ((env.SAAS_ADMIN_PASSWORD?.length || 0) < 20) {
              throw error('ورود مدیر هنوز پیکربندی نشده است.', 503);
            }
            await accounts.rate('admin:' + ip, 8);
            const { password } = await input(request, loginAdmin);
            if (!equal(digest(password), digest(env.SAAS_ADMIN_PASSWORD))) throw error('رمز مدیریت نادرست است.', 401);
            if (adminToken) await accounts.logout(adminToken);
            return json({ ok: true }, 200, {
              'set-cookie': cookieHeader('ideapress_admin', await accounts.session('admin'), adminPath, 7200, secure)
            });
          }
          if (!isAdminApi || !adminPath) throw notFound();
          const admin = await accounts.admin(adminToken);
          if (path === adminApiPrefix + 'session' && method === 'GET') return json({ admin });
          if (!admin) throw denied();
          if (path === adminApiPrefix + 'logout' && method === 'POST') {
            await accounts.logout(adminToken);
            return json({ ok: true }, 200, { 'set-cookie': cookieHeader('ideapress_admin', '', adminPath, 0, secure) });
          }
          if (path === adminApiPrefix + 'users' && method === 'GET') {
            const status = z.enum(['', 'active', 'suspended']).parse(searchParams.get('status') || '');
            const page = pageInput.parse(searchParams.get('page') || 1);
            return json(await accounts.users({ q: (searchParams.get('q') || '').trim().slice(0, 100), page, status }));
          }
          if (path === adminApiPrefix + 'domains' && method === 'GET') {
            return json({ items: await accounts.pendingDomains(pageInput.parse(searchParams.get('page') || 1)) });
          }
          const profile = profilePrefix && path.startsWith(profilePrefix)
            ? new RegExp('^(' + uuid + ')(?:/(status|domains))?
          if (profile) {
            const [, id, action] = profile;
            if (!action && method === 'GET') {
              const detail = await accounts.detail(id);
              if (!detail) throw notFound();
              return json(detail);
            }
            if (action === 'status' && method === 'PUT') {
              const { status } = await input(request, statusInput);
              if (!await accounts.setStatus(id, status)) throw notFound();
              return json({ ok: true });
            }
            if (action === 'domains' && method === 'PUT') {
              const update = await input(request, domainReview);
              if (!await accounts.reviewDomain(id, domainName(update.host), update.status, update.add === true)) throw notFound();
              return json({ ok: true });
            }
          }
          throw notFound();
        }

        if (['GET', 'HEAD'].includes(method)) {
          if (['/', '/signin', '/account'].includes(path) || isAdminPage) {
            return protect(await env.ASSETS.fetch(new Request(origin + '/saas.html', { method })));
          }
          if (path === '/index.html' || path.startsWith('/.well-known/')) throw notFound();
          return await env.ASSETS.fetch(request);
        }
        throw notFound();
      } catch (failure) {
        const status = failure instanceof z.ZodError ? 400 : (failure.status || 500);
        if (status === 500) console.error('IdeaPress SaaS request failed:', failure);
        return json({ error: status === 400 ? 'ورودی نامعتبر است.' : status >= 500 ? 'سرویس موقتاً در دسترس نیست.' : failure.message, code: status }, status);
      }
    },
    async scheduled(_event, env, ctx) {
      ctx.waitUntil(createAccounts(env.ACCOUNTS, env.ENCRYPTION_KEY).cleanup());
    },
    async queue(batch, env) {
      const accounts = createAccounts(env.ACCOUNTS, env.ENCRYPTION_KEY);
      for (const message of batch.messages) {
        const id = message.body?.account_id;
        if (typeof id !== 'string' || !tenantPattern.test('/w/' + id)) { message.ack(); continue; }
        const workspace = routing(await accounts.routing(id), id, env.PUBLIC_URL);
        if (workspace) await workspaceNamespace(env).getByName(id).step(message.body.job_id, workspace);
        message.ack();
      }
    }
  };
}

export class IdeaPressWorkspace extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.db = workspaceDatabase(ctx.storage);
    this.runtime = createWorker();
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS workspace_auth (id INTEGER PRIMARY KEY, epoch INTEGER NOT NULL)');
  }

  #prepare(workspace) {
    const storage = this.ctx.storage;
    storage.transactionSync(() => {
      const row = storage.sql.exec('SELECT epoch FROM workspace_auth WHERE id=1').toArray()[0];
      if (row && row.epoch > workspace.epoch) throw denied();
      if (!row || row.epoch < workspace.epoch) {
        storage.sql.exec('DELETE FROM oauth_pending; DELETE FROM oauth_codes; DELETE FROM oauth_tokens;');
        storage.sql.exec('INSERT INTO workspace_auth VALUES (1,?) ON CONFLICT(id) DO UPDATE SET epoch=excluded.epoch', workspace.epoch);
      }
    });
    const env = this.env;
    return {
      DB: this.db, ASSETS: env.ASSETS,
      ENCRYPTION_KEY: createHmac('sha256', env.ENCRYPTION_KEY).update('ideapress-workspace:' + workspace.id).digest('hex'),
      WP_ALLOWED_HOSTS: workspace.hosts.join(','),
      BROWSER: env.BROWSER, PAGESPEED_API_KEY: env.PAGESPEED_API_KEY,
      JOBS: env.JOBS && { send: body => env.JOBS.send({ ...body, account_id: workspace.id }) },
      QUOTA_REQUESTS_DAILY: '2000', QUOTA_D1_WRITES_DAILY: '20000', QUOTA_D1_READS_DAILY: '800000',
      QUOTA_BROWSER_MS_DAILY: '60000', QUOTA_QUEUE_OPS_DAILY: '250', QUOTA_D1_STORAGE_BYTES: '20000000'
    };
  }

  async serve(request, workspace) {
    const config = this.#prepare(workspace);
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + 24 * 60 * 60 * 1000);
    return this.runtime.fetch(request, config, this.ctx, workspace);
  }

  async step(jobId, workspace) {
    const config = this.#prepare(workspace);
    await this.runtime.queue({ messages: [{ body: { job_id: jobId }, ack() {} }] }, config, workspace);
  }

  async alarm() {
    await createD1Store(this.db, this.env.ENCRYPTION_KEY).cleanup();
  }
}

export default createSaasWorker();
).exec(path.slice(profilePrefix.length))
            : null;
          if (profile) {
            const [, id, action] = profile;
            if (!action && method === 'GET') {
              const detail = await accounts.detail(id);
              if (!detail) throw notFound();
              return json(detail);
            }
            if (action === 'status' && method === 'PUT') {
              const { status } = await input(request, statusInput);
              if (!await accounts.setStatus(id, status)) throw notFound();
              return json({ ok: true });
            }
            if (action === 'domains' && method === 'PUT') {
              const update = await input(request, domainReview);
              if (!await accounts.reviewDomain(id, domainName(update.host), update.status, update.add === true)) throw notFound();
              return json({ ok: true });
            }
          }
          throw notFound();
        }

        if (['GET', 'HEAD'].includes(method)) {
          if (['/', '/signin', '/account'].includes(path) || isAdminPage) {
            return protect(await env.ASSETS.fetch(new Request(origin + '/saas.html', { method })));
          }
          if (path === '/index.html' || path.startsWith('/.well-known/')) throw notFound();
          return await env.ASSETS.fetch(request);
        }
        throw notFound();
      } catch (failure) {
        const status = failure instanceof z.ZodError ? 400 : (failure.status || 500);
        if (status === 500) console.error('IdeaPress SaaS request failed:', failure);
        return json({ error: status === 400 ? 'ورودی نامعتبر است.' : status >= 500 ? 'سرویس موقتاً در دسترس نیست.' : failure.message, code: status }, status);
      }
    },
    async scheduled(_event, env, ctx) {
      ctx.waitUntil(createAccounts(env.ACCOUNTS, env.ENCRYPTION_KEY).cleanup());
    },
    async queue(batch, env) {
      const accounts = createAccounts(env.ACCOUNTS, env.ENCRYPTION_KEY);
      for (const message of batch.messages) {
        const id = message.body?.account_id;
        if (typeof id !== 'string' || !tenantPattern.test('/w/' + id)) { message.ack(); continue; }
        const workspace = routing(await accounts.routing(id), id, env.PUBLIC_URL);
        if (workspace) await workspaceNamespace(env).getByName(id).step(message.body.job_id, workspace);
        message.ack();
      }
    }
  };
}

export class IdeaPressWorkspace extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.db = workspaceDatabase(ctx.storage);
    this.runtime = createWorker();
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS workspace_auth (id INTEGER PRIMARY KEY, epoch INTEGER NOT NULL)');
  }

  #prepare(workspace) {
    const storage = this.ctx.storage;
    storage.transactionSync(() => {
      const row = storage.sql.exec('SELECT epoch FROM workspace_auth WHERE id=1').toArray()[0];
      if (row && row.epoch > workspace.epoch) throw denied();
      if (!row || row.epoch < workspace.epoch) {
        storage.sql.exec('DELETE FROM oauth_pending; DELETE FROM oauth_codes; DELETE FROM oauth_tokens;');
        storage.sql.exec('INSERT INTO workspace_auth VALUES (1,?) ON CONFLICT(id) DO UPDATE SET epoch=excluded.epoch', workspace.epoch);
      }
    });
    const env = this.env;
    return {
      DB: this.db, ASSETS: env.ASSETS,
      ENCRYPTION_KEY: createHmac('sha256', env.ENCRYPTION_KEY).update('ideapress-workspace:' + workspace.id).digest('hex'),
      WP_ALLOWED_HOSTS: workspace.hosts.join(','),
      BROWSER: env.BROWSER, PAGESPEED_API_KEY: env.PAGESPEED_API_KEY,
      JOBS: env.JOBS && { send: body => env.JOBS.send({ ...body, account_id: workspace.id }) },
      QUOTA_REQUESTS_DAILY: '2000', QUOTA_D1_WRITES_DAILY: '20000', QUOTA_D1_READS_DAILY: '800000',
      QUOTA_BROWSER_MS_DAILY: '60000', QUOTA_QUEUE_OPS_DAILY: '250', QUOTA_D1_STORAGE_BYTES: '20000000'
    };
  }

  async serve(request, workspace) {
    const config = this.#prepare(workspace);
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + 24 * 60 * 60 * 1000);
    return this.runtime.fetch(request, config, this.ctx, workspace);
  }

  async step(jobId, workspace) {
    const config = this.#prepare(workspace);
    await this.runtime.queue({ messages: [{ body: { job_id: jobId }, ack() {} }] }, config, workspace);
  }

  async alarm() {
    await createD1Store(this.db, this.env.ENCRYPTION_KEY).cleanup();
  }
}

export default createSaasWorker();
