import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createStore} from '../server/store.js';
import {createTools} from '../server/tools.js';
import {approvalClass} from '../server/approval-policy.js';
function fixture(t){
 const dir=mkdtempSync(tmpdir()+'/idea-approval-'),store=createStore(dir,'a'.repeat(64));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
 const site=store.addSite({name:'Fixture',url:'https://example.com',username:'admin',password:'secret'}),actor='mcp/client-one',other='mcp/client-two',writes=[];
 let state={id:1,status:'draft',title:{raw:'Original'},content:{raw:'original'},hash:'a'.repeat(64)};
 let file='original';
 const wp=async(s,route,method='GET',body)=>{
  if(method==='GET'){if(route==='/ideapress/v1/draft')return {exists:true,slug:'fixture-draft'};if(route.startsWith('/ideapress/v1/file?'))return {path:'style.css',content:file,hash:'a'.repeat(64)};return structuredClone(state);}
  writes.push({route,body});if(route==='/ideapress/v1/file'){file=body.content;return {path:body.path};}return {id:1,...body};
 };
 const engine=createTools(store,wp,'https://idea.example');
 const content=(id=1,status)=>({site_id:site,type:'posts',...(id?{id}:{}),fields:{content:'new',...(status?{status}:{})}});
 const propose=async(name='save_content',args=content())=>engine.call(name,args,actor);
 const card=async op=>engine.call('review_operation',{operation_id:op.operation_id},actor);
 const decide=(op,ticket,extra={},who=actor)=>engine.call('decide_operation',{operation_id:op.operation_id,ticket,decision:'approve',...extra},who);
 return {store,site,actor,other,engine,writes,content,propose,card,decide,setState:s=>{state=s;},getFile:()=>file};
}
test('strict defaults preserve old permissions; balanced is site/client scoped and never publishes or activates',async t=>{
 const f=fixture(t);const p=await f.propose();assert.equal(p.status,'pending_approval');assert.equal(f.writes.length,0);
 await f.store.setApprovalPolicy(f.site,f.actor,'balanced',false);
 assert.equal((await f.propose()).status,'succeeded');assert.equal((await f.propose('save_content',f.content(0))).status,'succeeded');
 assert.equal((await f.propose('save_content',f.content(0,'publish'))).status,'pending_approval');
 f.setState({id:1,status:'publish'});assert.equal((await f.propose()).status,'pending_approval');
 assert.equal((await f.engine.call('save_content',f.content(),f.other)).status,'pending_approval');
 for(const name of ['activate_snippet','activate_wpcode'])assert.equal((await f.propose(name,{site_id:f.site,id:1,base_hash:'a'.repeat(64)})).status,'pending_approval');
 assert.equal(approvalClass({name:'write_rest_api'}, {},null).low,false);assert.equal(approvalClass({name:'run_ability'}, {},null).low,false);
 assert.equal(approvalClass({name:'deactivate_wpcode'},{id:1},{created_by_ideapress:false}).low,false);
 assert.equal(approvalClass({name:'save_snippet'},{id:1},{active:true}).low,false);
 assert.equal(approvalClass({name:'save_wpcode'},{id:1,type:'php'},{active:false,created_by_ideapress:false,code_type:'php'}).low,false);
});
test('chat card tickets are private, hashed, single use and connection bound; no model confirmation flag authorizes writes',async t=>{
 const f=fixture(t),p=await f.propose(),disabled=await f.card(p);assert(!disabled._meta.approval.ticket);
 await f.store.setApprovalPolicy(f.site,f.actor,'strict',true);await f.store.setApprovalPolicy(f.site,f.other,'strict',true);
 const c=await f.card(p),ticket=c._meta.approval.ticket;assert(ticket);assert(!JSON.stringify(c.content).includes(ticket));assert(!JSON.stringify(c.structuredContent).includes(ticket));
 assert(!f.store.db.prepare('SELECT * FROM approval_tickets').get().hash.includes(ticket));
 await assert.rejects(()=>f.decide(p,ticket,{},f.other),/wrong-connection/);
 await assert.rejects(()=>f.decide(p,'x'.repeat(43)),/ticket/);
 await assert.rejects(()=>f.engine.call('decide_operation',{operation_id:p.operation_id,ticket,decision:'approve',confirm:true},f.actor));
 const results=await Promise.allSettled([f.decide(p,ticket),f.decide(p,ticket)]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(f.writes.length,1);
 await assert.rejects(()=>f.decide(p,ticket));assert.equal(f.writes.length,1);
});
test('tickets expire and reject tampered operations; changing policy revokes cards and grants',async t=>{
 const f=fixture(t);await f.store.setApprovalPolicy(f.site,f.actor,'strict',true);
 let p=await f.propose(),c=await f.card(p);f.store.db.prepare('UPDATE approval_tickets SET expires=0').run();await assert.rejects(()=>f.decide(p,c._meta.approval.ticket),/ticket/);
 c=await f.card(p);f.store.db.prepare('UPDATE operations SET args=? WHERE id=?').run(JSON.stringify({...f.content(),fields:{content:'tampered'}}),p.operation_id);await assert.rejects(()=>f.decide(p,c._meta.approval.ticket),/ticket/);
 p=await f.propose();c=await f.card(p);await f.store.setApprovalPolicy(f.site,f.actor,'strict',true);await assert.rejects(()=>f.decide(p,c._meta.approval.ticket),/ticket/);
});
test('one human approval can authorize twenty edits of the exact resource/tool/status, bounded by TTL and revocation',async t=>{
 const f=fixture(t);f.setState({id:1,status:'publish',title:{raw:'Published'}});await f.store.setApprovalPolicy(f.site,f.actor,'strict',true);
 const p=await f.propose(),c=await f.card(p),r=await f.decide(p,c._meta.approval.ticket,{remember:true});assert(r.remembered);
 assert.equal((await f.propose('save_content',f.content(2))).status,'pending_approval');assert.equal((await f.propose('save_content',f.content(1,'private'))).status,'pending_approval');
 for(let i=0;i<20;i++)assert.equal((await f.propose()).status,'succeeded');assert.equal((await f.propose()).status,'pending_approval');
 const p2=await f.propose(),c2=await f.card(p2);await f.decide(p2,c2._meta.approval.ticket,{remember:true});f.store.db.prepare('UPDATE approval_grants SET expires=0').run();assert.equal((await f.propose()).status,'pending_approval');
 await f.store.setApprovalPolicy(f.site,f.actor,'strict',true);assert.equal((await f.propose()).status,'pending_approval');
 f.store.disconnect(f.site);f.store.addSite({name:'Fixture',url:'https://example.com',username:'admin',password:'new-secret'});assert.equal((await f.store.approvalPolicy(f.site,f.actor)).inline_enabled,0);
});
test('changed WordPress state and missing full-backup confirmation still block inline approval',async t=>{
 const f=fixture(t);await f.store.setApprovalPolicy(f.site,f.actor,'strict',true);let p=await f.propose(),c=await f.card(p);f.setState({id:1,status:'draft',content:{raw:'another editor'}});await assert.rejects(()=>f.decide(p,c._meta.approval.ticket),/changed since/);assert.equal(f.writes.length,0);
 p=await f.propose('activate_snippet',{site_id:f.site,id:1,base_hash:'a'.repeat(64)});c=await f.card(p);await assert.rejects(()=>f.decide(p,c._meta.approval.ticket),/backup/);assert.equal(f.writes.length,0);
 await f.decide(p,c._meta.approval.ticket,{backup_confirmed:true,remember:true});assert.equal((await f.propose('activate_snippet',{site_id:f.site,id:1,base_hash:'a'.repeat(64)})).status,'pending_approval');
});
test('balanced draft edits preserve an encrypted before-image and can be restored without touching live theme',async t=>{
 const f=fixture(t);await f.store.setApprovalPolicy(f.site,f.actor,'balanced',false);const p=await f.propose('write_file',{site_id:f.site,path:'style.css',base_hash:'a'.repeat(64),content:'changed'});assert.equal(p.status,'succeeded');assert.equal(f.getFile(),'changed');const before=f.store.before(p.operation_id);assert.equal(before.file.content,'original');assert(!f.store.db.prepare('SELECT before_data FROM operations WHERE id=?').get(p.operation_id).before_data.includes('original'));
 const restore=await f.propose('restore_file_change',{site_id:f.site,operation_id:p.operation_id,base_hash:'a'.repeat(64)});assert.equal(restore.status,'pending_approval');await f.engine.approve(restore.operation_id);assert.equal(f.getFile(),'original');
});
test('inline batch approval requires permission for every site, binds the complete plan and queues once',async t=>{
 const f=fixture(t),otherSite=f.store.addSite({name:'Other',url:'https://other.example',username:'owner',password:'other-secret'}),queued=[];
 const {createJobRunner}=await import('../server/jobs.js');const jobs=createJobRunner({store:f.store,engine:f.engine,queue:{send:async x=>queued.push(x)}});f.engine.attachJobs(jobs);
 const plan=await f.engine.call('batch_operations',{operations:[{tool:'moderate_comment',args:{site_id:f.site,id:1,status:'hold'}},{tool:'moderate_comment',args:{site_id:otherSite,id:2,status:'hold'}}]},f.actor);
 await f.store.setApprovalPolicy(f.site,f.actor,'strict',true);const review=()=>f.engine.call('review_operation',{job_id:plan.job_id},f.actor);assert(!(await review())._meta.approval.ticket);
 await f.store.setApprovalPolicy(otherSite,f.actor,'strict',true);let card=await review();assert(card._meta.approval.ticket);
 await f.store.setApprovalPolicy(otherSite,f.actor,'strict',false);await assert.rejects(()=>f.engine.call('decide_operation',{job_id:plan.job_id,ticket:card._meta.approval.ticket,decision:'approve',backup_confirmed:true},f.actor));
 await f.store.setApprovalPolicy(otherSite,f.actor,'strict',true);card=await review();const args={job_id:plan.job_id,ticket:card._meta.approval.ticket,decision:'approve'};await assert.rejects(()=>f.engine.call('decide_operation',args,f.actor),/backup/);
 const results=await Promise.allSettled([f.engine.call('decide_operation',{...args,backup_confirmed:true},f.actor),f.engine.call('decide_operation',{...args,backup_confirmed:true},f.actor)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(queued.length,1);assert.equal(f.writes.length,0);await jobs.step(plan.job_id);assert.equal(f.writes.length,1);
});
