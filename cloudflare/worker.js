import {isTrustedMediaActor} from '../server/native-media.js';
import {validateConnectionUrl} from '../server/site-connections.js';
import {policyInput} from '../server/approval-policy.js';
import { z } from 'zod';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createMcp } from '../server/mcp.js';
import { createTools } from '../server/tools.js';
import { equal } from '../server/crypto.js';
import { pluginArchive, pluginVersion } from '../server/plugin-content.js';
import { createD1Store } from './store.js';
import { createWorkerOAuth, OAuthError } from './oauth.js';
import { createWorkerWordPress, readBounded, validateWorkerSite } from './wordpress.js';
import { normalizeSite } from '../server/urls.js';
import {createQuota} from '../server/quota.js';
import {createJobRunner} from '../server/jobs.js';
import {readUpload} from '../server/uploads.js';

const json=(value,status=200,headers={})=>Response.json(value,{status,headers});
const error=(message,status)=>Object.assign(new Error(message),{status});
function configuration(env,request,workspace){
 const origin=(workspace?.base||env.PUBLIC_URL||new URL(request.url).origin).replace(/\/$/,'');const u=new URL(origin);
 if((!workspace&&u.pathname!=='/')||u.search||u.hash||u.username||u.password||!(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))))throw error('Invalid PUBLIC_URL',503);
 if((!workspace&&(!env.ADMIN_PASSWORD||env.ADMIN_PASSWORD.length<16))||!/^([a-f0-9]{64})$/i.test(env.ENCRYPTION_KEY||''))throw error('Configure ADMIN_PASSWORD and ENCRYPTION_KEY as Worker secrets.',503);
 if(!env.DB)throw error('Bind the D1 database as DB and apply migrations.',503);
 return {origin,httpOrigin:u.origin,allowAnyHost:!!workspace&&!String(env.WP_ALLOWED_HOSTS||'').trim(),allowedHosts:(env.WP_ALLOWED_HOSTS||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean)};
}
const cookie=request=>(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('ideapress_session='))?.slice(18);
const cookieHeader=(value,origin,age=28800)=>`ideapress_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${origin.startsWith('https:')?'; Secure':''}`;
async function body(request,format='json'){
 const text=await readBounded(request,1024*1024);
 try{return format==='form'?Object.fromEntries(new URLSearchParams(text)):JSON.parse(text||'{}');}catch{throw error('Invalid request body',400);}
}
function decorate(response,origin,isOAuth){
 const h=new Headers(response.headers);h.set('cache-control','no-store');h.set('referrer-policy','no-referrer');h.set('x-content-type-options','nosniff');h.set('x-frame-options','DENY');
 h.set('content-security-policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
 if(origin.startsWith('https:'))h.set('strict-transport-security','max-age=31536000');
 if(isOAuth){h.set('access-control-allow-origin','*');h.set('access-control-allow-methods','GET, POST, OPTIONS');h.set('access-control-allow-headers','Content-Type');}
 return new Response(response.body,{status:response.status,headers:h});
}

// Dependency overrides are used by tests; production exports only the default Worker.
export function createWorker({wordpressFactory=createWorkerWordPress}={}){
 const runtimes=new WeakMap();
 function getRuntime(env,config){let runtime=runtimes.get(env.DB);if(!runtime||runtime.origin!==config.origin||runtime.key!==env.ENCRYPTION_KEY||runtime.hosts!==(env.WP_ALLOWED_HOSTS||'')){
  const store=createD1Store(env.DB,env.ENCRYPTION_KEY),wp=wordpressFactory(config.allowedHosts,{allowAnyHost:config.allowAnyHost}),oauth=createWorkerOAuth(store,config.origin),quota=createQuota(store,env);
  const engine=createTools(store,wp,config.origin,{pagespeedKey:env.PAGESPEED_API_KEY,browserBinding:env.BROWSER,cloudflareAccountId:env.BROWSER_ACCOUNT_ID,browserToken:env.BROWSER_API_TOKEN,unsplashKey:env.UNSPLASH_ACCESS_KEY},{quota,jobs:!!env.JOBS,connections:()=>oauth.connections(),trustedMediaActor:actor=>isTrustedMediaActor(actor,oauth.getClient),validateConnectionUrl:url=>{const hosts=config.allowAnyHost?[]:config.allowedHosts;validateConnectionUrl(url,hosts);return normalizeSite(url,hosts);}});
  runtime={store,wp,oauth,quota,engine,jobs:createJobRunner({store,engine,quota,queue:env.JOBS}),origin:config.origin,key:env.ENCRYPTION_KEY,hosts:env.WP_ALLOWED_HOSTS||''};engine.attachJobs(runtime.jobs);runtimes.set(env.DB,runtime);
 }return runtime;}
 return {
 async fetch(request,env,ctx,workspace){
  const url=new URL(request.url),path=url.pathname,method=request.method,isOAuth=['/register','/token','/revoke'].includes(path)||path.startsWith('/.well-known/');let origin=url.origin;
  try{
   const config=configuration(env,request,workspace);origin=config.origin;
   if(url.origin!==config.httpOrigin)throw error('Invalid request origin/host',400);
   const runtime=getRuntime(env,config),{store,wp,oauth,quota,jobs}=runtime,tools=()=>runtime.engine;
   let response;
   const ip=request.headers.get('cf-connecting-ip')||'local';
   const inspectable=/^\/api\/approval-policies\/[^/]+$/.test(path)||path==='/api/login'||path==='/api/logout'||path==='/revoke'||method==='DELETE'&&/^\/api\/(sites|clients)\//.test(path)||method==='GET'&&['/api/session','/api/quota','/api/profile','/api/catalog','/api/fleets','/api/requests','/api/operations','/api/sites','/api/clients'].includes(path)||/^\/api\/fleets\/[^/]+(?:\/(?:pause|cancel|resume))?$/.test(path)||method==='GET'&&/^\/api\/(uploads|operations)\/[^/]+$/.test(path);
   if(path!=='/mcp'&&!inspectable&&(path.startsWith('/api/')||['/register','/token','/authorize','/revoke'].includes(path)))await quota.request();
   if(['/mcp','/register','/token','/revoke','/authorize'].includes(path)||path.startsWith('/api/')||path.startsWith('/connect/'))if(!await store.rate('requests:'+ip,120,60000))throw error('Too many requests. Try again shortly.',429);
   if(method==='OPTIONS'&&isOAuth)response=new Response(null,{status:204});
   else if(method==='GET'&&path==='/health')response=json({ok:true,version:pluginVersion,runtime:'cloudflare-workers-d1',tool_count:tools().tools.size});
   else if(method==='GET'&&path==='/.well-known/oauth-authorization-server')response=json(oauth.metadata());
   else if(method==='GET'&&(path==='/.well-known/oauth-protected-resource/mcp'||path==='/.well-known/oauth-protected-resource'))response=json(oauth.resourceMetadata());
   else if(path==='/register'&&method==='POST'){
    if(!await store.rate('registration:'+ip,20,3600000))throw error('Registration limit reached',429);
    response=json(await oauth.register(await body(request)),201);
   }
   else if(path==='/authorize'&&['GET','POST'].includes(method)){response=Response.redirect(await oauth.authorize(method==='GET'?Object.fromEntries(url.searchParams):await body(request,'form')),302);}
   else if(path==='/token'&&method==='POST')response=json(await oauth.exchange(await body(request,'form')));
   else if(path==='/revoke'&&method==='POST'){await oauth.revoke(await body(request,'form'));response=json({});}
   else if(path==='/mcp'){
    if(request.headers.get('origin')&&request.headers.get('origin')!==config.httpOrigin)throw error('Invalid MCP origin',403);
    const auth=request.headers.get('authorization')||'',raw=auth.startsWith('Bearer ')?auth.slice(7):'';
    let actor='mcp/static-token';try{if(!raw)throw new Error();if(!env.MCP_TOKEN||!equal(raw,env.MCP_TOKEN))actor='mcp/'+await oauth.verify(raw);}
    catch{return decorate(json({error:'Authentication required'},401,{'www-authenticate':`Bearer resource_metadata="${config.httpOrigin}/.well-known/oauth-protected-resource${workspace?.path||''}/mcp"`}),origin,false);}
    if(method!=='POST')response=new Response(null,{status:405,headers:{allow:'POST'}});
    else{
     if(Number(request.headers.get('content-length'))>1024*1024)throw error('Request body too large',413);
     const parsed=await body(request);if(!['initialize','notifications/initialized','tools/list'].includes(parsed.method)&&!(parsed.method==='tools/call'&&['get_quota','get_profile','connection_status','job_status','fleet_status','pause_job','cancel_job','get_operation','check_upload'].includes(parsed.params?.name)))await quota.request();const server=createMcp(tools(),actor),transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
     await server.connect(transport);
     try{
      const result=await transport.handleRequest(new Request(request.url,{method:'POST',headers:request.headers,body:JSON.stringify(parsed)}));
      const buffered=await result.arrayBuffer();response=new Response([204,304].includes(result.status)?null:buffered,{status:result.status,headers:result.headers});
     }finally{await server.close();}
    }
   }
   else if(['/connect/verify','/connect/complete','/connect/cancel'].includes(path)&&method==='POST'){
    if(request.headers.has('origin')||!request.headers.get('content-type')?.startsWith('application/json'))throw error('Server-to-server JSON required',403);
    response=json(await tools().siteConnections[{'/connect/verify':'verifyBinding','/connect/cancel':'cancelBinding','/connect/complete':'complete'}[path]](await body(request)));
   }
   else if(/^\/api\/media-preview\/[0-9a-f-]+$/i.test(path)&&method==='GET'){
    const {bytes,mime}=await tools().mediaPreview(path.split('/').at(-1),url.searchParams.get('preview'),(workspace ? workspace.owner : await store.validSession(cookie(request))));
    response=new Response(bytes,{headers:{'content-type':mime}});
   }
   else if(path.startsWith('/api/')){
    if(!['GET','HEAD','OPTIONS'].includes(method)&&request.headers.get('origin')!==config.httpOrigin)throw error('Invalid request origin',403);
    if(!workspace&&path==='/api/login'&&method==='POST'){
     if(!await store.rate('login:'+ip,10,900000))throw error('Too many login attempts',429);
     const a=z.object({password:z.string()}).parse(await body(request));if(!equal(a.password,env.ADMIN_PASSWORD))throw error('رمز ورود نادرست است.',401);
     response=json({ok:true},200,{'set-cookie':cookieHeader(await store.session(),origin)});
    }else{
     const raw=cookie(request);if(!(workspace ? workspace.owner : await store.validSession(raw)))throw error('لطفاً وارد شوید.',401);
     if(path==='/api/session'&&method==='GET')response=json({ok:true,ai:false,mcp_url:origin+'/mcp',plugin_export_ready:origin.startsWith('https:'),...(workspace?{managed:true}:{})});
     else if(!workspace&&path==='/api/logout'&&method==='POST'){await store.logout(raw);response=json({ok:true},200,{'set-cookie':cookieHeader('',origin,0)});}
     else if(path==='/api/connections'&&method==='POST')response=json(await tools().siteConnections.start(await body(request)));
     else if(path==='/api/connection-metrics'&&method==='GET')response=json(await tools().siteConnections.metrics());
     else if(/^\/api\/connections\/[^/]+$/.test(path)&&method==='GET')response=json(await tools().siteConnections.status(path.split('/').at(-1)));
     else if(/^\/api\/connections\/[^/]+\/(check|resume|cancel)$/.test(path)&&method==='POST')response=json(await tools().siteConnections.action(path.split('/')[3],path.split('/').at(-1)));
     else if(path==='/api/sites'&&method==='GET')response=json(await store.sites());
     else if(path==='/api/sites'&&method==='POST'){
      const a=z.object({name:z.string().min(1).max(200),url:z.string().url(),username:z.string().min(1).max(200),password:z.string().min(8).max(500)}).strict().parse(await body(request));a.url=validateWorkerSite(a.url,config.allowedHosts,{allowAnyHost:config.allowAnyHost});
      await wp(a,'/wp/v2/users/me?context=edit');const info=await wp(a,'/ideapress/v1/info');const id=await store.addSite(a);await store.audit(id,'connect','succeeded');response=json({id,info},201);
     }
     else if(/^\/api\/sites\/[^/]+$/.test(path)&&method==='DELETE'){const id=path.split('/').at(-1);response=json(await tools().siteConnections.disconnect(id));}
     else if(/^\/api\/approval-policies\/[^/]+$/.test(path)&&method==='GET'){const site=path.split('/').at(-1);await store.site(site);response=json(await store.approvalPolicies(site));}
     else if(/^\/api\/approval-policies\/[^/]+$/.test(path)&&method==='PUT'){const site=path.split('/').at(-1);await store.site(site);const a=policyInput.parse(await body(request));response=json(await store.setApprovalPolicy(site,a.actor,a.mode,a.inline_enabled));await store.audit(site,'approval_policy','changed',JSON.stringify(a));}
     else if(path==='/api/tools'&&method==='GET')response=json([...tools().tools.values()].map(t=>({name:t.name,description:t.description,readOnly:t.readOnly})));
     else if(path==='/api/quota'&&method==='GET')response=json(await quota.status());
     else if(path==='/api/profile'&&method==='GET')response=json(await tools().call('get_profile',{}));
     else if(path==='/api/catalog'&&method==='GET')response=json(await tools().call('connection_status',{}));
     else if(/^\/api\/uploads\/[^/]+$/.test(path)&&method==='GET')response=json(await tools().call('check_upload',{upload_id:path.split('/').at(-1)}));
     else if(/^\/api\/uploads\/[^/]+\/file$/.test(path)&&method==='POST')response=json(await tools().upload(path.split('/')[3],url.searchParams.get('token'),{bytes:await readUpload(request),mime:request.headers.get('content-type'),name:decodeURIComponent(request.headers.get('x-file-name')||''),alt:decodeURIComponent(request.headers.get('x-alt-text')||'')}));
     else if(/^\/api\/tools\/[^/]+$/.test(path)&&method==='POST')response=json(await tools().call(path.split('/').at(-1),await body(request)));
     else if(path==='/api/requests'&&method==='GET')response=json(await store.requestSummaries());
     else if(path==='/api/operations'&&method==='GET')response=json(await store.operations());
     else if(path==='/api/fleets'&&method==='GET')response=json(await store.jobSummaries());
     else if(/^\/api\/fleets\/[^/]+$/.test(path)&&method==='GET')response=json(await tools().jobStatus(path.split('/').at(-1)));
     else if(/^\/api\/fleets\/[^/]+\/(start|resume|pause|cancel)$/.test(path)&&method==='POST'){const action=path.split('/').at(-1),id=path.split('/')[3];response=json(['start','resume'].includes(action)?await jobs.start(id,await body(request)):await jobs.control(id,action));}
     else if(/^\/api\/operations\/[^/]+$/.test(path)&&method==='GET'){const id=path.split('/').at(-1);response=json(await tools().inspectOperation(id));}
     else if(/^\/api\/operations\/[^/]+\/approve$/.test(path)&&method==='POST'){const a=await body(request);response=json(await tools().approve(path.split('/')[3],a.backup_confirmed===true));}
     else if(/^\/api\/operations\/[^/]+\/decline$/.test(path)&&method==='POST'){if(!await tools().declineOperation(path.split('/')[3]))throw error('Already handled',409);response=json({ok:true});}
     else if(path==='/api/audit'&&method==='GET')response=json(await store.logs());
     else if(path==='/api/skills'&&method==='GET')response=json(await store.skills());
     else if(path==='/api/skills'&&method==='POST'){const a=z.object({name:z.string().min(1).max(100),content:z.string().min(1).max(20000)}).strict().parse(await body(request));response=json({id:await store.saveSkill(a.name,a.content)},201);}
     else if(/^\/api\/skills\/[^/]+$/.test(path)&&method==='PUT'){const a=z.object({name:z.string().min(1).max(100),content:z.string().min(1).max(20000)}).strict().parse(await body(request));response=json({ok:true},await store.updateSkill(path.split('/').at(-1),a.name,a.content)?200:404);}
     else if(/^\/api\/skills\/[^/]+$/.test(path)&&method==='DELETE')response=json({ok:true},await store.deleteSkill(path.split('/').at(-1))?200:404);
     else if(path==='/api/clients'&&method==='GET')response=json(await oauth.connections());
     else if(/^\/api\/clients\/[^/]+$/.test(path)&&method==='DELETE'){await oauth.disconnect(path.split('/').at(-1));response=json({ok:true});}
     else if(/^\/api\/consent\/[^/]+$/.test(path)&&method==='GET'){const p=await oauth.pending(path.split('/').at(-1)),c=await oauth.getClient(p.client);response=json({name:c?.client_name||'MCP client',redirect:p.redirect,scope:'خواندن سایت‌ها و پیشنهاد تغییرات؛ اجرا به تأیید جداگانه نیاز دارد.'});}
     else if(/^\/api\/consent\/[^/]+$/.test(path)&&method==='POST')response=json({redirect:await oauth.consent(path.split('/').at(-1),(await body(request)).allow===true)});
     else if(path==='/api/plugin/archive'&&method==='GET'){
      const license=await env.ASSETS.fetch(new Request(config.httpOrigin+'/LICENSE'));if(!license.ok)throw error('Plugin license asset missing',500);
      response=new Response(pluginArchive(origin,await license.text(),url.searchParams.get('lang')),{headers:{'content-type':'application/zip','content-disposition':`attachment; filename="ideapress-chatgpt-codex-${pluginVersion}.zip"`}});
     }
     else response=json({error:'Not found'},404);
    }
   }
   else if(['GET','HEAD'].includes(method)&&env.ASSETS)response=await env.ASSETS.fetch(request);
   else response=json({error:'Not found'},404);
   return decorate(response,origin,isOAuth);
  }catch(e){const status=e instanceof z.ZodError?400:(e.status>=400&&e.status<600?e.status:500);return decorate(json(e instanceof OAuthError?{error:e.code,error_description:e.message}:{error:e instanceof z.ZodError?'ورودی نامعتبر است.':(path.startsWith('/connect/')?'Connection request rejected; inspect the owner connection status.':String(e.message||'Request failed')).replace(/Basic\s+[a-zA-Z0-9+/=]+/g,'[redacted]').slice(0,500)},status),origin,isOAuth);}
 },
 async scheduled(_event,env,ctx){ctx.waitUntil(createD1Store(env.DB,env.ENCRYPTION_KEY).cleanup());},
 async queue(batch,env,workspace){const config=configuration(env,new Request(workspace?.base||env.PUBLIC_URL||'https://ideapress.invalid'),workspace);const {jobs}=getRuntime(env,config);for(const message of batch.messages){try{const id=z.string().uuid().parse(message.body?.job_id);await jobs.step(id);}finally{message.ack();}}}
 };
}
export default createWorker();
