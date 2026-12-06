import {nativeMediaStore} from './native-media-store.js';
import {chatImageStore} from './chat-images.js';
import {connectionStore} from './connection-store.js';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import {readFileSync} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { vault, token, digest } from './security.js';
import { platformStore } from './platform-store.js';

export function createStore(directory, key) {
  mkdirSync(directory, { recursive: true, mode: 0o700 }); chmodSync(directory, 0o700);
  const db = new DatabaseSync(join(directory, 'ideapress.sqlite'));
  chmodSync(join(directory, 'ideapress.sqlite'), 0o600);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS sites(id TEXT PRIMARY KEY,name TEXT NOT NULL,url TEXT UNIQUE NOT NULL,secret TEXT NOT NULL,created TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS operations(id TEXT PRIMARY KEY,site_id TEXT NOT NULL REFERENCES sites(id),tool TEXT NOT NULL,args TEXT NOT NULL,before_hash TEXT,status TEXT NOT NULL DEFAULT 'pending',created INTEGER NOT NULL,result TEXT);
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at TEXT DEFAULT CURRENT_TIMESTAMP,site_id TEXT,action TEXT,status TEXT,detail TEXT);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS skills(id TEXT PRIMARY KEY,name TEXT NOT NULL,content TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS fleet_jobs(id TEXT PRIMARY KEY,operations TEXT NOT NULL,created INTEGER NOT NULL);
  `);
  if (!db.prepare('PRAGMA table_info(operations)').all().some(x => x.name === 'before_data')) db.exec('ALTER TABLE operations ADD COLUMN before_data TEXT');
  db.exec(`CREATE TABLE IF NOT EXISTS conversations(id TEXT PRIMARY KEY,site_id TEXT REFERENCES sites(id) ON DELETE CASCADE,title TEXT NOT NULL,body TEXT NOT NULL,updated INTEGER NOT NULL);`);
  db.exec(`CREATE TABLE IF NOT EXISTS quota_usage(day TEXT PRIMARY KEY,requests INTEGER NOT NULL DEFAULT 0,d1_reads INTEGER NOT NULL DEFAULT 0,d1_writes INTEGER NOT NULL DEFAULT 0,browser_ms INTEGER NOT NULL DEFAULT 0,queue_ops INTEGER NOT NULL DEFAULT 0,tools INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS provider_gates(name TEXT PRIMARY KEY,next_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS upload_requests(id TEXT PRIMARY KEY,site_id TEXT NOT NULL REFERENCES sites(id),token_hash TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'waiting',created INTEGER NOT NULL,expires INTEGER NOT NULL,result TEXT,filename TEXT,bytes INTEGER,operation_id TEXT);
    CREATE TABLE IF NOT EXISTS operation_authorizations(operation_id TEXT PRIMARY KEY REFERENCES operations(id) ON DELETE CASCADE,job_id TEXT NOT NULL REFERENCES fleet_jobs(id),expires INTEGER NOT NULL);`);
  const columns={operations:{duration_ms:'REAL',execution_engine:'TEXT'},fleet_jobs:{state:"TEXT NOT NULL DEFAULT 'planned'",approved_at:'INTEGER',authorized_until:'INTEGER',lease:'TEXT',lease_until:'INTEGER NOT NULL DEFAULT 0',last_error:'TEXT',stop_on_error:'INTEGER NOT NULL DEFAULT 1'},sites:{disabled:'INTEGER NOT NULL DEFAULT 0'},audit:{actor:"TEXT NOT NULL DEFAULT 'owner'"}};
  for(const [table,items] of Object.entries(columns))for(const [name,type] of Object.entries(items))if(!db.prepare('PRAGMA table_info('+table+')').all().some(x=>x.name===name))db.exec('ALTER TABLE '+table+' ADD COLUMN '+name+' '+type);
  db.exec('CREATE INDEX IF NOT EXISTS operations_created ON operations(created DESC);CREATE INDEX IF NOT EXISTS fleet_created ON fleet_jobs(created DESC);');
  db.exec(readFileSync(new URL('../cloudflare/migrations/0004_approval_policy.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../cloudflare/migrations/0006_connections.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../cloudflare/migrations/0007_chat_images.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../cloudflare/migrations/0008_native_media.sql',import.meta.url),'utf8'));
  db.exec('CREATE INDEX IF NOT EXISTS operation_site_created ON operations(site_id,created DESC)');
  const crypto = vault(key);
  return {
    ...nativeMediaStore({first:(sql,...args)=>db.prepare(sql).get(...args),all:(sql,...args)=>db.prepare(sql).all(...args),run:(sql,...args)=>db.prepare(sql).run(...args)},crypto),
    ...chatImageStore({all:(sql,...args)=>db.prepare(sql).all(...args),run:(sql,...args)=>db.prepare(sql).run(...args)},crypto),
    ...platformStore({first:(sql,...args)=>db.prepare(sql).get(...args),all:(sql,...args)=>db.prepare(sql).all(...args),run:(sql,...args)=>db.prepare(sql).run(...args)}),
    ...connectionStore({first:(sql,...args)=>db.prepare(sql).get(...args),all:(sql,...args)=>db.prepare(sql).all(...args),run:(sql,...args)=>db.prepare(sql).run(...args)},crypto),
    db,
    commitConnection(intent,site){
      db.exec('BEGIN IMMEDIATE');try{if(!db.prepare("SELECT id FROM connection_intents WHERE id=? AND phase='verifying' AND candidate_box IS NOT NULL").get(intent))throw Error('Connection is no longer verifying');
        const old=db.prepare('SELECT id,disabled FROM sites WHERE url=?').get(site.url);if(old&&!old.disabled)throw Error('Site already connected');const id=old?.id||randomUUID();
        db.prepare('INSERT INTO sites(id,name,url,secret) VALUES(?,?,?,?) ON CONFLICT(url) DO UPDATE SET name=excluded.name,secret=excluded.secret,disabled=0').run(id,site.name,site.url,crypto.encrypt(site));
        db.prepare("UPDATE connection_intents SET status='verified',phase='ready',site_id=?,candidate_box=NULL,token_hash=NULL,error_code=NULL,updated=? WHERE id=?").run(id,Date.now(),intent);db.exec('COMMIT');return id;
      }catch(e){db.exec('ROLLBACK');throw e;}
    },
    databaseUsage:()=>({bytes:Number(db.prepare('PRAGMA page_count').get().page_count)*Number(db.prepare('PRAGMA page_size').get().page_size),source:'Local SQLite allocated pages; not Cloudflare account usage'}),
    sites: () => db.prepare('SELECT id,name,url,created FROM sites WHERE disabled=0 ORDER BY created DESC').all(),
    site(id) { const row = db.prepare('SELECT * FROM sites WHERE id=? AND disabled=0').get(id); if (!row) throw new Error('Site not found or disconnected'); return { ...row, ...crypto.decrypt(row.secret), secret: undefined }; },
    addSite({ name, url, username, password, credential_uuid, access }) { const old=db.prepare('SELECT id,disabled FROM sites WHERE url=?').get(url);if(old&&!old.disabled)throw Object.assign(Error('Site already connected'),{status:409});const id=old?.id||randomUUID();db.prepare('INSERT INTO sites(id,name,url,secret) VALUES(?,?,?,?) ON CONFLICT(url) DO UPDATE SET name=excluded.name,secret=excluded.secret,disabled=0').run(id,name,url,crypto.encrypt({username,password,credential_uuid,access}));return id; },
    disconnect(id) { db.prepare('DELETE FROM native_media_parts WHERE upload_id IN (SELECT id FROM native_media WHERE site_id=?)').run(id); db.prepare("UPDATE native_media SET state='aborted' WHERE site_id=? AND state IN ('receiving','sealed')").run(id); db.prepare('DELETE FROM approval_policies WHERE site_id=?').run(id); db.prepare("UPDATE operations SET status='declined' WHERE site_id=? AND status='pending'").run(id);db.prepare('DELETE FROM conversations WHERE site_id=?').run(id);db.prepare("UPDATE sites SET disabled=1,secret='' WHERE id=?").run(id); },
    audit(site, action, status, detail = '',actor='owner') { db.prepare('INSERT INTO audit(site_id,action,status,detail,actor) VALUES(?,?,?,?,?)').run(site, action, status, detail,actor); },
    logs: () => db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 200').all(),
    nativeMediaOperation(id) { const row=db.prepare('SELECT id FROM operations WHERE id=?').get(id); return row?this.operation(id):null; },
    proposeNativeMedia(site,tool,id,args,beforeHash,before) {
      return db.prepare('INSERT INTO operations(id,site_id,tool,args,before_hash,created,before_data) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').run(id,site,tool,JSON.stringify(args),beforeHash,Date.now(),before===null?null:crypto.encrypt(before)).changes===1;
    },
    propose(site, tool, args, beforeHash, before = null) { const id = randomUUID(); db.prepare('INSERT INTO operations(id,site_id,tool,args,before_hash,created,before_data) VALUES(?,?,?,?,?,?,?)').run(id, site, tool, JSON.stringify(args), beforeHash || null, Date.now(), before === null ? null : crypto.encrypt(before)); return id; },
    proposeFleet(entries) {
      const id=randomUUID(),operations=entries.map(()=>randomUUID()),created=Date.now();db.exec('BEGIN IMMEDIATE');
      try{entries.forEach((e,i)=>db.prepare('INSERT INTO operations(id,site_id,tool,args,before_hash,created,before_data) VALUES(?,?,?,?,?,?,?)').run(operations[i],e.site,e.tool,JSON.stringify(e.args),e.beforeHash,created,e.before===null?null:crypto.encrypt(e.before)));
        db.prepare('INSERT INTO fleet_jobs(id,operations,created) VALUES(?,?,?)').run(id,JSON.stringify(operations),created);db.exec('COMMIT');return {id,operations,created};
      }catch(e){db.exec('ROLLBACK');throw e;}
    },
    fleets:()=>db.prepare('SELECT * FROM fleet_jobs ORDER BY created DESC LIMIT 50').all().map(j=>({...j,operations:JSON.parse(j.operations)})),
    fleet(id){const j=db.prepare('SELECT * FROM fleet_jobs WHERE id=?').get(id);if(!j)throw Error('Fleet plan not found');return {...j,operations:JSON.parse(j.operations)};},
    before(id) { const row = db.prepare('SELECT before_data FROM operations WHERE id=?').get(id); return row?.before_data ? crypto.decrypt(row.before_data) : null; },
    operations: () => db.prepare('SELECT * FROM operations ORDER BY created DESC LIMIT 100').all().map(x => ({ ...x, before_data: undefined, args: JSON.parse(x.args), result: x.result ? JSON.parse(x.result) : null })),
    operation(id) { const op = db.prepare('SELECT * FROM operations WHERE id=?').get(id); if (!op) throw new Error('Operation not found'); return { ...op, before_data: undefined, args: JSON.parse(op.args) }; },
    claim(id,job) { const guard=job?" AND EXISTS(SELECT 1 FROM operation_authorizations a JOIN fleet_jobs j ON j.id=a.job_id WHERE a.operation_id=operations.id AND j.id=? AND j.lease=? AND j.state='running' AND a.expires>?)":'';return db.prepare("UPDATE operations SET status='executing' WHERE id=? AND status='pending' AND (created>? OR EXISTS(SELECT 1 FROM operation_authorizations a JOIN fleet_jobs j ON j.id=a.job_id WHERE a.operation_id=operations.id AND a.expires>? AND j.state IN ('queued','running')))"+guard).run(id, Date.now() - 30 * 60 * 1000,Date.now(),...(job?[job.id,job.lease,Date.now()]:[])).changes === 1; },
    finish(id, status, result) { db.prepare('UPDATE operations SET status=?,result=? WHERE id=?').run(status, JSON.stringify(result), id); },
    decline(id) { return db.prepare("UPDATE operations SET status='declined' WHERE id=? AND status='pending'").run(id).changes === 1; },
    session() { const raw = token(); db.prepare('INSERT INTO sessions(hash,expires) VALUES(?,?)').run(digest(raw), Date.now() + 8 * 3600000); return raw; },
    validSession(raw) { return !!db.prepare('SELECT hash FROM sessions WHERE hash=? AND expires>?').get(digest(raw || ''), Date.now()); },
    logout(raw) { db.prepare('DELETE FROM sessions WHERE hash=?').run(digest(raw || '')); },
    skills: () => db.prepare('SELECT * FROM skills ORDER BY name').all(),
    saveSkill(name, content) { const id = randomUUID(); db.prepare('INSERT INTO skills VALUES(?,?,?)').run(id, name, content); return id; },
    updateSkill(id, name, content) { return db.prepare('UPDATE skills SET name=?,content=? WHERE id=?').run(name, content, id).changes === 1; },
    deleteSkill(id) { return db.prepare('DELETE FROM skills WHERE id=?').run(id).changes === 1; },
    conversations(site) { return db.prepare('SELECT id,site_id,title,updated FROM conversations WHERE site_id IS ? ORDER BY updated DESC LIMIT 50').all(site || null); },
    conversation(id) { const row = db.prepare('SELECT * FROM conversations WHERE id=?').get(id); if (!row) throw Object.assign(new Error('Conversation not found'), {status:404}); return {...row, messages:crypto.decrypt(row.body), body:undefined}; },
    createConversation(site, title) { const id = randomUUID(); db.prepare('INSERT INTO conversations VALUES(?,?,?,?,?)').run(id, site || null, title.slice(0,100), crypto.encrypt([]), Date.now()); return id; },
    saveConversation(id, messages) { db.prepare('UPDATE conversations SET body=?,updated=? WHERE id=?').run(crypto.encrypt(messages), Date.now(), id); },
    deleteConversation(id) { return db.prepare('DELETE FROM conversations WHERE id=?').run(id).changes === 1; },
    close: () => db.close()
  };
}
