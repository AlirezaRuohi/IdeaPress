import {nativeMediaStore} from '../server/native-media-store.js';
import {chatImageStore} from '../server/chat-images.js';
import {connectionStore} from '../server/connection-store.js';
import { randomUUID } from 'node:crypto';
import { vault, token, digest } from '../server/crypto.js';
import { platformStore } from '../server/platform-store.js';
const missing=message=>Object.assign(new Error(message),{status:404});

export function createD1Store(db,key){
 const crypto=vault(key);
 const q=(sql,...values)=>db.prepare(sql).bind(...values);
 const all=async(sql,...values)=>(await q(sql,...values).all()).results;
 const first=(sql,...values)=>q(sql,...values).first();
 const run=(sql,...values)=>q(sql,...values).run();
 const publicOp=x=>({...x,before_data:undefined,args:JSON.parse(x.args)});
 return {
  ...platformStore({first,all,run}),
  ...nativeMediaStore({all,first,run},crypto),
  ...chatImageStore({all,run},crypto),
  ...connectionStore({first,all,run},crypto),
  db,q,all,first,run,
  async commitConnection(intent,site){
   const old=await first('SELECT id FROM sites WHERE url=?',site.url),id=old?.id||randomUUID(),secret=crypto.encrypt(site);
   const result=await db.batch([q("INSERT INTO sites(id,name,url,secret) SELECT ?,?,?,? WHERE EXISTS(SELECT id FROM connection_intents WHERE id=? AND phase='verifying' AND candidate_box IS NOT NULL) ON CONFLICT(url) DO UPDATE SET name=excluded.name,secret=excluded.secret,disabled=0 WHERE sites.disabled=1",id,site.name,site.url,secret,intent),q("UPDATE connection_intents SET status='verified',phase='ready',site_id=?,candidate_box=NULL,token_hash=NULL,error_code=NULL,updated=? WHERE id=? AND phase='verifying' AND EXISTS(SELECT id FROM sites WHERE id=? AND secret=?)",id,Date.now(),intent,id,secret)]);
   if(result[1].meta.changes!==1)throw Error('Connection changed or site already connected');return id;
  },
  async databaseUsage(){const r=await q('SELECT 1 AS ok').run();return {bytes:Number(r.meta?.size_after)||null,source:'D1 query meta.size_after'};},
  sites:()=>all('SELECT id,name,url,created FROM sites WHERE disabled=0 ORDER BY created DESC'),
  async site(id){const s=await first('SELECT * FROM sites WHERE id=? AND disabled=0',id);if(!s)throw missing('Site not found or disconnected');return {...s,...crypto.decrypt(s.secret),secret:undefined};},
  async addSite({name,url,username,password,credential_uuid,access}){const old=await first('SELECT id,disabled FROM sites WHERE url=?',url);if(old&&!old.disabled)throw Object.assign(Error('Site already connected'),{status:409});const id=old?.id||randomUUID();await run('INSERT INTO sites(id,name,url,secret) VALUES(?,?,?,?) ON CONFLICT(url) DO UPDATE SET name=excluded.name,secret=excluded.secret,disabled=0',id,name,url,crypto.encrypt({username,password,credential_uuid,access}));return id;},
  disconnect:id=>db.batch([q('DELETE FROM approval_policies WHERE site_id=?',id),q('DELETE FROM native_media_parts WHERE upload_id IN (SELECT id FROM native_media WHERE site_id=?)',id),q("UPDATE native_media SET state='aborted' WHERE site_id=? AND state IN ('receiving','sealed')",id),q("UPDATE operations SET status='declined' WHERE site_id=? AND status='pending'",id),q("UPDATE sites SET disabled=1,secret='' WHERE id=?",id)]),
  audit:(site,action,status,detail='',actor='owner')=>run('INSERT INTO audit(site_id,action,status,detail,actor) VALUES(?,?,?,?,?)',site||null,action,status,detail,actor),
  logs:()=>all('SELECT * FROM audit ORDER BY id DESC LIMIT 200'),
  async nativeMediaOperation(id){const row=await first('SELECT * FROM operations WHERE id=?',id);return row?publicOp(row):null;},
  async proposeNativeMedia(site,tool,id,args,beforeHash,before){
   return (await run('INSERT INTO operations(id,site_id,tool,args,before_hash,before_data,created) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',id,site,tool,JSON.stringify(args),beforeHash,before===null?null:crypto.encrypt(before),Date.now())).meta.changes===1;
  },
  async propose(site,tool,args,beforeHash,before=null){const id=randomUUID();await run('INSERT INTO operations(id,site_id,tool,args,before_hash,before_data,created) VALUES(?,?,?,?,?,?,?)',id,site,tool,JSON.stringify(args),beforeHash||null,before===null?null:crypto.encrypt(before),Date.now());return id;},
  async proposeFleet(entries){
   const id=randomUUID(),operations=entries.map(()=>randomUUID()),created=Date.now();
   await db.batch([...entries.map((e,i)=>q('INSERT INTO operations(id,site_id,tool,args,before_hash,before_data,created) VALUES(?,?,?,?,?,?,?)',operations[i],e.site,e.tool,JSON.stringify(e.args),e.beforeHash,e.before===null?null:crypto.encrypt(e.before),created)),q('INSERT INTO fleet_jobs(id,operations,created) VALUES(?,?,?)',id,JSON.stringify(operations),created)]);return {id,operations,created};
  },
  async fleets(){return (await all('SELECT * FROM fleet_jobs ORDER BY created DESC LIMIT 50')).map(j=>({...j,operations:JSON.parse(j.operations)}));},
  async fleet(id){const j=await first('SELECT * FROM fleet_jobs WHERE id=?',id);if(!j)throw missing('Fleet plan not found');return {...j,operations:JSON.parse(j.operations)};},
  async before(id){const row=await first('SELECT before_data FROM operations WHERE id=?',id);return row?.before_data?crypto.decrypt(row.before_data):null;},
  async operations(){return (await all('SELECT * FROM operations ORDER BY created DESC LIMIT 100')).map(x=>({...publicOp(x),result:x.result?JSON.parse(x.result):null}));},
  async operation(id){const op=await first('SELECT * FROM operations WHERE id=?',id);if(!op)throw missing('Operation not found');return publicOp(op);},
  async claim(id,job){const guard=job?" AND EXISTS(SELECT 1 FROM operation_authorizations a JOIN fleet_jobs j ON j.id=a.job_id WHERE a.operation_id=operations.id AND j.id=? AND j.lease=? AND j.state='running' AND a.expires>?)":'';return (await run("UPDATE operations SET status='executing' WHERE id=? AND status='pending' AND (created>? OR EXISTS(SELECT 1 FROM operation_authorizations a JOIN fleet_jobs j ON j.id=a.job_id WHERE a.operation_id=operations.id AND a.expires>? AND j.state IN ('queued','running')))"+guard,id,Date.now()-1800000,Date.now(),...(job?[job.id,job.lease,Date.now()]:[]))).meta.changes===1;},
  finish:(id,status,result)=>run('UPDATE operations SET status=?,result=? WHERE id=?',status,JSON.stringify(result),id),
  async decline(id){return (await run("UPDATE operations SET status='declined' WHERE id=? AND status='pending'",id)).meta.changes===1;},
  async session(){const raw=token();await run('INSERT INTO sessions(hash,expires) VALUES(?,?)',digest(raw),Date.now()+8*3600000);return raw;},
  async validSession(raw){return !!await first('SELECT hash FROM sessions WHERE hash=? AND expires>?',digest(raw||''),Date.now());},
  logout:raw=>run('DELETE FROM sessions WHERE hash=?',digest(raw||'')),
  skills:()=>all('SELECT * FROM skills ORDER BY name'),
  async saveSkill(name,content){const id=randomUUID();await run('INSERT INTO skills VALUES(?,?,?)',id,name,content);return id;},
  async updateSkill(id,name,content){return (await run('UPDATE skills SET name=?,content=? WHERE id=?',name,content,id)).meta.changes===1;},
  async deleteSkill(id){return (await run('DELETE FROM skills WHERE id=?',id)).meta.changes===1;},
  async rate(key,limit,windowMs){const bucket=Math.floor(Date.now()/windowMs),id=digest(key+':'+bucket);const row=await first('INSERT INTO rate_limits(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count',id,(bucket+1)*windowMs);return row.count<=limit;},
  async cleanup(){const now=Date.now();return db.batch([q('DELETE FROM chat_image_chunks WHERE expires<=?',now),q('DELETE FROM native_media_parts WHERE upload_id IN (SELECT DISTINCT p.upload_id FROM native_media_parts p JOIN native_media m ON m.id=p.upload_id WHERE m.expires<=?)',now),...['sessions','oauth_pending','oauth_codes','oauth_tokens','rate_limits'].map(table=>q(`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE expires<? LIMIT 1000)`,now)),q("DELETE FROM upload_requests WHERE id IN (SELECT id FROM upload_requests WHERE expires<? AND state='waiting' LIMIT 1000)",now-86400000),q('DELETE FROM quota_usage WHERE day<?',new Date(now-90*86400000).toISOString().slice(0,10))]);}
 };
}
