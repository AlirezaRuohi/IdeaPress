import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.js';
import {createSiteConnections,validateConnectionUrl} from '../server/site-connections.js';
import {createTools} from '../server/tools.js';
import {createApp} from '../server/app.js';
function fixture(t){
 const dir=mkdtempSync(tmpdir()+'/ideapress-connect-'),store=createStore(dir,'a'.repeat(64));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
 const calls=[];let broken=false,revoked=true,beforeCommit=null;let candidate;
 const wp=async(site,route,method='GET',body)=>{calls.push({publicOnly:site.publicOnly,route,method});
  if(route==='/ideapress/v1/connect/info')return {protocol:1,site_url:site.url,application_passwords_available:true};
  if(broken)throw Object.assign(Error('Upstream body with sensitive data must not escape'),{upstreamStatus:403});
  if(route==='/wp/v2/users/me?context=edit'){if(beforeCommit)await beforeCommit();return {id:1,capabilities:{manage_options:true,edit_theme_options:true}};}
  if(route==='/ideapress/v1/connection/self')return {credential_uuid:candidate.credential_uuid,connection_id:candidate.connection_id,access:candidate.access};
  if(route==='/ideapress/v1/info')return {name:'Test site',site_url:site.url};
  if(route==='/ideapress/v1/connection/revoke')return {revoked};throw Error('Unexpected route '+route);
 };
 const manager=createSiteConnections({store,wp,publicUrl:'https://idea.example.com'});
 const prepare=async(actor='mcp/client',access='manage')=>{const r=await manager.start({site_url:'https://wordpress.example.com',access},actor),u=new URL(r.authorization_url);const bind={connection_id:r.connection_id,state:u.searchParams.get('state'),site_url:r.site_url,access};const permit=await manager.verifyBinding(bind);candidate={connection_id:r.connection_id,exchange_token:permit.exchange_token,site_url:r.site_url,access,username:'owner',password:'private-fixture-password',credential_uuid:randomUUID(),user_id:1};return {r,bind,candidate};};
 return {store,wp,calls,manager,prepare,setBroken:x=>broken=x,setRevoked:x=>revoked=x,setBeforeCommit:x=>beforeCommit=x};
}
test('one-click connection binds client/site/access, verifies actual REST identity and never exposes credentials',async t=>{
 const f=fixture(t),{r,bind,candidate}=await f.prepare();assert.equal(r.phase,'authorization');assert(f.calls[0].publicOnly);
 await assert.rejects(()=>f.manager.status(r.connection_id,'mcp/other'),/another client/);
 const row=f.store.db.prepare('SELECT * FROM connection_intents WHERE id=?').get(r.connection_id);assert(!JSON.stringify(row).includes(bind.state));
 const ready=await f.manager.complete(candidate);assert.equal(ready.status,'verified');assert(!JSON.stringify(ready).includes(candidate.password));assert.equal(f.store.site(ready.site_id).credential_uuid,candidate.credential_uuid);
 assert.equal(f.store.db.prepare('SELECT candidate_box FROM connection_intents WHERE id=?').get(r.connection_id).candidate_box,null);
 assert(!JSON.stringify(f.store.sites()).includes(candidate.password));
 await assert.rejects(()=>f.manager.complete(candidate));assert.equal((await f.manager.verifyBinding(bind)).ready,false);
 const again=await f.manager.start({site_url:r.site_url},'mcp/client');assert.equal(again.status,'already_connected');assert.equal(again.site_id,ready.site_id);assert(!again.authorization_url);
});
test('tampered binding, expired/cancelled intents and concurrent exchange replay cannot create sites',async t=>{
 const f=fixture(t),{r,bind,candidate}=await f.prepare();await assert.rejects(()=>f.manager.verifyBinding({...bind,access:'read'}));await assert.rejects(()=>f.manager.verifyBinding({...bind,state:'x'.repeat(43)}));
 f.store.db.prepare('UPDATE connection_intents SET expires=? WHERE id=?').run(Date.now()-1,r.connection_id);assert.equal((await f.manager.status(r.connection_id,'owner')).status,'expired');await assert.rejects(()=>f.manager.complete(candidate));assert.equal(f.store.sites().length,0);
 const next=await f.manager.start({site_url:r.site_url},'mcp/client');assert.notEqual(next.connection_id,r.connection_id);assert.equal((await f.store.connectionIntent(r.connection_id)).status,'expired','Old attempts remain available for audit and funnel counts');const cancelled=await f.manager.action(next.connection_id,'cancel','mcp/client');assert.equal(cancelled.status,'cancelled');
});
test('partial exchange keeps one encrypted credential and resume only repeats read-only verification',async t=>{
 const f=fixture(t),{r,candidate}=await f.prepare();f.setBroken(true);const partial=await f.manager.complete(candidate);assert.equal(partial.status,'partial');assert.equal(partial.error_code,'REST_BLOCKED');assert(!JSON.stringify(partial).includes('sensitive'));
 const row=f.store.db.prepare('SELECT candidate_box FROM connection_intents WHERE id=?').get(r.connection_id);assert(row.candidate_box&&!row.candidate_box.includes(candidate.password));
 await assert.rejects(()=>f.manager.complete(candidate));f.setBroken(false);assert.equal((await f.manager.action(r.connection_id,'resume')).status,'verified');assert(f.calls.filter(c=>c.route!=='/ideapress/v1/connect/info').every(c=>c.method==='GET'));
});
test('revocation reports actual remote result and local disconnect always removes credentials',async t=>{
 const f=fixture(t),{candidate}=await f.prepare(),ready=await f.manager.complete(candidate);const result=await f.manager.disconnect(ready.site_id);assert.equal(result.remote_revoked,true);assert.equal(f.store.sites().length,0);await assert.rejects(async()=>f.store.site(ready.site_id));
 const next=await f.prepare(),site=await f.manager.complete(next.candidate);f.setRevoked(false);const failed=await f.manager.disconnect(site.site_id);assert.equal(failed.remote_revoked,false);assert.equal(failed.revoke_application_password_in_wordpress,true);assert.equal(f.store.sites().length,0);
});
test('read-only consent blocks individual and batch proposals before any write',async t=>{
 const f=fixture(t),{candidate}=await f.prepare('mcp/client','read'),ready=await f.manager.complete(candidate),engine=createTools(f.store,f.wp,'https://idea.example.com');
 await assert.rejects(()=>engine.call('save_content',{site_id:ready.site_id,type:'posts',fields:{title:'Blocked'}}),/READ_ONLY/);
 await assert.rejects(()=>engine.call('batch_operations',{operations:[{tool:'moderate_comment',args:{site_id:ready.site_id,id:1,status:'approved'}}]}),/READ_ONLY/);assert.equal(f.store.operations().length,0);
});
test('connection metrics contain fixed events and aggregate outcomes, without URL state or credentials',async t=>{
 const f=fixture(t),{candidate,bind}=await f.prepare();await f.manager.complete(candidate);const metrics=await f.manager.metrics();assert(metrics.funnel.some(x=>x.event==='ready'));assert(!JSON.stringify(metrics).includes(candidate.password));assert(!JSON.stringify(metrics).includes(bind.state));assert(!JSON.stringify(metrics).includes(candidate.username));
});
test('invalidation during verification cannot atomically reconnect a cancelled intent',async t=>{
 const f=fixture(t),{r,candidate}=await f.prepare();f.setBeforeCommit(()=>f.store.invalidateConnections(r.site_url));const outcome=await f.manager.complete(candidate);assert.equal(outcome.status,'cancelled');assert.equal(f.store.sites().length,0);
});
test('a crashed verification can be reconciled after its bounded lease, without another credential exchange',async t=>{
 const f=fixture(t),{r,candidate}=await f.prepare();f.setBroken(true);await f.manager.complete(candidate);
 f.store.db.prepare("UPDATE connection_intents SET phase='verifying',updated=? WHERE id=?").run(Date.now()-121000,r.connection_id);
 f.setBroken(false);const result=await f.manager.action(r.connection_id,'resume');assert.equal(result.status,'verified');assert.equal(f.store.sites().length,1);assert(f.calls.every(c=>c.method==='GET'));
});
test('onboarding refuses private/insecure URL, credentials and owner allowlist bypass',()=>{
 for(const url of ['http://example.com','https://127.0.0.1','https://10.0.0.1','https://localhost','https://[::1]','https://example.local','https://user:pass@example.com'])assert.throws(()=>validateConnectionUrl(url));
 assert.throws(()=>validateConnectionUrl('https://unlisted.example.com',['example.com']));assert.equal(validateConnectionUrl('https://example.com/wp/',['example.com']),'https://example.com/wp');
});
test('owner routes enforce session/origin while backchannel rejects browser Origin and exchanges JSON once',async t=>{
 const f=fixture(t),server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));const base='http://127.0.0.1:'+server.address().port,engine=createTools(f.store,f.wp,base);
 server.on('request',createApp({config:{publicUrl:base,adminPassword:'owner-password-long',mcpToken:'t'.repeat(40),allowedHosts:[]},store:f.store,engine,wp:f.wp}));
 const api=(path,data,cookie,origin=base)=>fetch(base+path,{method:data?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(origin?{origin}:{}),...(data?{'content-type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
 assert.equal((await api('/api/connections',{site_url:'https://wordpress.example.com'})).status,401);const login=await api('/api/login',{password:'owner-password-long'}),cookie=login.headers.get('set-cookie').split(';')[0];
 const started=await api('/api/connections',{site_url:'https://wordpress.example.com'},cookie);assert.equal(started.status,200);const r=await started.json(),u=new URL(r.authorization_url),bind={connection_id:r.connection_id,state:u.searchParams.get('state'),site_url:r.site_url,access:'manage'};
 assert.equal((await api('/connect/verify',bind)).status,403);assert.equal((await api('/connect/verify',bind,null,null)).status,200);assert.equal((await(await api('/connect/verify',bind,null,null)).json()).ready,false);
 assert.equal((await api('/api/connections/'+r.connection_id)).status,401);
});

test('WordPress decline cancels only a bound pre-grant intent and never a running credential exchange',async t=>{
 const f=fixture(t);const r=await f.manager.start({site_url:'https://wordpress.example.com'},'mcp/client'),url=new URL(r.authorization_url);const binding={connection_id:r.connection_id,state:url.searchParams.get('state'),site_url:r.site_url,access:'manage'};
 const cancelled=await f.manager.cancelBinding(binding);assert.equal(cancelled.status,'cancelled');assert.equal(cancelled.credential_created,false);assert.equal((await f.manager.verifyBinding(binding)).ready,false);
 const next=await f.prepare();await assert.rejects(()=>f.manager.cancelBinding(next.bind),/مجوز/);assert.equal(f.store.sites().length,0);
});

test('concurrent starts reuse one live intent while preserving previous expired attempts',async t=>{
 const f=fixture(t);const results=await Promise.all(Array.from({length:4},()=>f.manager.start({site_url:'https://wordpress.example.com'},'mcp/client')));assert.equal(new Set(results.map(r=>r.connection_id)).size,1);
 assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM connection_intents').get().n,1);assert.equal(f.store.sites().length,0);
});

test('requesting a different scope never relabels an existing credential or mints a new one',async t=>{
 const f=fixture(t),{candidate}=await f.prepare('mcp/client','read');await f.manager.complete(candidate);const result=await f.manager.start({site_url:candidate.site_url,access:'manage'},'mcp/client');assert.equal(result.error_code,'ACCESS_CHANGE_REQUIRED');assert.equal(result.access,'read');assert.equal(f.store.sites().length,1);
});
