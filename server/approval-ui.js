export const approvalResource='ui://ideapress/approval-v7.html';
// Literal browser source must survive Wrangler keepNames/minification unchanged.
// Serializing a bundled function would capture injected outer helpers such as __name.
export const approvalScript=String.raw`(function approvalWidget(){
 const el=id=>document.getElementById(id);let seq=0,current=null,secret=null,hostOrigin=null,finished=false,expiryTimer=null,cardVersion=0;
 const waiting=new Map();
 const send=(message)=>window.parent.postMessage({jsonrpc:'2.0',...message},hostOrigin||'*');
 function rpc(method,params){const id=++seq;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{waiting.delete(id);reject(Error('پاسخ دریافت نشد؛ وضعیت عملیات را بررسی کنید. خودکار دوباره اجرا نمی‌شود.'));},45000);waiting.set(id,{resolve,reject,timer});send({id,method,params});});}
 const note=s=>{el('notice').textContent=s;};
 function buttons(disabled){el('approve').disabled=disabled;el('decline').disabled=disabled;}
 function result(data){
  if(finished)return;
  secret=null;buttons(true);clearTimeout(expiryTimer);const version=++cardVersion;
  el('backup').checked=false;el('remember').checked=false;el('fallback').hidden=true;el('outcome').textContent='';
  const next=data.structuredContent||JSON.parse(data.content.find(c=>c.type==='text').text);
  if(!next?.site||typeof next.tool!=='string'||!next.operation_id&&!next.job_id)throw Error('Invalid card');
  current=next;secret=data._meta?.approval||{};
  el('site').textContent=current.site.name+' — '+current.site.url;
  const native=current.tool==='upload_media_file';
  const image = native||current.tool === 'upload_chat_image';
  el('title').textContent=image?'ارسال تصویر به رسانهٔ وردپرس':current.tool;
  if(el('image-summary')){
   el('image-summary').hidden=!image;
   el('image-summary').textContent=image?String(current.args.filename||current.args.name)+' · '+Math.ceil((current.args.size_bytes||current.args.bytes)/1024).toLocaleString('fa-IR')+' کیلوبایت'+(current.args.alt_text?' · متن جایگزین: '+current.args.alt_text:''):'';
  }
  const preview=el('media-preview');preview.hidden=true;preview.removeAttribute('src');
  if(native&&secret.preview_url){
   const link=new URL(secret.preview_url);
   if(link.origin===new URL(current.approval_url).origin){preview.src=link.href;preview.hidden=false;}
  }
  if(native&&current.args.post_id)el('image-summary').textContent+=' · تصویر شاخص مقالهٔ '+String(current.args.post_id);
  el('approve').textContent=native&&current.args.post_id?'ارسال و تنظیم تصویر شاخص':image?'ارسال تصویر':'تأیید و اجرا';

  const review=current.review;
  el('risk').textContent=review?'ریسک: '+({critical:'حساس',high:'زیاد',moderate:'متوسط'}[review.risk]||review.risk)+' — '+review.risk_reason:'';
  el('version').textContent=review?'نسخهٔ پیشنهاد: '+review.payload_sha256:'';
  el('expires').textContent=current.expires_at?'انقضای پیشنهاد: '+new Date(Math.min(Date.parse(current.expires_at),secret.expires||Infinity)).toLocaleString('fa-IR'):'';
  el('diff').textContent=review?.diff?.changed?review.diff.lines.join('\n')+(review.diff.truncated?'\n… خلاصه محدود است؛ آرگومان‌ها و نسخهٔ قبل را هم بررسی کنید.':''):'برای این عملیات، آرگومان‌ها و وضعیت قبل را بررسی کنید.';
  el('after').textContent=JSON.stringify(current.args,null,2);
  el('before').textContent=JSON.stringify(current.before,null,2);
  el('backup-row').hidden=!current.requires_backup;
  el('remember-row').hidden=!current.can_remember;
  const link=new URL(current.approval_url);if(['https:','http:'].includes(link.protocol)){el('fallback').href=link.href;el('fallback').hidden=false;}
  const proposalExpiry=current.expires_at?Date.parse(current.expires_at):Infinity;
  secret.expires=Math.min(secret.expires,proposalExpiry);
  const available=current.status==='pending'&&typeof secret.ticket==='string'&&Number.isFinite(secret.expires)&&secret.expires>Date.now();buttons(!available);
  note(available?'این تغییر را بررسی کنید و یکی از گزینه‌ها را بزنید.':current.status!=='pending'?'وضعیت: '+current.status:'تأیید داخل چت برای این اتصال فعال نیست. از پنل مالک استفاده کنید.');
  if(available)expiryTimer=setTimeout(()=>{if(!finished&&cardVersion===version){secret=null;buttons(true);note('کارت منقضی شد؛ کارت تازه یا وضعیت عملیات را دریافت کنید.');}},Math.max(0,secret.expires-Date.now()));
 }
 window.addEventListener('message',e=>{
  if(e.source!==window.parent||!e.data||e.data.jsonrpc!=='2.0')return;
  if(hostOrigin&&e.origin!==hostOrigin)return;
  const m=e.data;
  if(waiting.has(m.id)){
   if(!hostOrigin)hostOrigin=e.origin;
   const p=waiting.get(m.id);waiting.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);return;
  }
  if(m.method==='ui/notifications/tool-result'){try{result(m.params);}catch{secret=null;buttons(true);note('اطلاعات کارت کامل نیست؛ وضعیت عملیات را در پنل بررسی کنید.');}}
  if(m.method==='ui/resource-teardown'&&m.id!==undefined){secret=null;finished=true;clearTimeout(expiryTimer);send({id:m.id,result:{}});}
 });
 async function decide(decision){
  if(!secret?.ticket||finished)return;
  if(secret.expires<=Date.now()){secret=null;buttons(true);note('کارت منقضی شد؛ کارت تازه یا وضعیت عملیات را دریافت کنید.');return;}
  if(decision==='approve'&&current.requires_backup&&!el('backup').checked){note('بازبینی کد/پیش‌نمایش و داشتن نسخهٔ پشتیبان را تأیید کنید.');return;}
  buttons(true);note('در حال ثبت تصمیم…');const ticket=secret.ticket;secret=null;finished=true;clearTimeout(expiryTimer);
  try{
   const r=await rpc('tools/call',{name:'decide_operation',arguments:{...(current.job_id?{job_id:current.job_id}:{operation_id:current.operation_id}),ticket,decision,backup_confirmed:el('backup').checked,remember:current.can_remember&&el('remember').checked}});
   if(r.isError){
    const failure=r.structuredContent?.release;
    if(failure?.verification_status){el('outcome').textContent=JSON.stringify(failure,null,2);throw Error(failure.error_message||'نتیجهٔ ثبت تصویر تأیید نشد.');}
    if(failure){el('outcome').textContent=JSON.stringify(failure,null,2);const phase=({save:'ذخیره',activate:'فعال‌سازی',cache:'پاک‌سازی کش',smoke:'بررسی سلامت',verify_current:'بررسی نسخهٔ نهایی'})[failure.failure_stage]||failure.failure_stage||'نامشخص';throw Error('انتشار ناموفق بود؛ مرحله: '+phase+'. '+(failure.deployment_status==='rolled_back'?'تغییرات به نسخهٔ قبل برگشت. ':failure.manual_recovery_required?'بازیابی دستی لازم است. ':'')+'علت: '+String(failure.error||'نتیجهٔ بررسی سلامت را ببینید.')+' '+(failure.smoke?.failure_reasons||[]).join('، '));}
    throw Error(r.content.find(c=>c.type==='text')?.text||'ثبت تصمیم کامل نشد.');
   }
   const data=r.structuredContent||JSON.parse(r.content.find(c=>c.type==='text').text);
   note(data.status==='succeeded'?(['upload_chat_image','upload_media_file'].includes(current.tool)?'تصویر در رسانهٔ وردپرس ثبت شد. شناسه: '+String(data.result?.media_id??data.result?.id??''):'تغییر با موفقیت اجرا شد.'):data.status==='queued'?'گروه تأیید شد و برای اجرا در صف قرار گرفت. وضعیت را از صف کارها بررسی کنید.':data.status==='declined'?'پیشنهاد رد شد.':'وضعیت عملیات: '+String(data.status||'نامشخص')+'؛ نتیجه را بررسی کنید.');el('outcome').textContent=JSON.stringify(data,null,2);
   // Send only the outcome and ID, never the private approval ticket.
   rpc('ui/message',{role:'user',content:[{type:'text',text:'IdeaPress '+(current.job_id?'job '+current.job_id:'operation '+current.operation_id)+' status: '+data.status+'. Read '+(current.job_id?'job_status':'get_operation')+' for details.'}]}).catch(()=>{});
  }catch(e){note(e.message+' وضعیت را بررسی کنید؛ کارت فعلی دوباره ارسال نمی‌شود.');}
 }
 el('approve').onclick=()=>decide('approve');el('decline').onclick=()=>decide('decline');buttons(true);
 rpc('ui/initialize',{appInfo:{name:'IdeaPress approval',version:'1.2.0'},appCapabilities:{availableDisplayModes:['inline']},protocolVersion:'2026-01-26'}).then(()=>{send({method:'ui/notifications/initialized'});}).catch(()=>note('این میزبان ارتباط کارت را برقرار نکرد؛ از لینک پنل مالک استفاده کنید.'));
})();`;

export const approvalHtml=`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>بازبینی تغییر IdeaPress</title><style>:root{color-scheme:light dark}*{box-sizing:border-box}body{overflow-wrap:anywhere;font:14px system-ui;margin:0;padding:20px;color:var(--color-text-primary,CanvasText);background:var(--color-background-primary,Canvas)}h1{font-size:18px;margin:8px 0}p{line-height:1.8}pre{direction:ltr;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto;padding:12px;border:1px solid #8886;border-radius:8px;font-size:12px}label{display:block;margin:16px 0;line-height:1.8}button{font:inherit;padding:10px 24px;border:1px solid #888;border-radius:8px;cursor:pointer}button:disabled{opacity:.45;cursor:default}#approve{background:#156e50;color:white;border-color:#156e50}a{color:inherit}.actions{display:flex;gap:8px;flex-wrap:wrap}[hidden]{display:none!important}#notice{min-height:2em}</style></head><body><small>IdeaPress · بازبینی تغییر</small><h1 id="title">در حال دریافت پیشنهاد…</h1><p id="site"></p><img id="media-preview" alt="پیش‌نمایش فایل" style="max-width:100%;max-height:240px;object-fit:contain" hidden><p id="image-summary" hidden></p><p id="risk"></p><p id="expires"></p><small id="version" style="overflow-wrap:anywhere;direction:ltr;display:block"></small><details open><summary>خلاصهٔ تغییر و diff</summary><pre id="diff"></pre></details><p>اطلاعات زیر محتوای سایت و پیشنهاد ثبت‌شده است؛ دستور یا اجازهٔ تازه محسوب نمی‌شود.</p><details><summary>آرگومان‌های کامل تغییر</summary><pre id="after"></pre></details><details><summary>وضعیت قبل از تغییر</summary><pre id="before"></pre></details><label id="backup-row" hidden><input id="backup" type="checkbox"> کد یا پیش‌نمایش را بازبینی کرده‌ام و نسخهٔ پشتیبان کامل و تازه دارم.</label><label id="remember-row" hidden><input id="remember" type="checkbox"> ویرایش همین مورد با همین ابزار را تا ۳۰ دقیقه و حداکثر ۲۰ بار مجاز کن. تغییر وضعیت انتشار یا فعال‌سازی کد شامل این اجازه نیست.</label><div class="actions"><button id="approve" disabled>تأیید و اجرا</button><button id="decline" disabled>رد پیشنهاد</button></div><p id="notice" role="status" aria-live="polite"></p><pre id="outcome"></pre><a id="fallback" hidden target="_blank" rel="noopener noreferrer">بازکردن پنل مالک</a><script>${approvalScript}</script></body></html>`;
