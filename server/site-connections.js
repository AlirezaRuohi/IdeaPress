import {z} from 'zod';
import {token,digest,equal} from './crypto.js';
import {normalizeSite,publicIP} from './urls.js';
const uuid=z.string().uuid(),state=z.string().min(32).max(100);
export const connectionStart=z.object({site_url:z.string().url().max(2000),access:z.enum(['read','manage']).default('manage')}).strict();
export const connectionBinding=z.object({connection_id:uuid,state,site_url:z.string().url().max(2000),access:z.enum(['read','manage'])}).strict();
const completion=z.object({connection_id:uuid,exchange_token:state,site_url:z.string().url().max(2000),access:z.enum(['read','manage']),username:z.string().min(1).max(200),password:z.string().min(8).max(200),credential_uuid:uuid,user_id:z.number().int().positive()}).strict();
export const connectionActions=z.enum(['check','resume','cancel']);
const actions={ACCESS_CHANGE_REQUIRED:'اتصال موجود با محدودهٔ دیگری صادر شده است. ابتدا همان اتصال را قطع و رمز قبلی را لغو کنید؛ سپس مجوز تازه را در وردپرس تأیید کنید.',BRIDGE_MISSING:'افزونهٔ IdeaPress Bridge را نصب/فعال یا به نسخهٔ تازه ارتقا دهید و «بررسی دوباره» را بزنید.',SITE_UNREACHABLE:'DNS، گواهی HTTPS و دسترسی هاست را بررسی کنید.',REST_BLOCKED:'دسترسی REST API و قوانین فایروال را بررسی کنید.',AUTH_FAILED:'رمز صادرشده پذیرفته نشد؛ هدر Authorization ممکن است حذف شده باشد یا دسترسی لغو شده باشد. از ساخت مجدد رمز تا بررسی وضعیت خودداری کنید.',APP_PASSWORDS_DISABLED:'وردپرس برای این حساب رمز برنامه را مجاز نمی‌داند؛ HTTPS و تنظیمات امنیتی را بررسی کنید.',INSUFFICIENT_CAPS:'حساب وردپرس باید manage_options و edit_theme_options داشته باشد.',URL_MISMATCH:'آدرس canonical و مسیر نصب وردپرس را بررسی و با همان آدرس درخواست تازه بسازید.',INTENT_EXPIRED:'درخواست منقضی شده؛ وضعیت رمز قبلی را در وردپرس بررسی و سپس درخواست تازه بسازید.',LOCAL_SITE:'سایت باید از HTTPS عمومی در دسترس باشد؛ کنترل شبکهٔ خصوصی دور زده نمی‌شود.',HOST_NOT_ALLOWED:'نام میزبان را مالک سرویس در WP_ALLOWED_HOSTS مجاز کند.',CONNECT_PARTIAL:'مجوز ممکن است صادر شده باشد؛ «ادامهٔ بررسی» فقط همان مجوز را بررسی می‌کند و رمز دیگری نمی‌سازد.',MULTISITE_UNSUPPORTED:'این نسخه از WordPress Multisite پشتیبانی نمی‌کند؛ اتصال جدید ایجاد نشد.',READ_ONLY_CONNECTION:'این اتصال فقط‌خواندنی است؛ برای مدیریت، مجوز جداگانه در وردپرس لازم است.'};
const fail=(code,status=409)=>Object.assign(Error(actions[code]||'وضعیت اتصال را بررسی کنید.'),{status,code});
function mapError(e){if(e.code&&actions[e.code])return e.code;if(e.upstreamStatus>=300&&e.upstreamStatus<400)return 'URL_MISMATCH';if(e.upstreamStatus===401)return 'AUTH_FAILED';if(e.upstreamStatus===403)return 'REST_BLOCKED';if(e.upstreamStatus===404)return 'BRIDGE_MISSING';return 'SITE_UNREACHABLE';}
export function validateConnectionUrl(value,allowedHosts=[]){
 let u;try{u=new URL(value);}catch{throw fail('URL_MISMATCH',400);}const host=u.hostname.replace(/^\[|\]$/g,'');
 if(/(^|\.)(localhost|local|test|internal|invalid)$/i.test(host)||!host.includes('.')&&!host.includes(':')||((host.includes(':')||/^[\d.]+$/.test(host))&&!publicIP(host)))throw fail('LOCAL_SITE',400);
 if(allowedHosts.length&&!allowedHosts.includes(u.hostname))throw fail('HOST_NOT_ALLOWED',409);
 try{return normalizeSite(value,allowedHosts);}catch{throw fail('URL_MISMATCH',400);}
}
export function createSiteConnections({store,wp,publicUrl,validateUrl=validateConnectionUrl,quota}){
 const read=async(id,actor)=>{const r=await store.connectionIntent(uuid.parse(id));if(!r)throw fail('INTENT_EXPIRED',404);if(actor!=='owner'&&r.actor!==actor)throw Object.assign(Error('Connection belongs to another client'),{status:403});return r;};
 const present=r=>({connection_id:r.id,status:r.status,phase:r.phase,site_url:r.site_url,access:r.access,site_id:r.site_id||null,error_code:r.error_code||null,user_action:actions[r.error_code]||null,expires_at:new Date(r.expires).toISOString(),owner_url:publicUrl+'/?connection='+r.id+'#sites',...(r.phase==='authorization'&&r.expires>Date.now()?{authorization_url:r.site_url+'/wp-admin/tools.php?'+new URLSearchParams({page:'ideapress-connect',connection_id:r.id,state:r.state,server:publicUrl,site_url:r.site_url,access:r.access})}:{})});
 const event=async(r,name,code=null)=>{try{await store.connectionEvent(r.id,name,code);}catch{/* Telemetry cannot decide a credential outcome. */}};
 const existing=async url=>(await store.sites()).find(s=>s.url===url);
 async function check(id,actor){
  let r=await read(id,actor);if(r.expires<Date.now()&&!r.candidate&&r.status!=='verified'){await store.connectionTransition(id,r.phase,{status:'expired',phase:'expired',error_code:'INTENT_EXPIRED',token_hash:null});return present(await read(id,actor));}
  if(!['discovery','blocked'].includes(r.phase))return present(r);
  try{
   const info=await wp({url:validateUrl(r.site_url),publicOnly:true},'/ideapress/v1/connect/info');
   if(info.multisite)throw fail('MULTISITE_UNSUPPORTED');if(validateUrl(info.site_url)!==r.site_url)throw fail('URL_MISMATCH');if(info.protocol!==1)throw fail('BRIDGE_MISSING');if(!info.application_passwords_available)throw fail('APP_PASSWORDS_DISABLED');
   await store.connectionTransition(id,r.phase,{status:'pending',phase:'authorization',error_code:null});await event(r,'discovery_ok');await event(r,'plugin_ok');
  }catch(e){const code=mapError(e);await store.connectionTransition(id,r.phase,{status:'blocked',phase:'blocked',error_code:code});await event(r,'blocked',code);}
  return present(await read(id,actor));
 }
 async function start(input,actor='owner'){
  await quota?.connection();
  const a=connectionStart.parse(input),url=validateUrl(a.site_url),old=await existing(url);
  if(old){
   try{const site=await store.site(old.id),actual=site.access||'manage';const me=await wp(site,'/wp/v2/users/me?context=edit');if(me.capabilities&&(!me.capabilities.manage_options||!me.capabilities.edit_theme_options))throw fail('INSUFFICIENT_CAPS');await wp(site,'/ideapress/v1/info');if(actual!==a.access)return {status:'blocked',phase:'existing',site_id:old.id,site_url:url,access:actual,requested_access:a.access,error_code:'ACCESS_CHANGE_REQUIRED',user_action:actions.ACCESS_CHANGE_REQUIRED,owner_url:publicUrl+'/#sites'};return {status:'already_connected',phase:'ready',readiness_verified:true,access:site.access||'legacy_admin',bridge_scope_enforced:!!site.access,site_id:old.id,site_url:url,error_code:'ALREADY_CONNECTED',owner_url:publicUrl+'/#sites'};}
   catch(e){const code=mapError(e);return {status:'blocked',phase:'existing',site_id:old.id,site_url:url,error_code:code,user_action:actions[code]+' اتصال ذخیره‌شده را در سایت‌های من بررسی/قطع کنید؛ مجوز تازه‌ای ساخته نشد.',owner_url:publicUrl+'/#sites'};}
  }
  const r=await store.createConnectionIntent(actor,url,a.access);await event(r,'start');return check(r.id,actor);
 }
 async function verifyBinding(input){
  await quota?.connection();
  const a=connectionBinding.parse(input),r=await store.connectionIntent(a.connection_id);if(!r||!equal(r.state_hash,digest(a.state))||r.site_url!==a.site_url||r.access!==a.access)throw fail('INTENT_EXPIRED',403);
  if(r.expires<Date.now()&&r.status!=='verified')throw fail('INTENT_EXPIRED');
  if(r.phase==='authorization'){
   const raw=token();if(await store.connectionTransition(r.id,'authorization',{status:'pending',phase:'authorizing',token_hash:digest(raw)})){await event(r,'authorization_open');return {ready:true,exchange_token:raw,expires_at:new Date(r.expires).toISOString(),access:r.access,site_url:r.site_url};}
  }
  return {ready:false,...present(await store.connectionIntent(r.id))};
 }
 async function cancelBinding(input){
  const a=connectionBinding.parse(input),r=await store.connectionIntent(a.connection_id);
  if(!r||!equal(r.state_hash,digest(a.state))||r.site_url!==a.site_url||r.access!==a.access)throw fail('INTENT_EXPIRED',403);
  if(r.phase!=='authorization'||r.candidate)throw fail('CONNECT_PARTIAL');
  if(!await store.connectionTransition(r.id,'authorization',{status:'cancelled',phase:'cancelled',token_hash:null}))throw fail('CONNECT_PARTIAL');await event(r,'cancelled');return {status:'cancelled',credential_created:false};
 }
 async function verifyCandidate(r){
  try{
   const candidate=r.candidate,site={url:validateUrl(r.site_url),...candidate};
   const me=await wp(site,'/wp/v2/users/me?context=edit');if(me.id!==candidate.user_id||!me.capabilities?.manage_options||!me.capabilities?.edit_theme_options)throw fail('INSUFFICIENT_CAPS');
   const self=await wp(site,'/ideapress/v1/connection/self');if(self.credential_uuid!==candidate.credential_uuid||self.connection_id!==r.id||self.access!==r.access)throw fail('AUTH_FAILED');
   const info=await wp(site,'/ideapress/v1/info');if(validateUrl(info.site_url||info.url)!==r.site_url)throw fail('URL_MISMATCH');if(info.multisite)throw fail('MULTISITE_UNSUPPORTED');
   const old=await existing(r.site_url);if(old)throw fail('CONNECT_PARTIAL');
   const site_id=await store.commitConnection(r.id,{name:String(info.name||r.site_url).slice(0,200),...site});
   await event(r,'verification_ok');await event(r,'ready');await Promise.resolve().then(()=>store.audit(site_id,'connect','succeeded','one_click')).catch(()=>{});
  }catch(e){const code=e.upstreamStatus||e.code?mapError(e):'CONNECT_PARTIAL';await store.connectionTransition(r.id,'verifying',{status:'partial',phase:'partial',error_code:code});await event(r,'partial',code);}
  return present(await store.connectionIntent(r.id));
 }
 async function complete(input){
  await quota?.connection();
  const a=completion.parse(input),r=await store.connectionIntent(a.connection_id);if(!r||r.expires<Date.now()||r.site_url!==a.site_url||r.access!==a.access||!r.token_hash||!equal(r.token_hash,digest(a.exchange_token)))throw fail('INTENT_EXPIRED',403);
  const candidate={connection_id:a.connection_id,username:a.username,password:a.password,credential_uuid:a.credential_uuid,user_id:a.user_id,access:a.access};
  if(!await store.connectionTransition(r.id,'authorizing',{status:'pending',phase:'verifying',candidate,token_hash:null}))throw fail('CONNECT_PARTIAL');
  await event(r,'exchange_ok');return verifyCandidate({...r,candidate});
 }
 async function action(id,name,actor='owner'){
  connectionActions.parse(name);let r=await read(id,actor);
  if(name==='cancel'){
   if(['verifying','ready'].includes(r.phase))throw fail('CONNECT_PARTIAL');
   if(r.candidate){let revoked;try{revoked=await wp({url:validateUrl(r.site_url),...r.candidate},'/ideapress/v1/connection/revoke','POST',{credential_uuid:r.candidate.credential_uuid});}catch{throw fail('CONNECT_PARTIAL');}if(revoked.revoked!==true)throw fail('CONNECT_PARTIAL');}
   await store.connectionTransition(id,r.phase,{status:'cancelled',phase:'cancelled',token_hash:null,candidate:null});await event(r,'cancelled');return present(await read(id,actor));
  }
  if(name==='resume'&&r.candidate&&(r.phase==='partial'||r.phase==='verifying'&&r.updated<Date.now()-120000)){
   await quota?.connection();if(!await store.connectionTransition(id,r.phase,{status:'pending',phase:'verifying',error_code:null},r.updated))throw fail('CONNECT_PARTIAL');return verifyCandidate(r);
  }
  return check(id,actor);
 }
 async function status(id,actor='owner'){let r=await read(id,actor);if(r.expires<Date.now()&&!r.candidate&&['pending','blocked'].includes(r.status)){await store.connectionTransition(id,r.phase,{status:'expired',phase:'expired',error_code:'INTENT_EXPIRED',token_hash:null});r=await read(id,actor);}return present(r);}
 async function disconnect(site_id){
  const site=await store.site(site_id);let remote_revoked=false;
  await store.invalidateConnections(site.url);
  try{const data=site.credential_uuid?await wp(site,'/ideapress/v1/connection/revoke','POST',{credential_uuid:site.credential_uuid}):await wp(site,'/wp/v2/users/me/application-passwords/introspect');if(site.credential_uuid)remote_revoked=data.revoked===true;else if(data.uuid)remote_revoked=(await wp(site,'/wp/v2/users/me/application-passwords/'+data.uuid,'DELETE')).deleted===true;}catch{}
  await store.disconnect(site_id);await Promise.resolve().then(()=>store.audit(site_id,'disconnect','succeeded',remote_revoked?'remote_revoked':'remote_revocation_unconfirmed')).catch(()=>{});return {disconnected:true,remote_revoked,revoke_application_password_in_wordpress:!remote_revoked,notice:remote_revoked?'اتصال قطع و رمز اختصاصی در وردپرس لغو شد.':'اتصال محلی قطع شد؛ لغو رمز در وردپرس تأیید نشد. آن را از پروفایل وردپرس لغو کنید.'};
 }
 return {start,check,status,action,verifyBinding,cancelBinding,complete,disconnect,metrics:async()=>{await quota?.connectionMetrics();return store.connectionMetrics();}};
}
