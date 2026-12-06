import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createStore } from '../server/store.js';
import { createTools } from '../server/tools.js';
import { createApp } from '../server/app.js';
import { createOAuth } from '../server/oauth.js';
import { assistant } from '../server/assistant.js';
import { configFromEnv } from '../server/config.js';
function fixture(){const dir=mkdtempSync(join(tmpdir(),'ideapress-features-'));const store=createStore(dir,'d'.repeat(64));const site=store.addSite({name:'Site',url:'https://example.com',username:'owner',password:'application-password'});return {dir,store,site,cleanup(){store.close();rmSync(dir,{recursive:true,force:true});}};}
test('term edits/deletes and revision restores require approval and reject stale data',async()=>{
 const f=fixture();const writes=[];let current={id:12,name:'Old',title:{raw:'Old'},content:{raw:'Before'},excerpt:{raw:''}};
 const revision={id:15,title:{raw:'Restored'},content:{raw:'Revision body'},excerpt:{raw:'Summary'}};
 const engine=createTools(f.store,async(_site,route,method='GET',body)=>{if(method==='GET')return structuredClone(route.includes('/revisions/')?revision:current);writes.push({route,method,body});return {ok:true};},'http://localhost:3100');
 try{
  const op=await engine.call('save_term',{site_id:f.site,taxonomy:'categories',id:12,name:'New',parent:0});assert.equal(writes.length,0);assert.equal(f.store.before(op.operation_id).name,'Old');await engine.approve(op.operation_id);assert.equal(writes[0].route,'/wp/v2/categories/12');assert.equal(writes[0].body.name,'New');
  const deletion=await engine.call('delete_term',{site_id:f.site,taxonomy:'tags',id:12});current.name='Other editor';await assert.rejects(()=>engine.approve(deletion.operation_id),/changed since/);assert.equal(writes.length,1);
  const restore=await engine.call('restore_revision',{site_id:f.site,type:'posts',id:12,revision_id:15});await engine.approve(restore.operation_id);assert.deepEqual(writes[1].body,{title:'Restored',content:'Revision body',excerpt:'Summary'});assert.equal(writes[1].body.status,undefined);
  assert(!JSON.stringify(f.store.operations()).includes('before_data'));
 }finally{f.cleanup();}
});
test('conversations are encrypted, retained across reopen, bound to sites and removed on disconnect',()=>{
 const f=fixture();try{
  const id=f.store.createConversation(f.site,'Title');const history=[{role:'user',content:'private-conversation-content'},{role:'assistant',content:'reply'}];f.store.saveConversation(id,history);assert.deepEqual(f.store.conversation(id).messages,history);assert.equal(f.store.conversations(f.site)[0].id,id);assert.equal(f.store.conversations().length,0);
  const db=f.store.db.prepare('SELECT body FROM conversations WHERE id=?').get(id);assert(!db.body.includes('private-conversation-content'));
  const reopened=createStore(f.dir,'d'.repeat(64));assert.deepEqual(reopened.conversation(id).messages,history);reopened.close();
  f.store.disconnect(f.site);assert.throws(()=>f.store.conversation(id));
 }finally{f.cleanup();}
});
test('assistant keeps trusted history, records tool proposals, blocks access to other sites and handles every tool call',async()=>{
 const f=fixture();const engine=createTools(f.store,async()=>({ok:true}),'http://localhost:3100');let count=0;const requests=[];
 const request=async(_url,options)=>{const body=JSON.parse(options.body);requests.push(body);count++;const reply=count===1?{role:'assistant',content:null,tool_calls:[{id:'one',type:'function',function:{name:'create_draft',arguments:JSON.stringify({site_id:f.site})}},{id:'two',type:'function',function:{name:'site_info',arguments:JSON.stringify({site_id:'11111111-1111-4111-8111-111111111111'})}}]}:{role:'assistant',content:'پیشنهاد ثبت شد.'};return Response.json({choices:[{message:reply}]});};
 try{
  const history=[{role:'user',content:'Previous question'},{role:'assistant',content:'Previous answer'}];const result=await assistant('Continue',f.site,engine,{openaiKey:'test',model:'test'},history,request);assert.equal(result.operations.length,1);assert.equal(f.store.operation(result.operations[0]).status,'pending');assert.equal(requests[0].messages[1].content,'Previous question');assert.match(requests[1].messages.find(m=>m.tool_call_id==='two').content,/Select this site/);assert.equal(result.messages.at(-1).content,'پیشنهاد ثبت شد.');assert(!result.messages.some(m=>m.role==='system'));
 }finally{f.cleanup();}
});
test('provider failure after a proposal preserves the outcome for the next turn',async()=>{
 const f=fixture();const engine=createTools(f.store,async()=>({ok:true}),'http://localhost:3100');let n=0;
 try{await assert.rejects(()=>assistant('Draft',f.site,engine,{openaiKey:'test',model:'test'},[],async()=>++n===1?Response.json({choices:[{message:{role:'assistant',content:null,tool_calls:[{id:'one',type:'function',function:{name:'create_draft',arguments:JSON.stringify({site_id:f.site})}}]}}]}):new Response('',{status:503})),error=>{assert.match(error.history.at(-1).content,/pending_approval/);assert.equal(f.store.operations().length,1);return true;});}finally{f.cleanup();}
});
test('dashboard API isolates chat sites, reuses saved history, exposes before snapshots and revokes clients',async()=>{
 const f=fixture();let app;const server=createServer((req,res)=>app(req,res));await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 const config={publicUrl:url,adminPassword:'owner-password-123',mcpToken:'x'.repeat(40),allowedHosts:[],openaiKey:'test'};
 const engine=createTools(f.store,async()=>({title:'Old'}),url);let seen;
 const chat=async(message,_site,_engine,_config,history)=>{seen=history;return {text:'Reply',operations:[],messages:[...history,{role:'user',content:message},{role:'assistant',content:'Reply'}]};};
 app=createApp({config,store:f.store,engine,wp:async()=>({}),chat});
 let cookie='';const request=(path,body,method=body===undefined?'GET':'POST',auth=true)=>fetch(url+'/api'+path,{method,headers:{origin:url,'content-type':'application/json',...(auth?{cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 try{
  const login=await request('/login',{password:config.adminPassword});cookie=login.headers.get('set-cookie').split(';')[0];
  const a=await(await request('/chat',{message:'First',site_id:f.site})).json();assert(a.conversation_id);const b=await request('/chat',{message:'Second',site_id:f.site,conversation_id:a.conversation_id});assert.equal(b.status,200);assert.equal(seen.length,2);
  assert.equal((await request('/chat',{message:'Wrong site',conversation_id:a.conversation_id})).status,409);
  const c=await(await request('/conversations/'+a.conversation_id)).json();assert.equal(c.messages.length,4);assert.equal(c.body,undefined);
  assert.equal((await request('/conversations',undefined,'GET',false)).status,401);
  const op=await engine.call('save_settings',{site_id:f.site,title:'New'});const detail=await(await request('/operations/'+op.operation_id)).json();assert.equal(detail.before.title,'Old');assert.equal(detail.before_data,undefined);
  const skill=await(await request('/skills',{name:'Guide',content:'One'})).json();assert.equal((await request('/skills/'+skill.id,{name:'Guide',content:'Two'},'PUT')).status,200);assert.equal(f.store.skills()[0].content,'Two');await request('/skills/'+skill.id,{},'DELETE');assert.equal(f.store.skills().length,0);
  const oauth=createOAuth(f.store,url),client=await oauth.clientsStore.registerClient({client_name:'Example',redirect_uris:['https://client.example/callback']});const pending=await request('/clients');assert.equal((await pending.json())[0].name,'Example');await request('/clients/'+client.client_id,{},'DELETE');assert.equal(await oauth.clientsStore.getClient(client.client_id),undefined);
  await request('/conversations/'+a.conversation_id,{},'DELETE');assert.equal(f.store.conversations(f.site).length,0);
 }finally{await new Promise(r=>server.close(r));f.cleanup();}
});
test('public origin configuration rejects non-HTTP loopback schemes',()=>{
 const env={ADMIN_PASSWORD:'a'.repeat(20),MCP_TOKEN:'b'.repeat(40),ENCRYPTION_KEY:'c'.repeat(64)};
 assert.throws(()=>configFromEnv({...env,PUBLIC_URL:'ftp://localhost'}));assert.equal(configFromEnv({...env,PUBLIC_URL:'http://localhost:3100'}).publicUrl,'http://localhost:3100');
});
test('disconnecting an OAuth client invalidates tokens, pending consent and unused codes',async()=>{
 const f=fixture();try{
  const oauth=createOAuth(f.store,'https://ideapress.example'),client=await oauth.clientsStore.registerClient({client_name:'Revocable',redirect_uris:['https://client.example/callback']});
  const verifier='v'.repeat(64);const {createHash}=await import('node:crypto');const challenge=createHash('sha256').update(verifier).digest('base64url');
  async function authorize(){let redirect;await oauth.authorize(client,{codeChallenge:challenge,redirectUri:client.redirect_uris[0],resource:new URL('https://ideapress.example/mcp')},{redirect:v=>redirect=v});return new URL(redirect).searchParams.get('consent');}
  const id=await authorize(),callback=await oauth.consent(id,true),code=new URL(callback).searchParams.get('code');const tokens=await oauth.exchangeAuthorizationCode(client,code,verifier,client.redirect_uris[0]);
  const pending=await authorize(),unused=new URL(await oauth.consent(await authorize(),true)).searchParams.get('code');
  oauth.disconnect(client.client_id);await assert.rejects(()=>oauth.verifyAccessToken(tokens.access_token));await assert.rejects(()=>oauth.exchangeRefreshToken(client,tokens.refresh_token));assert.throws(()=>oauth.pending(pending));await assert.rejects(()=>oauth.exchangeAuthorizationCode(client,unused,verifier,client.redirect_uris[0]));assert.equal(await oauth.clientsStore.getClient(client.client_id),undefined);
 }finally{f.cleanup();}
});
