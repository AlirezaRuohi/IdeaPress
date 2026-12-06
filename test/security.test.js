import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vault, normalizeSite, publicIP, equal } from '../server/security.js';
import { createStore } from '../server/store.js';
import { createTools } from '../server/tools.js';
const key='a'.repeat(64);
function fixture(){const dir=mkdtempSync(join(tmpdir(),'ideapress-'));const store=createStore(dir,key);const id=store.addSite({name:'Test',url:'https://example.com',username:'owner',password:'application-password'});return {dir,store,id,cleanup(){store.close();rmSync(dir,{recursive:true,force:true});}};}
test('authenticated encryption rejects tampering, wrong keys, and hides stored credentials',()=>{
 const v=vault(key),sealed=v.encrypt({secret:'password'});assert.deepEqual(v.decrypt(sealed),{secret:'password'});assert.throws(()=>vault('b'.repeat(64)).decrypt(sealed));const chunks=sealed.split('.');chunks[1]=Buffer.alloc(16).toString('base64');assert.throws(()=>v.decrypt(chunks.join('.')));
 const f=fixture();try{assert.equal(f.store.site(f.id).password,'application-password');assert(!readFileSync(join(f.dir,'ideapress.sqlite')).includes(Buffer.from('application-password')));assert(!JSON.stringify(f.store.sites()).includes('password'));}finally{f.cleanup();}
});
test('SSRF classification blocks private, loopback, mapped IPv4, link-local and reserved destinations',()=>{
 for(const value of ['127.0.0.1','10.1.2.3','172.16.0.1','192.168.1.1','169.254.169.254','0.0.0.0','::1','fc00::1','fe80::1','::ffff:127.0.0.1','224.0.0.1','192.0.2.1'])assert.equal(publicIP(value),false,value);
 assert.equal(publicIP('8.8.8.8'),true);assert.equal(publicIP('2606:4700:4700::1111'),true);
 for(const value of ['http://example.com','https://user:pass@example.com','https://example.com:8443','https://example.com?secret=1'])assert.throws(()=>normalizeSite(value));
 assert.equal(normalizeSite('https://example.com/blog/'),'https://example.com/blog');assert.throws(()=>normalizeSite('https://evil.com',['example.com']));assert(equal('a','a'));assert(!equal('a','ab'));
});
test('write proposals never execute remotely until owner approval; replay, stale snapshots and expiry refused',async()=>{
 const f=fixture();let writes=0,current={id:12,title:{raw:'old'}};
 const wp=async(_s,_r,method='GET',body)=>{if(method==='GET')return current;writes++;return body;};const engine=createTools(f.store,wp,'http://localhost:3100');
 try{
  const proposal=await engine.call('save_content',{site_id:f.id,type:'posts',id:12,fields:{title:'new'}});assert.equal(writes,0);assert.equal(proposal.status,'pending_approval');await engine.approve(proposal.operation_id);assert.equal(writes,1);await assert.rejects(()=>engine.approve(proposal.operation_id));assert.equal(writes,1);
  const stale=await engine.call('save_content',{site_id:f.id,type:'posts',id:12,fields:{title:'another'}});current.title.raw='changed outside';await assert.rejects(()=>engine.approve(stale.operation_id),/changed since/);assert.equal(writes,1);
  const expired=await engine.call('trash_content',{site_id:f.id,type:'posts',id:12});f.store.db.prepare('UPDATE operations SET created=0 WHERE id=?').run(expired.operation_id);await assert.rejects(()=>engine.approve(expired.operation_id),/expired/);assert.equal(writes,1);
  await assert.rejects(()=>engine.call('save_content',{site_id:f.id,type:'posts',fields:{role:'administrator'}}));assert(!engine.tools.has('approve_operation'));assert(!engine.tools.has('run_sql'));
 }finally{f.cleanup();}
});
test('theme publish ignores rotating preview URLs but requires backup and stable file fingerprint',async()=>{
 const f=fixture();let fingerprint='a',writes=0;const wp=async(_s,_r,method='GET')=>{if(method==='POST'){writes++;return {ok:true};}return {exists:true,slug:'draft',source:'active',fingerprint,preview_url:Math.random().toString()};};const engine=createTools(f.store,wp,'http://localhost:3100');
 try{const op=await engine.call('publish_theme',{site_id:f.id});await assert.rejects(()=>engine.approve(op.operation_id),/backup/);assert.equal(f.store.operation(op.operation_id).status,'pending');await engine.approve(op.operation_id,true);assert.equal(writes,1);const stale=await engine.call('publish_theme',{site_id:f.id});fingerprint='b';await assert.rejects(()=>engine.approve(stale.operation_id,true),/changed since/);assert.equal(writes,1);}finally{f.cleanup();}
});
test('uncertain network writes are recorded as failed and never automatically replayed',async()=>{
 const f=fixture();let writes=0;const engine=createTools(f.store,async()=>{writes++;throw Error('connection reset');},'http://localhost:3100');
 try{const op=await engine.call('create_draft',{site_id:f.id});await assert.rejects(()=>engine.approve(op.operation_id),/connection reset/);await assert.rejects(()=>engine.approve(op.operation_id));assert.equal(writes,1);assert.match(f.store.operation(op.operation_id).result,/verify_before_retry/);}finally{f.cleanup();}
});
