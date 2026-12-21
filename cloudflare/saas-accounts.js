import { randomUUID, randomBytes } from 'node:crypto';
import { digest, equal, token } from '../server/crypto.js';

const encoder = new TextEncoder();
const rounds = 100000;
const scheme = 'pbkdf2-sha256-hmac-sha256-v1';
const separator = String.fromCharCode(36);
const sampleHash = [scheme, rounds, '0'.repeat(32), '0'.repeat(64)].join(separator);
const authenticationError = () => Object.assign(new Error('اطلاعات ورود معتبر نیست.'), { status: 401 });
const conflict = message => Object.assign(new Error(message), { status: 409 });
const minute = 60000;

async function derive(password, salt, pepper) {
  if (!/^[a-f0-9]{64}$/i.test(pepper || '')) throw new Error('A 256-bit SaaS password pepper is required');
  const pepperKey = await crypto.subtle.importKey(
    'raw', Uint8Array.fromHex(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const pepperedPassword = await crypto.subtle.sign(
    'HMAC', pepperKey, encoder.encode('ideapress-saas-password-v1' + String.fromCharCode(0) + password)
  );
  const key = await crypto.subtle.importKey('raw', pepperedPassword, 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.fromHex(salt), iterations: rounds
  }, key, 256);
  return new Uint8Array(bits).toHex();
}

async function hashPassword(password, pepper, salt = randomBytes(16).toString('hex')) {
  return [scheme, rounds, salt, await derive(password, salt, pepper)].join(separator);
}

/** Compare a candidate password with a stored hash without leaking timing. */
async function matchesPassword(stored, password, pepper) {
  const [storedScheme, storedRounds, storedSalt, storedHash] = (stored || sampleHash).split(separator);
  const supported = storedScheme === scheme && storedRounds === String(rounds)
    && /^[a-f0-9]{32}$/i.test(storedSalt || '') && /^[a-f0-9]{64}$/i.test(storedHash || '');
  const salt = supported ? storedSalt : '0'.repeat(32);
  const expected = supported ? storedHash : '0'.repeat(64);
  return equal(await derive(password, salt, pepper), expected) && supported;
}

export function createAccounts(db, passwordPepper) {
  const query = (sql, ...args) => db.prepare(sql).bind(...args);
  const first = (sql, ...args) => query(sql, ...args).first();
  const all = async (sql, ...args) => (await query(sql, ...args).all()).results;
  const run = (sql, ...args) => query(sql, ...args).run();
  const event = (id, action, detail = '') => query(
    'INSERT INTO saas_events (account_id, action, detail, created) VALUES (?, ?, ?, ?)',
    id, action, detail, Date.now()
  );

  return {
    async rate(key, limit, windowMs = 15 * minute) {
      const bucket = Math.floor(Date.now() / windowMs);
      const record = await first(
        'INSERT INTO saas_rate VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count',
        digest(key + ':' + bucket), (bucket + 1) * windowMs
      );
      if (record.count > limit) throw Object.assign(new Error('تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید.'), { status: 429 });
    },
    async register({ name, email, password }) {
      const hash = await hashPassword(password, passwordPepper);
      const id = randomUUID();
      const result = await run(
        'INSERT INTO saas_accounts (id,email,name,password_hash,created) VALUES (?,?,?,?,?) ON CONFLICT(email) DO NOTHING',
        id, email, name, hash, Date.now()
      );
      if (result.meta.changes !== 1) throw conflict('ثبت‌نام انجام نشد. اگر حساب داری، وارد شو.');
      return id;
    },
    async login(email, password) {
      const account = await first('SELECT id, password_hash, status FROM saas_accounts WHERE email=?', email);
      if (!await matchesPassword(account?.password_hash, password, passwordPepper) || account?.status !== 'active') {
        throw authenticationError();
      }
      await run('UPDATE saas_accounts SET last_login=? WHERE id=? AND status=\'active\'', Date.now(), account.id);
      return account.id;
    },
    async session(role, accountId = null) {
      const raw = token();
      const session = await run(
        "INSERT INTO saas_sessions (hash,account_id,role,expires) SELECT ?,?,?,? WHERE ?='admin' OR EXISTS(SELECT 1 FROM saas_accounts WHERE id=? AND status='active')",
        digest(raw), accountId, role, Date.now() + (role === 'admin' ? 2 : 8) * 60 * minute, role, accountId
      );
      if (session.meta.changes !== 1) throw authenticationError();
      return raw;
    },
    async owner(raw) {
      if (!raw) return null;
      return first(`SELECT a.id,a.email,a.name,a.status,a.created,a.last_login
        FROM saas_accounts a JOIN saas_sessions s ON a.id=s.account_id
        WHERE s.hash=? AND s.role='owner' AND s.expires>? AND a.status='active'`, digest(raw), Date.now());
    },
    async admin(raw) {
      return !!raw && !!await first("SELECT hash FROM saas_sessions WHERE hash=? AND role='admin' AND expires>?", digest(raw), Date.now());
    },
    logout: raw => raw ? run('DELETE FROM saas_sessions WHERE hash=?', digest(raw)) : null,
    logoutAll: id => run("DELETE FROM saas_sessions WHERE account_id=? AND role='owner'", id),
    routing: id => all(`SELECT a.status,a.auth_epoch,d.host
      FROM saas_accounts a LEFT JOIN saas_domains d ON d.account_id=a.id AND d.status='approved'
      WHERE a.id=?`, id),
    domains: id => all('SELECT host,status,created FROM saas_domains WHERE account_id=? ORDER BY created DESC', id),
    // "pending" while a request awaits review, "rejected" when every request was declined, "none" for no request yet.
    async domainStatus(id) {
      const rows = await all('SELECT status FROM saas_domains WHERE account_id=?', id);
      if (rows.some(row => row.status === 'pending')) return 'pending';
      return rows.length ? 'rejected' : 'none';
    },
    async accessRequest(id) {
      return first('SELECT id,status,company,site,country,phone,use_case,created,reviewed,note FROM saas_access_requests WHERE account_id=? ORDER BY created DESC LIMIT 1', id);
    },
    async submitAccessRequest(id, { company, site, country = '', phone = '', use_case }) {
      const existing = await first('SELECT id,status FROM saas_access_requests WHERE account_id=? ORDER BY created DESC LIMIT 1', id);
      if (existing && existing.status !== 'rejected') {
        throw conflict(existing.status === 'pending' ? 'درخواست دسترسی شما در صف بررسی است.' : 'دسترسی شما از قبل تأیید شده است.');
      }
      const requestId = randomUUID();
      await db.batch([
        query('INSERT INTO saas_access_requests (id,account_id,status,company,site,country,phone,use_case,created) VALUES (?,?,?,?,?,?,?,?,?)',
          requestId, id, 'pending', company, site, country, phone, use_case, Date.now()),
        event(id, 'access_requested', site)
      ]);
      return requestId;
    },
    async accessRequests(page = 1, status = 'pending') {
      return all(`SELECT r.id,r.account_id,r.status,r.company,r.site,r.country,r.phone,r.use_case,r.created,r.reviewed,
        a.name,a.email FROM saas_access_requests r JOIN saas_accounts a ON a.id=r.account_id
        WHERE (?='' OR r.status=?)
        ORDER BY r.created DESC,r.id LIMIT 25 OFFSET ?`, status, status, (page - 1) * 25);
    },
    async reviewAccessRequest(requestId, status, note = '') {
      const request = await first('SELECT id,account_id,status FROM saas_access_requests WHERE id=?', requestId);
      if (!request) return false;
      if (request.status === status) return true;
      const now = Date.now();
      await db.batch([
        query('UPDATE saas_access_requests SET status=?,reviewed=?,note=? WHERE id=?', status, now, note, requestId),
        event(request.account_id, 'access_' + status, note)
      ]);
      return true;
    },
    async accessStatus(id) {
      const request = await first('SELECT status FROM saas_access_requests WHERE account_id=? ORDER BY created DESC LIMIT 1', id);
      return request ? request.status : 'none';
    },
    async requestDomain(id, host) {
      const added = await run(`INSERT INTO saas_domains (account_id,host,created)
        SELECT ?,?,? WHERE (SELECT count(*) FROM saas_domains WHERE account_id=?) < 20
        ON CONFLICT(account_id,host) DO NOTHING`, id, host, Date.now(), id);
      if (added.meta.changes !== 1) throw conflict('این دامنه قبلاً ثبت شده یا سقف دامنه‌های حساب پر است.');
    },
    async changePassword(id, current, password) {
      const account = await first('SELECT password_hash,status FROM saas_accounts WHERE id=?', id);
      if (!account || account.status !== 'active') throw authenticationError();
      if (!await matchesPassword(account.password_hash, current, passwordPepper)) {
        throw Object.assign(new Error('رمز فعلی نادرست است.'), { status: 403 });
      }
      if (current === password) throw conflict('رمز جدید باید با رمز فعلی متفاوت باشد.');
      const hash = await hashPassword(password, passwordPepper);
      // auth_epoch invalidates every other device; the caller then opens one fresh session.
      await db.batch([
        query('UPDATE saas_accounts SET password_hash=?,auth_epoch=auth_epoch+1 WHERE id=?', hash, id),
        query("DELETE FROM saas_sessions WHERE account_id=? AND role='owner'", id),
        event(id, 'password_changed')
      ]);
    },
    async deleteAccount(id, password) {
      const account = await first('SELECT password_hash,status FROM saas_accounts WHERE id=?', id);
      if (!account || account.status !== 'active') throw authenticationError();
      if (!await matchesPassword(account.password_hash, password, passwordPepper)) {
        throw Object.assign(new Error('رمز عبور نادرست است.'), { status: 403 });
      }
      await db.batch([
        query('DELETE FROM saas_sessions WHERE account_id=?', id),
        query('DELETE FROM saas_domains WHERE account_id=?', id),
        query('DELETE FROM saas_access_requests WHERE account_id=?', id),
        query('DELETE FROM saas_events WHERE account_id=?', id),
        query('DELETE FROM saas_accounts WHERE id=?', id)
      ]);
    },
    async users({ q, status, page }) {
      const queryText = '%' + q.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_') + '%';
      const where = `WHERE (?='' OR status=?) AND (email LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\')`;
      const args = [status, status, queryText, queryText];
      const [items, total, stats] = await Promise.all([
        all(`SELECT id,name,email,status,created,last_login,
          (SELECT count(*) FROM saas_domains WHERE account_id=saas_accounts.id AND status='approved') AS domains,
          (SELECT status FROM saas_access_requests WHERE account_id=saas_accounts.id ORDER BY created DESC LIMIT 1) AS access
          FROM saas_accounts ${where} ORDER BY created DESC,id DESC LIMIT 25 OFFSET ?`, ...args, (page - 1) * 25),
        first(`SELECT count(*) AS value FROM saas_accounts ${where}`, ...args),
        first(`SELECT count(*) AS total,count(*) FILTER(WHERE status='active') AS active,
          count(*) FILTER(WHERE status='suspended') AS suspended,
          (SELECT count(*) FROM saas_domains WHERE status='pending') AS pending FROM saas_accounts`)
      ]);
      return { items, total: total.value, page, page_size: 25, stats };
    },
    async detail(id) {
      const user = await first('SELECT id,name,email,status,created,last_login FROM saas_accounts WHERE id=?', id);
      return user ? {
        user,
        domains: await this.domains(id),
        access: await this.accessRequest(id),
        events: await all('SELECT action,detail,created FROM saas_events WHERE account_id=? ORDER BY id DESC LIMIT 25', id)
      } : null;
    },
    async setStatus(id, status) {
      const previous = await first('SELECT status,auth_epoch FROM saas_accounts WHERE id=?', id);
      if (!previous) return false;
      if (previous.status === status) return true;
      const now = Date.now();
      const results = await db.batch([
        query(`INSERT INTO saas_events (account_id,action,detail,created)
          SELECT id,?,?,? FROM saas_accounts WHERE id=? AND auth_epoch=?`, status, '', now, id, previous.auth_epoch),
        query('UPDATE saas_accounts SET status=?,auth_epoch=auth_epoch+1 WHERE id=? AND auth_epoch=?',
          status, id, previous.auth_epoch),
        query("DELETE FROM saas_sessions WHERE account_id=? AND EXISTS(SELECT 1 FROM saas_accounts WHERE id=? AND status='suspended')", id, id)
      ]);
      if (results[1].meta.changes !== 1) throw conflict('وضعیت حساب تغییر کرده است. صفحه را تازه کن.');
      return true;
    },
    pendingDomains: page => all(`SELECT d.account_id,d.host,d.created,a.name,a.email FROM saas_domains d JOIN saas_accounts a ON a.id=d.account_id
      WHERE d.status='pending' ORDER BY d.created DESC,d.account_id,d.host LIMIT 25 OFFSET ?`, (page - 1) * 25),
    async reviewDomain(id, host, status, create = false) {
      if (create) {
        const inserted = await run(`INSERT INTO saas_domains (account_id,host,created)
          SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM saas_accounts WHERE id=?)
          AND (SELECT count(*) FROM saas_domains WHERE account_id=?) < 20 ON CONFLICT(account_id,host) DO NOTHING`,
        id, host, Date.now(), id, id);
        if (!inserted.meta.changes && !await first('SELECT host FROM saas_domains WHERE account_id=? AND host=?', id, host)) return false;
      }
      const result = await run('UPDATE saas_domains SET status=? WHERE account_id=? AND host=?', status, id, host);
      if (!result.meta.changes) return false;
      await event(id, 'domain_' + status, host).run();
      return true;
    },
    cleanup: () => db.batch([
      query('DELETE FROM saas_sessions WHERE expires<=?', Date.now()),
      query('DELETE FROM saas_rate WHERE expires<=?', Date.now())
    ])
  };
}
