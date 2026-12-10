import {isTrustedMediaActor} from './native-media.js';
import {policyInput} from './approval-policy.js';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { mcpAuthRouter } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { equal, normalizeSite } from './security.js';
import { createOAuth } from './oauth.js';
import { createMcp } from './mcp.js';
import { assistant } from './assistant.js';
import { pluginArchive, pluginFiles, pluginVersion } from './plugin-package.js';
export function createApp({config,store,engine,wp,jobs,chat = assistant}) {
  if(jobs)engine.attachJobs?.(jobs);
  const app=express(),origin=new URL(config.publicUrl);const oauth=createOAuth(store,config.publicUrl);
  engine.setNativeMediaCardTrust?.(actor=>isTrustedMediaActor(actor,oauth.clientsStore.getClient));
  app.disable('x-powered-by');
  app.use(helmet({contentSecurityPolicy:{directives:{'img-src':["'self'",'data:','blob:'],'upgrade-insecure-requests':origin.protocol==='https:'?[]:null}},hsts:origin.protocol==='https:'?undefined:false}));
  app.use((req,res,next)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
    if(req.get('host')!==origin.host)return res.status(400).json({error:'Invalid host'});
    next();
  });
  app.use(express.json({limit:'1mb'}));
  const rate=rateLimit({windowMs:60000,limit:120,standardHeaders:'draft-8',legacyHeaders:false});
  app.use('/api',rate);app.use('/mcp',rate);
  const cookie=req=>(req.headers.cookie || '').split(';').map(x=>x.trim()).find(x=>x.startsWith('ideapress_session='))?.slice('ideapress_session='.length);
  const owner=(req,res,next)=>store.validSession(cookie(req))?next():res.status(401).json({error:'لطفاً وارد شوید.'});
  const csrf=(req,res,next)=>['GET','HEAD','OPTIONS'].includes(req.method)||req.get('origin')===config.publicUrl?next():res.status(403).json({error:'Invalid request origin'});
  app.use('/api',csrf);
  const setCookie=(res,value,age)=>res.setHeader('Set-Cookie',`ideapress_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${origin.protocol==='https:'?'; Secure':''}`);
  app.post('/api/login',rateLimit({windowMs:900000,limit:10,legacyHeaders:false}), (req,res)=>{
    if(typeof req.body.password!=='string'||!equal(req.body.password,config.adminPassword))return res.status(401).json({error:'رمز ورود نادرست است.'});
    setCookie(res,store.session(),28800);res.json({ok:true});
  });
  app.get('/api/session',owner,(req,res)=>{let ready=true;try{pluginFiles(config.publicUrl);}catch{ready=false;}res.json({ok:true,ai:!!config.openaiKey,mcp_url:`${config.publicUrl}/mcp`,plugin_export_ready:ready});});
  app.post('/api/logout',owner,(req,res)=>{store.logout(cookie(req));setCookie(res,'',0);res.json({ok:true});});
  app.get('/health',(_req,res)=>res.json({ok:true,version:pluginVersion,tool_count:engine.tools.size}));
  app.post('/connect/:action',rate,async(req,res)=>{
    if(req.get('origin')||!req.is('application/json'))throw Object.assign(Error('Server-to-server JSON required'),{status:403});
    const action=req.params.action;if(!['verify','complete','cancel'].includes(action))return res.sendStatus(404);
    res.json(await engine.siteConnections[{verify:'verifyBinding',cancel:'cancelBinding',complete:'complete'}[action]](req.body));
  });
  app.get('/api/media-preview/:id',async(req,res)=>{
    const {bytes,mime}=await engine.mediaPreview(req.params.id,req.query.preview,store.validSession(cookie(req)));
    res.set('Cross-Origin-Resource-Policy','cross-origin').type(mime).send(bytes);
  });
  app.use('/api',owner);
  app.use('/api',async(req,res,next)=>{try{const inspectable=/^\/approval-policies\/[^/]+$/.test(req.path)||req.method==='DELETE'&&/^\/(sites|clients)\//.test(req.path)||req.method==='GET'&&['/quota','/profile','/catalog','/fleets','/requests','/operations','/sites','/session','/clients'].includes(req.path)||/^\/fleets\/[^/]+/.test(req.path)||req.method==='GET'&&/^\/(uploads|operations)\/[^/]+$/.test(req.path);if(!inspectable)await engine.quota?.request();next();}catch(e){next(e);}});
  app.post('/api/connections',async(req,res)=>res.json(await engine.siteConnections.start(req.body)));
  app.get('/api/connection-metrics',async(_req,res)=>res.json(await engine.siteConnections.metrics()));
  app.get('/api/connections/:id',async(req,res)=>res.json(await engine.siteConnections.status(req.params.id)));
  app.post('/api/connections/:id/:action',async(req,res)=>res.json(await engine.siteConnections.action(req.params.id,req.params.action)));
  app.get('/api/quota',async(_req,res)=>res.json(await engine.quota?.status()||{configured:false}));
  app.get('/api/profile',async(_req,res)=>res.json(await engine.call('get_profile',{})));
  app.get('/api/catalog',async(_req,res)=>res.json(await engine.call('connection_status',{})));
  app.get('/api/uploads/:id',async(req,res)=>res.json(await engine.call('check_upload',{upload_id:req.params.id})));
  app.post('/api/uploads/:id/file',express.raw({type:()=>true,limit:'2mb'}),async(req,res)=>res.json(await engine.upload(req.params.id,req.query.token,{bytes:req.body,mime:req.get('content-type'),name:decodeURIComponent(req.get('x-file-name')||''),alt:decodeURIComponent(req.get('x-alt-text')||'')})));
  app.get('/api/plugin/archive',(req,res)=>res.type('application/zip').attachment(`ideapress-chatgpt-codex-${pluginVersion}.zip`).send(Buffer.from(pluginArchive(config.publicUrl,req.query.lang))));
  app.get('/api/sites',(_req,res)=>res.json(store.sites()));
  app.post('/api/sites',async(req,res)=>{
    const input=z.object({name:z.string().min(1).max(200),url:z.string().url(),username:z.string().min(1).max(200),password:z.string().min(8).max(500)}).strict().parse(req.body);
    input.url=normalizeSite(input.url,config.allowedHosts);
    await wp(input,'/wp/v2/users/me?context=edit');
    const info=await wp(input,'/ideapress/v1/info');
    const id=store.addSite(input);store.audit(id,'connect','succeeded');res.status(201).json({id,info});
  });
  app.delete('/api/sites/:id',async(req,res)=>res.json(await engine.siteConnections.disconnect(req.params.id)));
  app.get('/api/approval-policies/:site',async(req,res)=>{store.site(req.params.site);res.json(await store.approvalPolicies(req.params.site));});
  app.put('/api/approval-policies/:site',async(req,res)=>{store.site(req.params.site);const a=policyInput.parse(req.body);const result=await store.setApprovalPolicy(req.params.site,a.actor,a.mode,a.inline_enabled);store.audit(req.params.site,'approval_policy','changed',JSON.stringify(a));res.json(result);});
  app.get('/api/tools',(_req,res)=>res.json([...engine.tools.values()].map(t=>({name:t.name,description:t.description,readOnly:t.readOnly}))));
  app.post('/api/tools/:name',async(req,res)=>res.json(await engine.call(req.params.name,req.body)));
  app.get('/api/requests',async(_req,res)=>res.json(await store.requestSummaries()));
  app.get('/api/operations',(_req,res)=>res.json(store.operations()));
  app.get('/api/fleets',async(_req,res)=>res.json(await store.jobSummaries()));
  app.get('/api/fleets/:id',async(req,res)=>res.json(await engine.jobStatus(req.params.id)));
  app.post('/api/fleets/:id/:action',async(req,res)=>{const {id,action}=req.params;if(!jobs)throw Object.assign(Error('Background jobs are not configured'),{status:503});if(!['start','resume','pause','cancel'].includes(action))return res.status(404).json({error:'Unknown action'});res.json(['start','resume'].includes(action)?await jobs.start(id,req.body):await jobs.control(id,action));});
  app.get('/api/operations/:id',async(req,res)=>res.json(await engine.inspectOperation(req.params.id)));
  app.post('/api/operations/:id/approve',async(req,res)=>res.json(await engine.approve(req.params.id,req.body.backup_confirmed===true)));
  app.post('/api/operations/:id/decline',async(req,res)=>{if(!await engine.declineOperation(req.params.id))return res.status(409).json({error:'Already handled'});res.json({ok:true});});
  app.get('/api/audit',(_req,res)=>res.json(store.logs()));
  app.get('/api/skills',(_req,res)=>res.json(store.skills()));
  app.post('/api/skills',(req,res)=>{const a=z.object({name:z.string().min(1).max(100),content:z.string().min(1).max(20000)}).strict().parse(req.body);res.status(201).json({id:store.saveSkill(a.name,a.content)});});
  app.put('/api/skills/:id',(req,res)=>{const a=z.object({name:z.string().min(1).max(100),content:z.string().min(1).max(20000)}).strict().parse(req.body);res.status(store.updateSkill(req.params.id,a.name,a.content)?200:404).json({ok:true});});
  app.delete('/api/skills/:id',(req,res)=>res.status(store.deleteSkill(req.params.id)?200:404).json({ok:true}));
  app.get('/api/clients',(_req,res)=>res.json(oauth.connections()));
  app.delete('/api/clients/:id',(req,res)=>{oauth.disconnect(req.params.id);store.audit(null,'revoke_oauth_client','succeeded');res.json({ok:true});});
  const busy=new Set();
  app.get('/api/conversations',(req,res)=>res.json(store.conversations(z.string().uuid().optional().parse(req.query.site_id))));
  app.get('/api/conversations/:id',(req,res)=>{const c=store.conversation(req.params.id);res.json({...c,messages:c.messages.filter(m=>['user','assistant'].includes(m.role)&&m.content).map(m=>({role:m.role,content:m.content}))});});
  app.delete('/api/conversations/:id',(req,res)=>{if(busy.has(req.params.id))return res.status(409).json({error:'این گفتگو در حال پردازش است.'});res.status(store.deleteConversation(req.params.id)?200:404).json({ok:true});});
  app.get('/api/consent/:id',async(req,res)=>{const pending=oauth.pending(req.params.id);const client=await oauth.clientsStore.getClient(pending.client);res.json({name:client.client_name || 'MCP client',redirect:pending.redirect,scope:'خواندن سایت‌ها و پیشنهاد تغییرات؛ اجرای تغییرات به تأیید جداگانه نیاز دارد.'});});
  app.post('/api/consent/:id',async(req,res)=>res.json({redirect:await oauth.consent(req.params.id,req.body.allow===true)}));
  app.post('/api/chat',rateLimit({windowMs:60000,limit:5,legacyHeaders:false}),async(req,res)=>{
    const a=z.object({message:z.string().min(1).max(8000),site_id:z.string().uuid().optional(),conversation_id:z.string().uuid().optional()}).strict().parse(req.body);
    if(!config.openaiKey)return res.status(503).json({error:'کلید دستیار داخلی تنظیم نشده است.'});
    if(a.site_id)store.site(a.site_id);
    const id=a.conversation_id||store.createConversation(a.site_id,a.message),c=store.conversation(id);
    if(c.site_id!==(a.site_id||null))return res.status(409).json({error:'این گفتگو متعلق به سایت دیگری است.'});
    if(busy.has(id))return res.status(409).json({error:'پیام قبلی هنوز در حال پردازش است.'});
    if(c.messages.length>120||JSON.stringify(c.messages).length>200000)return res.status(409).json({error:'این گفتگو طولانی شده است. گفتگوی تازه‌ای شروع کنید.'});
    busy.add(id);
    try {const result=await chat(a.message,a.site_id,engine,config,c.messages);store.saveConversation(id,result.messages);res.json({text:result.text,operations:result.operations,conversation_id:id});}
    catch(error){store.saveConversation(id,[...(error.history||[...c.messages,{role:'user',content:a.message}]),{role:'assistant',content:'پاسخ کامل نشد. پیشنهادهای ثبت‌شده را پیش از تلاش دوباره بررسی کنید.'}]);res.status(502).json({error:error.message,conversation_id:id});}
    finally{busy.delete(id);}
  });
  app.use(mcpAuthRouter({provider:oauth,issuerUrl:origin,resourceServerUrl:new URL(`${config.publicUrl}/mcp`),scopesSupported:['wordpress'],resourceName:'IdeaPress'}));
  app.all('/mcp',async(req,res)=>{
    if(req.get('origin') && req.get('origin')!==config.publicUrl)return res.status(403).json({error:'Invalid origin'});
    const auth=req.get('authorization') || '';const raw=auth.startsWith('Bearer ')?auth.slice(7):'';
    let actor='mcp/static-token';try{if(!raw)throw Error('Missing bearer');if(!config.mcpToken||!equal(raw,config.mcpToken))actor='mcp/'+(await oauth.verifyAccessToken(raw)).clientId;}catch{return res.status(401).set('WWW-Authenticate',`Bearer resource_metadata="${config.publicUrl}/.well-known/oauth-protected-resource/mcp"`).json({error:'Authentication required'});}
    if(req.method!=='POST')return res.status(405).set('Allow','POST').end();
    if(!['initialize','notifications/initialized','tools/list'].includes(req.body?.method)&&!(req.body?.method==='tools/call'&&['get_quota','get_profile','connection_status','job_status','fleet_status','pause_job','cancel_job','get_operation','check_upload'].includes(req.body?.params?.name)))await engine.quota?.request();
    const server=createMcp(engine,actor),transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
    res.on('close',()=>{void transport.close();void server.close();});await server.connect(transport);await transport.handleRequest(req,res,req.body);
  });
  app.use(express.static(fileURLToPath(new URL('../public',import.meta.url)),{etag:false,index:'index.html'}));
  app.use((error,req,res,_next)=>{
    if(res.headersSent)return;
    const status=error instanceof z.ZodError?400:(error.status>=400&&error.status<600?error.status:500);
    res.status(status).json({error:error instanceof z.ZodError?'ورودی نامعتبر است.':(req.path.startsWith('/connect/')?'Connection request rejected; inspect the owner connection status.':String(error.message)).replace(/Basic\s+[a-zA-Z0-9+/=]+/g,'[redacted]').slice(0,500)});
  });
  return app;
}
