import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../server/store.js';
import { createTools } from '../server/tools.js';
import { createApp } from '../server/app.js';
import { createOAuth } from '../server/oauth.js';
import { createHash } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { unzipSync, strFromU8 } from 'fflate';
async function fixture({externalOrigin}={}){
 const dir=mkdtempSync(join(tmpdir(),'ideapress-http-'));const store=createStore(dir,'c'.repeat(64));let app,writes=0;const server=createServer((req,res)=>app(req,res));await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 const config={publicUrl:externalOrigin||url,key:'c'.repeat(64),adminPassword:'owner-passphrase-123',mcpToken:'x'.repeat(40),allowedHosts:[],openaiKey:''};
 const wp=async(_site,_route,method='GET')=>{if(method!=='GET')writes++;return {name:'Test',bridge:'0.2.0'};};const engine=createTools(store,wp,url);app=createApp({config,store,engine,wp});
 return {url,store,config,engine,writes:()=>writes,request:(path,body,headers={})=>fetch(url+path,{method:body===undefined?'GET':'POST',headers:{host:new URL(config.publicUrl).host,...(body===undefined?{}:{'content-type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body)}),async cleanup(){await new Promise(r=>server.close(r));store.close();rmSync(dir,{recursive:true,force:true});}};
}
test('owner API uses sessions, HttpOnly cookies and Origin checks; MCP bearer cannot approve',async()=>{
 const f=await fixture();try{
  assert.equal((await f.request('/api/sites')).status,401);assert.equal((await f.request('/api/login',{password:f.config.adminPassword})).status,403);
  const login=await f.request('/api/login',{password:f.config.adminPassword},{origin:f.url});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];assert.match(login.headers.get('set-cookie'),/HttpOnly/);assert.match(login.headers.get('set-cookie'),/SameSite=Strict/);
  assert.equal((await f.request('/api/sites',undefined,{cookie})).status,200);
  assert.equal((await f.request('/api/operations/123/approve',{}, {origin:f.url,authorization:'Bearer '+f.config.mcpToken})).status,401);
  assert.equal((await f.request('/api/sites',{name:'Test',url:'http://localhost',username:'x',password:'password'},{origin:f.url,cookie})).status,500);
  assert.equal((await f.request('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'})).status,401);
  await f.request('/api/logout',{}, {origin:f.url,cookie});assert.equal((await f.request('/api/sites',undefined,{cookie})).status,401);
 }finally{await f.cleanup();}
});

test('authenticated owner exports a credential-free plugin for the configured HTTPS deployment',async()=>{
 const f=await fixture({externalOrigin:'https://ideapress.example'});try{
  // Emulate a TLS reverse proxy preserving the public Host header.
  const request=(path,body,headers={})=>new Promise((resolve,reject)=>{const req=httpRequest(f.url+path,{method:body===undefined?'GET':'POST',headers:{host:'ideapress.example','content-type':'application/json',...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{const h=new Headers();for(const [k,v] of Object.entries(res.headers))for(const value of Array.isArray(v)?v:[v])if(value!==undefined)h.append(k,value);resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:h}));});});req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));});
  assert.equal((await request('/api/plugin/archive')).status,401);
  const login=await request('/api/login',{password:f.config.adminPassword},{origin:f.config.publicUrl});const cookie=login.headers.get('set-cookie').split(';')[0];
  const response=await request('/api/plugin/archive',undefined,{cookie});assert.equal(response.status,200);assert.match(response.headers.get('content-disposition'),/ideapress-chatgpt-codex-0\.12\.1\.zip/);
  const files=unzipSync(new Uint8Array(await response.arrayBuffer()));const mcp=JSON.parse(strFromU8(files['ideapress/mcp.json']));assert.equal(mcp.mcpServers.ideapress.url,f.config.publicUrl+'/mcp');
  for(const content of Object.values(files)){const text=strFromU8(content);assert(!text.includes(f.config.adminPassword));assert(!text.includes(f.config.mcpToken));}
 }finally{await f.cleanup();}
});
test('real MCP client initializes, discovers tools, reads sites and creates pending proposals',async()=>{
 const f=await fixture();const client=new Client({name:'integration-test',version:'1.0.0'});try{
  const site=f.store.addSite({name:'Test',url:'https://example.com',username:'owner',password:'application-pass'});
  await client.connect(new StreamableHTTPClientTransport(new URL(f.url+'/mcp'),{requestInit:{headers:{authorization:'Bearer '+f.config.mcpToken}}}));
  const tools=await client.listTools();assert(tools.tools.length>=20);assert(!tools.tools.some(t=>/approve/.test(t.name)));
  const read=await client.callTool({name:'list_sites',arguments:{}});assert.match(read.content[0].text,/https:\/\/example.com/);assert(!read.content[0].text.includes('application-pass'));
  const proposal=await client.callTool({name:'create_draft',arguments:{site_id:site}});const data=JSON.parse(proposal.content[0].text);assert.equal(data.status,'pending_approval');assert.equal(f.writes(),0);
 }finally{await client.close();await f.cleanup();}
});
test('OAuth discovery, consent, PKCE, single-use codes, refresh rotation and revocation',async()=>{
 const f=await fixture();try{
  const metadata=await(await f.request('/.well-known/oauth-authorization-server')).json();assert.equal(metadata.issuer,f.url+'/');
  const provider=createOAuth(f.store,f.url);const client=await provider.clientsStore.registerClient({client_name:'Test client',redirect_uris:['https://client.example/callback'],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'});
  const verifier='v'.repeat(64),challenge=createHash('sha256').update(verifier).digest('base64url');let redirect;
  await provider.authorize(client,{codeChallenge:challenge,redirectUri:client.redirect_uris[0],state:'test-state',resource:new URL(f.url+'/mcp')},{redirect:value=>redirect=value});
  const pending=new URL(redirect).searchParams.get('consent');assert(pending);const callback=await provider.consent(pending,true);assert.equal(new URL(callback).searchParams.get('state'),'test-state');
  const code=new URL(callback).searchParams.get('code');await assert.rejects(()=>provider.exchangeAuthorizationCode(client,code,'wrong',client.redirect_uris[0]));
  const tokens=await provider.exchangeAuthorizationCode(client,code,verifier,client.redirect_uris[0]);await assert.rejects(()=>provider.exchangeAuthorizationCode(client,code,verifier,client.redirect_uris[0]));assert.equal((await provider.verifyAccessToken(tokens.access_token)).clientId,client.client_id);
  const rotated=await provider.exchangeRefreshToken(client,tokens.refresh_token);await assert.rejects(()=>provider.exchangeRefreshToken(client,tokens.refresh_token));await assert.rejects(()=>provider.verifyAccessToken(tokens.access_token));await provider.revokeToken(client,{token:rotated.access_token});await assert.rejects(()=>provider.verifyAccessToken(rotated.access_token));
  await assert.rejects(()=>provider.clientsStore.registerClient({redirect_uris:['javascript:alert(1)']}));
 }finally{await f.cleanup();}
});

test('two independent ChatGPT/Codex-style OAuth clients share tools and operation results without an AI API key',async()=>{
 const f=await fixture(),clients=[];
 try{
  const login=await f.request('/api/login',{password:f.config.adminPassword},{origin:f.url});const cookie=login.headers.get('set-cookie').split(';')[0];
  const metadata=await(await f.request('/.well-known/oauth-authorization-server')).json();
  const resource=await(await f.request('/.well-known/oauth-protected-resource/mcp')).json();assert.equal(resource.resource,f.url+'/mcp');
  const site=f.store.addSite({name:'Shared WordPress',url:'https://example.com',username:'owner',password:'application-password'});
  const registered=[];
  for(const [name,redirect] of [['chatgpt-style-client','https://client.example/chat/callback'],['codex-style-client','http://127.0.0.1:9876/callback']]){
    const registration=await fetch(metadata.registration_endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({client_name:name,redirect_uris:[redirect],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'})});assert.equal(registration.status,201);const identity=await registration.json();registered.push(identity);
    const verifier=(name+'v'.repeat(64)).slice(0,64),challenge=createHash('sha256').update(verifier).digest('base64url');
    const authorization=new URL(metadata.authorization_endpoint);authorization.search=new URLSearchParams({response_type:'code',client_id:identity.client_id,redirect_uri:redirect,code_challenge:challenge,code_challenge_method:'S256',scope:'wordpress',resource:f.url+'/mcp',state:name});
    const start=await fetch(authorization,{redirect:'manual'});assert.equal(start.status,302);const consent=new URL(start.headers.get('location'),f.url).searchParams.get('consent');assert(consent);
    const approved=await(await f.request('/api/consent/'+consent,{allow:true},{cookie,origin:f.url})).json();const callback=new URL(approved.redirect);assert.equal(callback.searchParams.get('state'),name);
    const bad=await fetch(metadata.token_endpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:identity.client_id,code:callback.searchParams.get('code'),code_verifier:'wrong-verifier',redirect_uri:redirect,resource:f.url+'/mcp'})});assert.equal(bad.status,400);
    const token=await fetch(metadata.token_endpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:identity.client_id,code:callback.searchParams.get('code'),code_verifier:verifier,redirect_uri:redirect,resource:f.url+'/mcp'})});let tokens=await token.json();assert.equal(token.status,200,JSON.stringify({error:tokens.error,error_description:tokens.error_description}));assert(tokens.refresh_token);const priorRefresh=tokens.refresh_token;
    const refreshed=await fetch(metadata.token_endpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:identity.client_id,refresh_token:priorRefresh,resource:f.url+'/mcp'})});assert.equal(refreshed.status,200);tokens=await refreshed.json();
    const replay=await fetch(metadata.token_endpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:identity.client_id,refresh_token:priorRefresh})});assert.equal(replay.status,400);
    const client=new Client({name,version:'1.0.0'});clients.push(client);await client.connect(new StreamableHTTPClientTransport(new URL(f.url+'/mcp'),{requestInit:{headers:{authorization:'Bearer '+tokens.access_token}}}));
  }
  assert.deepEqual((await clients[0].listTools()).tools,(await clients[1].listTools()).tools);
  assert.match((await clients[0].callTool({name:'list_sites',arguments:{}})).content[0].text,/Shared WordPress/);
  const proposal=JSON.parse((await clients[0].callTool({name:'create_draft',arguments:{site_id:site}})).content[0].text);assert.equal(f.writes(),0);
  const pending=JSON.parse((await clients[1].callTool({name:'get_operation',arguments:{operation_id:proposal.operation_id}})).content[0].text);assert.equal(pending.status,'pending');
  assert.equal((await f.request('/api/operations/'+proposal.operation_id+'/approve',{}, {cookie,origin:f.url})).status,200);assert.equal(f.writes(),1);
  const finished=JSON.parse((await clients[1].callTool({name:'get_operation',arguments:{operation_id:proposal.operation_id}})).content[0].text);assert.equal(finished.status,'succeeded');
  const revoked=await fetch(f.url+'/api/clients/'+registered[0].client_id,{method:'DELETE',headers:{cookie,origin:f.url}});assert.equal(revoked.status,200);await assert.rejects(()=>clients[0].listTools());assert((await clients[1].listTools()).tools.length>=20);
  assert.equal((await f.request('/api/plugin/archive')).status,401);
  assert.equal((await f.request('/api/plugin/archive',undefined,{cookie})).status,409);
 }finally{for(const c of clients)await c.close();await f.cleanup();}
});
