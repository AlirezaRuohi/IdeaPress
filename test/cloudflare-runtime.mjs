import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash,randomUUID } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { unzipSync, strFromU8 } from 'fflate';
import { createD1Store } from '../cloudflare/store.js';

const base='https://ideapress.example';
const fixture=`import {createWorker} from ${JSON.stringify(resolve('cloudflare/worker.js'))};
const page={id:10,type:'page',title:{raw:'Fixture page'},content:{raw:'Body text',rendered:'<style>'+'.css{}'.repeat(20000)+'</style>'},excerpt:{raw:''},rank_math_head:'SEO'.repeat(10000)};
export default createWorker({wordpressFactory:()=>async(site,route,method='GET',body)=>{
 if(route.startsWith('/ideapress/v1/native-media')){
  if(method==='GET')return {protocol:1,post_id:route.includes('?')?10:null,previous_featured_media:15};
  if(body.post_id!==10||body.approved_previous!==15||body.mime_type!=='image/webp'||!body.base64.startsWith('UklGR'))throw Error('WordPress fixture received the wrong native file');
  return {status:'succeeded',media_id:983,source_url:'https://example.com/uploads/fixture.webp',mime_type:body.mime_type,
    size_bytes:body.size_bytes,width:body.width,height:body.height,sha256:body.sha256,post_id:body.post_id,
    featured_image_updated:true,previous_featured_media:15,verification_status:'verified',error_code:null,error_message:null};
 }
 if(route==='/ideapress/v1/media-upload')return body.base64.startsWith('iVBORw0KGgo')&&body.mime==='image/png'&&body.alt_text==='نمونه'?{id:2401,url:'https://example.com/wp-content/uploads/chat.png'}:{unexpected_upload:true};
 if(route==='/ideapress/v1/connect/info')return {protocol:1,site_url:site.url,application_passwords_available:true};
 if(route==='/wp/v2/users/me?context=edit')return {id:site.user_id||1,capabilities:{manage_options:true,edit_theme_options:true}};
 if(route==='/ideapress/v1/connection/self')return {credential_uuid:site.credential_uuid,connection_id:site.connection_id,access:site.access};
 if(route==='/ideapress/v1/connection/revoke')return {revoked:true};
 return method==='GET'?(route.startsWith('/wp/v2/pages/10?')?page:route.startsWith('/wp/v2/pages?')?[page]:route==='/ideapress/v1/inventory'?{wordpress:'6.9',plugins:[{id:'fixture/main.php',version:'1.0',active:true,update_version:'2.0'}],themes:[],core_updates:[]}:{name:'Fixture WordPress',bridge:'0.7.1',site_url:site.url,title:'Current title'}):{fixture:true,route,method,body};
}});`;
const bundled=await build({stdin:{contents:fixture,resolveDir:process.cwd(),sourcefile:'fixture-worker.js'},bundle:true,keepNames:true,format:'esm',platform:'browser',external:['node:*'],write:false});
const directory=mkdtempSync(join(tmpdir(),'ideapress-d1-'));
const secrets={ADMIN_PASSWORD:'test-cloudflare-owner-password',ENCRYPTION_KEY:'a'.repeat(64),MCP_TOKEN:'test-static-token-12345678901234567890',WP_ALLOWED_HOSTS:'example.com',PUBLIC_URL:base};
let mf;
const generated=readFileSync('test/fixtures/ai-media-1600x900.webp');
const storageHost='oaisdsorprfixture.blob.core.windows.net';
const sig='a'.repeat(43)+'=';
const signedBlob='https://'+storageHost+'/container/cover.webp?'+new URLSearchParams({
  sp:'r',sr:'b',sv:'2025-01-05',se:new Date(Date.now()+600000).toISOString(),sig,
});
let blobRequests=0;
const options={modules:true,script:bundled.outputFiles[0].text,compatibilityDate:'2026-07-01',compatibilityFlags:['nodejs_compat'],d1Databases:{DB:'ideapress-runtime-test'},d1Persist:directory,queueProducers:{JOBS:'ideapress-jobs'},queueConsumers:{'ideapress-jobs':{maxBatchSize:1,maxBatchTimeout:0,maxRetries:0}},bindings:secrets,outboundService:async request=>{
 const url=new URL(request.url);
 if(url.hostname===storageHost){
  blobRequests++;
  assert.equal(request.method,'GET');
  assert(!request.headers.has('authorization')&&!request.headers.has('cookie'));
  return new Response(generated,{headers:{'content-type':'application/octet-stream'}});
 }
 assert.equal(url.hostname,'files.oaiusercontent.com');
 if(url.pathname==='/generated')return Response.redirect(signedBlob,302);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=','base64');
 const bytes=url.pathname==='/large'?Buffer.concat([png,Buffer.alloc(1250000)]):png;
 return new Response(bytes,{headers:{'content-type':'image/png'}});
},serviceBindings:{ASSETS:async request=>new Response(readFileSync(new URL(request.url).pathname==='/LICENSE'?'LICENSE':'public/index.html'),{headers:{'content-type':'text/plain'}})}};
let checks=0;function check(value,message){assert(value,message);checks++;console.log('PASS:',message);}
const fetcher=(input,init)=>mf.dispatchFetch(typeof input==='string'?input:input instanceof URL?input.href:input.url,init);
const api=async(path,body,cookie,method=body===undefined?'GET':'POST')=>fetcher(base+path,{method,headers:{origin:base,...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
const clientHandles=[];
try{
 mf=new Miniflare(options);const db=await mf.getD1Database('DB');for(const migration of readdirSync('cloudflare/migrations').filter(x=>x.endsWith('.sql')).sort())await db.exec(readFileSync('cloudflare/migrations/'+migration,'utf8'));
 check((await api('/health')).status===200,'Real Workers runtime starts with D1 binding');
 check((await api('/api/sites')).status===401,'Owner API requires a session');
 check((await fetcher(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:secrets.ADMIN_PASSWORD})})).status===403,'CSRF origin enforced');
 const login=await api('/api/login',{password:secrets.ADMIN_PASSWORD});check(login.status===200,'Owner login succeeds');const cookie=login.headers.get('set-cookie').split(';')[0];check(login.headers.get('set-cookie').includes('Secure'),'HTTPS session cookie is Secure');
 const added=await api('/api/sites',{name:'WordPress test',url:'https://example.com',username:'owner',password:'fixture-application-password'},cookie);check(added.status===201,'Owner connects allowlisted WordPress via fixture transport');const site=(await added.json()).id;
 const d1store=createD1Store(db,secrets.ENCRYPTION_KEY),beforeOps=(await d1store.operations()).length;
 await assert.rejects(()=>d1store.proposeFleet([{site,tool:'update_core',args:{},beforeHash:null,before:null},{site:'missing-site',tool:'update_core',args:{},beforeHash:null,before:null}]));
 check((await d1store.operations()).length===beforeOps&&(await d1store.fleets()).length===0,'D1 atomically rolls back an invalid fleet with all child proposals');
 const encrypted=await db.prepare('SELECT secret FROM sites WHERE id=?').bind(site).first();check(!encrypted.secret.includes('fixture-application-password'),'D1 stores authenticated encrypted credentials');
 check(!(JSON.stringify(await(await api('/api/sites',undefined,cookie)).json()).includes('fixture-application-password')),'Public site list hides credentials');
 const denied=await api('/api/sites',{name:'Blocked',url:'https://blocked.example',username:'owner',password:'fixture-application-password'},cookie);check(denied.status>=400,'Non-allowlisted site rejected before transport');
 const connect=await api('/api/connections',{site_url:'https://example.com/second',access:'read'},cookie);check(connect.status===200,'D1 onboarding creates a site-specific intent through the owner API');const intent=await connect.json(),authUrl=new URL(intent.authorization_url);const binding={connection_id:intent.connection_id,state:authUrl.searchParams.get('state'),site_url:intent.site_url,access:'read'};
 check((await api('/connect/verify',binding)).status===403,'Browser Origin cannot consume the private backchannel exchange');
 const backchannel=(path,data)=>fetcher(base+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 const permit=await backchannel('/connect/verify',binding);check(permit.status===200,'Server-to-server binding claims one exchange token in D1');const exchange_token=(await permit.json()).exchange_token;
 check((await(await backchannel('/connect/verify',binding)).json()).ready===false,'Binding token issuance cannot be replayed');
 const payload={connection_id:intent.connection_id,exchange_token,site_url:intent.site_url,access:'read',username:'owner',password:'private-onboarding-fixture',credential_uuid:'11111111-1111-4111-8111-111111111111',user_id:1};
 const completed=await Promise.all([backchannel('/connect/complete',payload),backchannel('/connect/complete',payload)]);check(completed.filter(r=>r.status===200).length===1,'Concurrent duplicate exchange commits at most one site');const ready=await completed.find(r=>r.status===200).json();check(ready.status==='verified','D1 transaction finalizes actual mocked credential identity before reporting ready');
 check((await db.prepare('SELECT COUNT(*) AS n FROM sites WHERE url=?').bind(intent.site_url).first()).n===1,'No duplicate site after concurrent exchange');
 const record=await db.prepare('SELECT secret FROM sites WHERE id=?').bind(ready.site_id).first();check(!record.secret.includes(payload.password),'New D1 connection credentials are encrypted');
 check((await api('/api/tools/save_content',{site_id:ready.site_id,type:'posts',fields:{title:'Blocked'}},cookie)).status===403,'D1 read-only connection rejects writes before proposals');
 check(!(JSON.stringify(await(await api('/api/connections/'+intent.connection_id,undefined,cookie)).json()).includes(payload.password)),'Connection status never returns an exchanged credential');
 const disconnected=await api('/api/sites/'+ready.site_id,{},cookie,'DELETE');check((await disconnected.json()).remote_revoked===true,'Disconnect reports confirmed revocation and removes D1 credentials');
 const authorization=await(await api('/.well-known/oauth-authorization-server')).json();check(authorization.code_challenge_methods_supported.includes('S256'),'OAuth discovery advertises PKCE');
 const resource=await(await api('/.well-known/oauth-protected-resource/mcp')).json();check(resource.resource===base+'/mcp','Protected resource discovery matches endpoint');
 const authClients=[];
 for(const [name,redirect] of [['ChatGPT-style','https://chatgpt.com/connector_platform_oauth_redirect'],['Codex-style','http://127.0.0.1:9633/callback']]){
  const registered=await fetcher(authorization.registration_endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({client_name:name,redirect_uris:[redirect],token_endpoint_auth_method:'none'})});check(registered.status===201,name+' dynamic registration');const identity=await registered.json();authClients.push(identity);
  const verifier='v'.repeat(64),challenge=createHash('sha256').update(verifier).digest('base64url');const u=new URL(authorization.authorization_endpoint);u.search=new URLSearchParams({response_type:'code',client_id:identity.client_id,redirect_uri:redirect,code_challenge:challenge,code_challenge_method:'S256',scope:'wordpress',state:name,resource:base+'/mcp'});
  const started=await fetcher(u.href,{redirect:'manual'});check(started.status===302,name+' authorization redirect');const id=new URL(started.headers.get('location')).searchParams.get('consent');
  check((await api('/api/consent/'+id,{allow:true})).status===401,name+' cannot consent without owner session');
  const consent=await api('/api/consent/'+id,{allow:true},cookie);check(consent.status===200,name+' owner consent');const callback=new URL((await consent.json()).redirect);check(callback.searchParams.get('state')===name,name+' state preserved');
  const form={grant_type:'authorization_code',client_id:identity.client_id,code:callback.searchParams.get('code'),redirect_uri:redirect,resource:base+'/mcp'};
  const exchange=values=>fetcher(authorization.token_endpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(values)});
  check((await exchange({...form,code_verifier:'bad'})).status===400,name+' invalid PKCE rejected');
  const tokenResult=await exchange({...form,code_verifier:verifier});check(tokenResult.status===200,name+' code exchange');let tokens=await tokenResult.json();
  check((await exchange({...form,code_verifier:verifier})).status===400,name+' authorization code is single-use');
  const refresh=tokens.refresh_token;const refreshed=await exchange({grant_type:'refresh_token',client_id:identity.client_id,refresh_token:refresh,resource:base+'/mcp'});check(refreshed.status===200,name+' refresh rotates');tokens=await refreshed.json();
  check((await exchange({grant_type:'refresh_token',client_id:identity.client_id,refresh_token:refresh})).status===400,name+' refresh replay rejected');
  const client=new Client({name,version:'1.0.0'});clientHandles.push(client);await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{fetch:fetcher,requestInit:{headers:{authorization:'Bearer '+tokens.access_token}}}));check((await client.listTools()).tools.length===112,name+' discovers all 112 tools');
  check((await api('/api/operations/x/approve',{},undefined)).status===401,name+' bearer tools cannot approve owner operations');
 }
 check(JSON.stringify((await clientHandles[0].listTools()).tools)===JSON.stringify((await clientHandles[1].listTools()).tools),'Both clients share the same tool contract');
 const call=(client,name,args)=>client.callTool({name,arguments:args});
 const inlineProposal=JSON.parse((await call(clientHandles[0],'moderate_comment',{site_id:site,id:81,status:'hold'})).content[0].text);
 let inlineCard=await call(clientHandles[0],'review_operation',{operation_id:inlineProposal.operation_id});check(!inlineCard._meta.approval.ticket,'Legacy OAuth permission cannot approve inline before owner opt-in');
 const policyUrl='/api/approval-policies/'+site,actor='mcp/'+authClients[0].client_id;
 check((await api(policyUrl,{actor,mode:'balanced',inline_enabled:true},undefined,'PUT')).status===401,'Approval policy requires owner session');
 const savedPolicy=await api(policyUrl,{actor,mode:'balanced',inline_enabled:true},cookie,'PUT');check(savedPolicy.status===200,'Owner enables balanced policy and inline approval for one connection');
 inlineCard=await call(clientHandles[0],'review_operation',{operation_id:inlineProposal.operation_id});const privateTicket=inlineCard._meta.approval.ticket;check(privateTicket&&!JSON.stringify(inlineCard.content).includes(privateTicket)&&!JSON.stringify(inlineCard.structuredContent).includes(privateTicket),'MCP card ticket is private metadata, never model-visible result');
 const otherCard=await call(clientHandles[1],'review_operation',{operation_id:inlineProposal.operation_id});check(!otherCard._meta.approval.ticket,'Second OAuth client does not inherit interactive approval permission');
 const wrongDecision=await call(clientHandles[1],'decide_operation',{operation_id:inlineProposal.operation_id,ticket:privateTicket,decision:'approve'});check(wrongDecision.isError,'Wrong OAuth client cannot use a card ticket');
 const decision=await call(clientHandles[0],'decide_operation',{operation_id:inlineProposal.operation_id,ticket:privateTicket,decision:'approve'});check(!decision.isError&&JSON.parse(decision.content[0].text).status==='succeeded','Real MCP app-only decision consumes D1 ticket and executes proposal');
 check((await call(clientHandles[0],'decide_operation',{operation_id:inlineProposal.operation_id,ticket:privateTicket,decision:'approve'})).isError,'D1 prevents approval replay');
 const balancedResult=JSON.parse((await call(clientHandles[0],'moderate_comment',{site_id:site,id:82,status:'hold'})).content[0].text);check(balancedResult.status==='succeeded','Balanced low-risk operation executes through real workerd and D1');
 check(JSON.parse((await call(clientHandles[1],'moderate_comment',{site_id:site,id:83,status:'hold'})).content[0].text).status==='pending_approval','Other client remains strict');
 const listedTools=(await clientHandles[0].listTools()).tools;check(listedTools.find(x=>x.name==='decide_operation')._meta.ui.visibility.join()==='app','Decision tool advertised only to app-capable human UI');
 const mediaTool=listedTools.find(x=>x.name==='upload_chat_image');
 const fileSchema=mediaTool.inputSchema.properties.file;
 check(mediaTool._meta['openai/fileParams'].join()==='file'&&Object.keys(fileSchema.properties).length===4&&fileSchema.required.sort().join()==='download_url,file_id','MCP advertises the four-property native ChatGPT attachment schema');
 const nativeSchema=listedTools.find(x=>x.name==='upload_media_file');
 check(nativeSchema._meta['openai/fileParams'].join()==='file_ref','Native tool exposes official host file-object metadata');
 const webp=readFileSync('test/fixtures/ai-media-1600x900.webp'),request_id=randomUUID();
 const transfer={site_id:site,request_id},nativeClient=clientHandles[0];
 const started=await call(nativeClient,'init_media_upload',{...transfer,filename:'fixture.webp',mime_type:'image/webp',size_bytes:webp.length,
   sha256:createHash('sha256').update(webp).digest('hex'),post_id:10,set_as_featured:true,alt_text:'تصویر آزمایشی'});
 check(started.structuredContent.next_chunk===0,'Worker stages media through the authenticated MCP client');
 const sent=await call(nativeClient,'upload_media_chunk',{...transfer,chunk_index:0,content_base64:webp.toString('base64')});
 check(sent.structuredContent.next_chunk===1,'D1 stores a bounded encrypted media chunk');
 const pendingMedia=await call(nativeClient,'finalize_media_upload',transfer);
 const mediaId=pendingMedia.structuredContent.operation_id;
 check(pendingMedia.structuredContent.status==='pending_approval','Actual Worker also requires fresh human approval in Balanced mode');
 check((await call(clientHandles[1],'get_media_upload_status',transfer)).isError,'Another OAuth client cannot inspect the media transfer');
 const review=await call(nativeClient,'review_operation',{operation_id:mediaId});
 const preview=await fetcher(review._meta.approval.preview_url);
 check(preview.status===200&&Buffer.from(await preview.arrayBuffer()).equals(webp),'Private review preview returns exact validated unsent bytes');
 check((await fetcher(base+'/api/media-preview/'+mediaId)).status===404,'Public requests cannot retrieve private previews');
 const verified=await call(nativeClient,'decide_operation',{operation_id:mediaId,ticket:review._meta.approval.ticket,decision:'approve'});
 check(JSON.parse(verified.content[0].text).result.media_id===983,'Native media and featured assignment use the same human approval in workerd');
 check((await call(nativeClient,'get_media_upload_status',transfer)).structuredContent.verification_status==='verified','Media tool returns the real verification contract');
 check((await d1store.nativeMediaParts(mediaId)).length===0,'Encrypted staging chunks are removed on terminal outcome');
 const hostTransfer={site_id:site,request_id:randomUUID()};
 const attachedWebp=await call(nativeClient,'upload_media_file',{...hostTransfer,post_id:10,set_as_featured:true,
   sha256:createHash('sha256').update(generated).digest('hex'),size_bytes:generated.length,
   file_ref:{file_id:'file_chatgpt_generated',download_url:'https://files.oaiusercontent.com/generated',mime_type:'application/octet-stream',file_name:'generated.webp'}});
 const attached=attachedWebp.structuredContent;
 check(!attachedWebp.isError&&attached.status==='pending_approval'&&attached.mime_type==='image/webp'&&blobRequests===1,
   'Real Worker accepts host-generated WebP through the CDN-to-signed-blob handoff');
 check(!JSON.stringify(await d1store.operation(attached.operation_id)).includes(sig),'Signed URLs and transfer credentials are absent from the stored proposal');
 const photoCard=await call(nativeClient,'review_operation',{operation_id:attached.operation_id});
 const photoResult=await call(nativeClient,'decide_operation',{operation_id:attached.operation_id,ticket:photoCard._meta.approval.ticket,decision:'approve'});
 check(JSON.parse(photoResult.content[0].text).result.featured_image_updated===true,
   'Host file reference and featured-image assignment share one approval');
 check((await call(nativeClient,'get_media_upload_status',hostTransfer)).structuredContent.media_id===983,
   'Host file reference yields a verified media receipt through real MCP HTTP');
 const chatFile={site_id:site,file:{file_id:'file_fixture',download_url:'https://files.oaiusercontent.com/large?sig=fixture-private-link',file_name:'chat.png'},alt_text:'نمونه'};
 const firstImage=await call(clientHandles[0],'upload_chat_image',chatFile);
 const image=JSON.parse(firstImage.content[0].text);
 check(!firstImage.isError&&image.status==='pending_approval'&&!JSON.stringify(image).includes('fixture-private-link')&&image.proposed.mime==='image/png','Actual Worker receives native attachment and creates a sanitized proposal even with a balanced policy');
 const imageChunks=await db.prepare('SELECT ciphertext FROM chat_image_chunks WHERE image_id=?').bind(image.proposed.upload_id).all();
 check(imageChunks.results.length>1&&imageChunks.results.every(row=>!row.ciphertext.includes('iVBORw0KGgo')),'D1 persists encrypted chunks below the per-row size ceiling');
 const requestRows=await (await api('/api/requests',undefined,cookie)).json();
 const imageRow=requestRows.find(row=>row.id===image.operation_id);
 check(imageRow?.filename==='chat.png'&&imageRow.status==='pending'&&!Object.hasOwn(imageRow,'args')&&!JSON.stringify(requestRows).includes('fixture-private-link'),'Owner request inbox returns lightweight image metadata only');
 const imageCard=await call(clientHandles[0],'review_operation',{operation_id:image.operation_id});
 const approvedImage=await call(clientHandles[0],'decide_operation',{operation_id:image.operation_id,ticket:imageCard._meta.approval.ticket,decision:'approve'});
 check(!approvedImage.isError&&JSON.parse(approvedImage.content[0].text).result.id===2401,'Human approval transfers the exact staged image and returns the WordPress media ID');
 check((await db.prepare('SELECT COUNT(*) AS n FROM chat_image_chunks').first()).n===0,'Successful image transfer clears staged chunks');
 const repeatImage=await call(clientHandles[0],'decide_operation',{operation_id:image.operation_id,ticket:imageCard._meta.approval.ticket,decision:'approve'});
 check(repeatImage.isError,'Consumed image approval cannot upload the file twice');
 const discardedResult=await call(clientHandles[0],'upload_chat_image',{...chatFile,file:{...chatFile.file,download_url:'https://files.oaiusercontent.com/small?sig=temporary'}});
 const discarded=JSON.parse(discardedResult.content[0].text);
 check((await api('/api/operations/'+discarded.operation_id+'/decline',{},cookie)).status===200&&(await db.prepare('SELECT COUNT(*) AS n FROM chat_image_chunks').first()).n===0,'Declining the proposal in the owner panel discards the staged image');
 const blockedImage=await call(clientHandles[0],'upload_chat_image',{...chatFile,file:{...chatFile.file,download_url:'https://files.oaiusercontent.com.example.com/private'}});
 check(blockedImage.isError,'An untrusted attachment host is rejected before download');
 const resourceUri=listedTools.find(x=>x.name==='review_operation')._meta.ui.resourceUri;
 const ui=await clientHandles[0].readResource({uri:resourceUri});check(ui.contents[0].mimeType==='text/html;profile=mcp-app'&&ui.contents[0].text.includes('ui/initialize')&&ui.contents[0]._meta.ui.csp.connectDomains.length===0,'Approval resource and locked CSP work through actual MCP resources/read');
 const cardBatch=JSON.parse((await call(clientHandles[0],'batch_operations',{operations:[{tool:'moderate_comment',args:{site_id:site,id:84,status:'hold'}}]})).content[0].text);
 const batchCard=await call(clientHandles[0],'review_operation',{job_id:cardBatch.job_id});check(!!batchCard._meta.approval.ticket,'D1 issues private approval card for complete batch plan');
 const queuedBatch=await call(clientHandles[0],'decide_operation',{job_id:cardBatch.job_id,ticket:batchCard._meta.approval.ticket,decision:'approve',backup_confirmed:true});check(!queuedBatch.isError&&JSON.parse(queuedBatch.content[0].text).status==='queued','Human batch card authorizes actual Cloudflare Queue job');
 const bridgeMessages=[],uiNodes=new Map();
 runInNewContext(ui.contents[0].text.match(/<script>([\s\S]*?)<\/script>/)[1],{window:{parent:{postMessage:m=>bridgeMessages.push(m)},addEventListener:()=>{}},document:{getElementById:id=>{if(!uiNodes.has(id))uiNodes.set(id,{});return uiNodes.get(id);}},URL,setTimeout:()=>1,clearTimeout:()=>{}});
 check(bridgeMessages[0]?.method==='ui/initialize','Approval JavaScript executes after Workers keepNames bundling without outer helper dependencies');
 await api(policyUrl,{actor,mode:'strict',inline_enabled:false},cookie,'PUT');
 const compact=JSON.parse((await clientHandles[0].callTool({name:'list_content',arguments:{site_id:site,resource:'pages'}})).content[0].text);check(compact[0].id===10&&!compact[0].content&&JSON.stringify(compact).length<1000,'MCP collection defaults omit large rendered CSS and SEO fields in workerd');
 const rawPage=JSON.parse((await clientHandles[1].callTool({name:'get_content',arguments:{site_id:site,resource:'pages',id:10}})).content[0].text);check(rawPage.content.raw==='Body text'&&!rawPage.content.rendered,'MCP defaults return verified raw editable fields');
 const selectedPage=JSON.parse((await clientHandles[1].callTool({name:'get_content',arguments:{site_id:site,resource:'pages',id:10,fields:['content.rendered'],max_characters:500}})).content[0].text);check(selectedPage.content.rendered.length===500&&selectedPage._ideapress.partial,'MCP metadata accepts explicit field selection and marks partial text windows');
 const fleet=JSON.parse((await clientHandles[0].callTool({name:'fleet_updates',arguments:{targets:[{site_id:site,kind:'plugin',item:'fixture/main.php',target_version:'2.0'}]}})).content[0].text);
 check(fleet.status==='pending_approval'&&fleet.operation_ids.length===1,'MCP creates durable D1 fleet proposals without running updates');
 check((await api('/api/fleets')).status===401,'Fleet owner API requires a session');
 check((await api('/api/operations/'+fleet.operation_ids[0]+'/approve',{},cookie)).status>=400,'Fleet update cannot run without owner backup confirmation');
 check((await api('/api/operations/'+fleet.operation_ids[0]+'/approve',{backup_confirmed:true},cookie)).status===200,'Owner executes one fleet item after backup confirmation');
 const fleetResult=await(await api('/api/fleets/'+fleet.job_id,undefined,cookie)).json();check(fleetResult.status==='succeeded','D1 fleet aggregates the exact persisted child result');
 const proposal=JSON.parse((await clientHandles[0].callTool({name:'save_settings',arguments:{site_id:site,title:'Updated title'}})).content[0].text);check(proposal.status==='pending_approval','Writes create a pending proposal');
 const pending=JSON.parse((await clientHandles[1].callTool({name:'get_operation',arguments:{operation_id:proposal.operation_id}})).content[0].text);check(pending.status==='pending','Other client sees pending status');
 const both=await Promise.all([api('/api/operations/'+proposal.operation_id+'/approve',{},cookie),api('/api/operations/'+proposal.operation_id+'/approve',{},cookie)]);check(both.filter(r=>r.status===200).length===1,'Concurrent approvals execute only once');
 const finished=JSON.parse((await clientHandles[1].callTool({name:'get_operation',arguments:{operation_id:proposal.operation_id}})).content[0].text);check(finished.status==='succeeded'&&finished.result.fixture,'Approved write result is durable in D1');
 const visibleCatalog=JSON.parse((await clientHandles[0].callTool({name:'connection_status',arguments:{client_tool_count:111}})).content[0].text);check(!visibleCatalog.refresh_required&&visibleCatalog.app_only_tool_count===1&&visibleCatalog.catalog_contract_valid,'Model-visible count intentionally excludes app-only tool without false refresh warning');
 const catalog=JSON.parse((await clientHandles[1].callTool({name:'connection_status',arguments:{client_tool_count:28}})).content[0].text);check(catalog.tool_count===112&&catalog.refresh_required,'Actual MCP catalog detects stale 28-tool clients');
 const background=JSON.parse((await clientHandles[1].callTool({name:'batch_operations',arguments:{operations:[1,2].map(id=>({tool:'moderate_comment',args:{site_id:site,id,status:'hold'}}))}})).content[0].text);
 check((await api('/api/fleets/'+background.job_id+'/start',{backup_confirmed:true},cookie)).status===200,'Owner authorizes durable background batch with actual Queue binding');
 let job;for(let i=0;i<40;i++){job=await d1store.fleet(background.job_id);if(job.state==='completed')break;await new Promise(r=>setTimeout(r,100));}
 check(job.state==='completed','Real workerd Queue consumer completes batch after the originating HTTP request ends');
 check((await d1store.operation(background.operation_ids[1])).status==='succeeded','Queue persists each child result in D1');
 const summaries=await(await api('/api/fleets',undefined,cookie)).json();check(summaries.find(j=>j.id===background.job_id)?.progress.succeeded===2,'Owner job list aggregates actual per-item progress in one bounded D1 query');
 const upload=JSON.parse((await clientHandles[1].callTool({name:'request_upload',arguments:{site_id:site}})).content[0].text),uploadToken=new URL(upload.upload_url).searchParams.get('token');
 const device=await fetcher(base+'/api/uploads/'+upload.upload_id+'/file?token='+uploadToken,{method:'POST',headers:{origin:base,cookie,'content-type':'image/png','x-file-name':'fixture.png'},body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=','base64')});check(device.status===200,'Real Worker accepts owner-approved bounded raw image upload');
 check((await d1store.upload(upload.upload_id)).state==='succeeded','Upload metadata survives in D1 without storing binary bytes');
 const quota=await(await api('/api/quota',undefined,cookie)).json();check(quota.allocated.requests===80000&&quota.reference_limits.d1_reads===5000000&&quota.used_or_reserved.queue_ops>=6,'D1 quota exposes provider-aligned allocations and Queue reservations');
 const limits={requests:3,d1_reads:3,d1_writes:3,browser_ms:3,queue_ops:3,tools:3};const reservations=await Promise.all(Array.from({length:10},()=>d1store.quotaTake('2040-01-01',{requests:1},limits)));check(reservations.filter(Boolean).length===3,'Real D1 atomic quota reservation prevents concurrent overspend');
 const download=await api('/api/plugin/archive',undefined,cookie);check(download.status===200,'Owner downloads ChatGPT/Codex plugin on Worker');const contents=unzipSync(new Uint8Array(await download.arrayBuffer()));check(JSON.parse(strFromU8(contents['ideapress/mcp.json'])).mcpServers.ideapress.url===base+'/mcp','Plugin points to the Worker MCP endpoint');check(!Object.values(contents).some(v=>strFromU8(v).includes(secrets.ADMIN_PASSWORD)||strFromU8(v).includes(secrets.MCP_TOKEN)),'Plugin contains no owner or bearer secrets');
 await api('/api/clients/'+authClients[0].client_id,{},cookie,'DELETE');let revoked=false;try{await clientHandles[0].listTools();}catch{revoked=true;}check(revoked,'Revoked client loses access');check((await clientHandles[1].listTools()).tools.length===112,'Other client remains connected');
 for(const c of clientHandles)await c.close();clientHandles.length=0;
 await mf.dispose();mf=new Miniflare(options);check((await api('/api/sites',undefined,cookie)).status===200,'Sessions and sites survive Worker restart');check((await(await api('/api/operations/'+proposal.operation_id,undefined,cookie)).json()).status==='succeeded','Operation survives Worker restart');check((await(await api('/api/fleets/'+fleet.job_id,undefined,cookie)).json()).status==='succeeded','Fleet results survive Worker restart');
 const restartedDb=await mf.getD1Database('DB'),today=new Date().toISOString().slice(0,10);await restartedDb.prepare('UPDATE quota_usage SET requests=80000,d1_writes=80000 WHERE day=?').bind(today).run();
 check((await api('/api/quota',undefined,cookie)).status===200,'Quota remains inspectable when the application budget is exhausted');
 check((await api('/api/login',{password:secrets.ADMIN_PASSWORD})).status===200,'Owner can still sign in to inspect an exhausted budget');
 check((await api('/api/approval-policies/'+site,undefined,cookie)).status===200,'Owner can inspect automation policy at exhausted quota');
 check((await api('/api/approval-policies/'+site,{actor:'mcp/'+authClients[1].client_id,mode:'strict',inline_enabled:false},cookie,'PUT')).status===200,'Owner can revoke automation and inline approval at exhausted quota');
 const rawMcp=(name,args)=>fetcher(base+'/mcp',{method:'POST',headers:{authorization:'Bearer '+secrets.MCP_TOKEN,'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:111,method:'tools/call',params:{name,arguments:args}})});
 check((await rawMcp('get_quota',{})).status===200,'Authenticated MCP quota inspection remains available at the budget ceiling');
 check((await rawMcp('site_info',{site_id:site})).status===429,'Worker refuses further ordinary MCP requests at the configured resource ceiling');
 console.log('CLOUDFLARE_RUNTIME_PASSED:',checks,'assertions');
}finally{for(const c of clientHandles)await c.close();if(mf)await mf.dispose();rmSync(directory,{recursive:true,force:true});}
