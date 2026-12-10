import { localeData } from '../public/locale-data.js';

export const approvalResource='ui://ideapress/approval-v8.html';
const cardLanguages = Object.fromEntries(Object.entries(localeData).map(([code, {dir, label, messages}]) =>
 [code, {dir, label, language:messages.language, approve:messages.approve, decline:messages.decline, review:messages.review}]));
const cardEnglish = {
  "پاسخ دریافت نشد؛ وضعیت عملیات را بررسی کنید. خودکار دوباره اجرا نمی‌شود.": "No reply received. Check the operation status before trying again.",
  "ارسال تصویر به رسانهٔ وردپرس": "Upload an image to WordPress Media",
  " کیلوبایت": " KB",
  " · متن جایگزین: ": " · Alt text: ",
  " · تصویر شاخص مقالهٔ ": " · Featured image for post ",
  "ارسال و تنظیم تصویر شاخص": "Upload and set featured image",
  "ارسال تصویر": "Upload image",
  "ریسک: ": "Risk: ",
  "حساس": "Critical",
  "زیاد": "High",
  "متوسط": "Moderate",
  "نسخهٔ پیشنهاد: ": "Proposal hash: ",
  "انقضای پیشنهاد: ": "Proposal expires: ",
  "\n… خلاصه محدود است؛ آرگومان‌ها و نسخهٔ قبل را هم بررسی کنید.": "\n… The summary is truncated. Review the arguments and the previous version.",
  "برای این عملیات، آرگومان‌ها و وضعیت قبل را بررسی کنید.": "Review the arguments and previous state for this operation.",
  "این تغییر را بررسی کنید و یکی از گزینه‌ها را بزنید.": "Review this change and choose an action.",
  "وضعیت: ": "Status: ",
  "تأیید داخل چت برای این اتصال فعال نیست. از پنل مالک استفاده کنید.": "In-chat approval is disabled for this connection. Use the owner dashboard.",
  "کارت منقضی شد؛ کارت تازه یا وضعیت عملیات را دریافت کنید.": "This card expired. Open a new card or check the operation status.",
  "اطلاعات کارت کامل نیست؛ وضعیت عملیات را در پنل بررسی کنید.": "Card information is incomplete. Check the operation in the dashboard.",
  "بازبینی کد/پیش‌نمایش و داشتن نسخهٔ پشتیبان را تأیید کنید.": "Confirm that you reviewed the code or preview and have a backup.",
  "در حال ثبت تصمیم…": "Saving your decision…",
  "نتیجهٔ ثبت تصویر تأیید نشد.": "WordPress did not verify the image result.",
  "ذخیره": "Save",
  "فعال‌سازی": "Activation",
  "پاک‌سازی کش": "Cache purge",
  "بررسی سلامت": "Health check",
  "بررسی نسخهٔ نهایی": "Final verification",
  "نامشخص": "Unknown",
  "انتشار ناموفق بود؛ مرحله: ": "Publish failed at: ",
  "تغییرات به نسخهٔ قبل برگشت. ": "Changes were rolled back. ",
  "بازیابی دستی لازم است. ": "Manual recovery is required. ",
  "علت: ": "Reason: ",
  "نتیجهٔ بررسی سلامت را ببینید.": "Check the health report.",
  "ثبت تصمیم کامل نشد.": "The decision could not be recorded.",
  "تصویر در رسانهٔ وردپرس ثبت شد. شناسه: ": "WordPress media created. ID: ",
  "تغییر با موفقیت اجرا شد.": "Change completed.",
  "گروه تأیید شد و برای اجرا در صف قرار گرفت. وضعیت را از صف کارها بررسی کنید.": "The batch was approved and queued. Check its status in Bulk jobs.",
  "پیشنهاد رد شد.": "Request declined.",
  "وضعیت عملیات: ": "Operation status: ",
  "؛ نتیجه را بررسی کنید.": ". Review the result.",
  " وضعیت را بررسی کنید؛ کارت فعلی دوباره ارسال نمی‌شود.": " Check the status. This card will not resubmit.",
  "این میزبان ارتباط کارت را برقرار نکرد؛ از لینک پنل مالک استفاده کنید.": "This host could not open the card connection. Use the owner dashboard.",
  "در حال دریافت پیشنهاد…": "Loading proposal…",
  "پیش‌نمایش فایل": "File preview",
  "خلاصهٔ تغییر و diff": "Change summary and diff",
  "اطلاعات زیر محتوای سایت و پیشنهاد ثبت‌شده است؛ دستور یا اجازهٔ تازه محسوب نمی‌شود.": "The details below describe the submitted proposal and site content. Review them before deciding.",
  "آرگومان‌های کامل تغییر": "Full arguments",
  "وضعیت قبل از تغییر": "Previous state",
  "بازکردن پنل مالک": "Open owner dashboard",
  "کد یا پیش‌نمایش را بازبینی کرده‌ام و نسخهٔ پشتیبان کامل و تازه دارم.": "I reviewed the code or preview and have a current full backup.",
  "ویرایش همین مورد با همین ابزار را تا ۳۰ دقیقه و حداکثر ۲۰ بار مجاز کن. تغییر وضعیت انتشار یا فعال‌سازی کد شامل این اجازه نیست.": "Allow up to 20 edits of this same item with the same tool for 30 minutes. Publication status changes and code activation still require separate approval."
};

// Literal browser source must survive Wrangler keepNames/minification unchanged.
// Serializing a bundled function would capture injected outer helpers such as __name.
export const approvalScript=String.raw`(function approvalWidget(languages,english){
 const el=id=>document.getElementById(id);let seq=0,current=null,secret=null,hostOrigin=null,finished=false,expiryTimer=null,cardVersion=0;
 const waiting=new Map();
 let locale='fa',preferred=false;
 const copy=text=>locale==='fa'?text:english[text]??text;
 const picker=el('card-language');
 function useLocale(value){
  if(typeof value!=='string')return;
  const tag=value.trim().toLowerCase().replace(/_/g,'-');
  const code=Object.keys(languages).find(code=>code.toLowerCase()===tag)
   || (/^zh-(tw|hk|mo)(-|$)/.test(tag)?'zh-Hant':tag==='zh'||tag.startsWith('zh-')?'zh-Hans':tag==='pt'||tag.startsWith('pt-')?'pt-BR':tag.split('-')[0]);
  if(!Object.prototype.hasOwnProperty.call(languages,code))return;
  locale=code;
  const selected=languages[code];
  if(document.documentElement){document.documentElement.lang=code;document.documentElement.dir=selected.dir;}
  document.title='IdeaPress — '+selected.review;
  if(picker){picker.value=code;picker.setAttribute?.('aria-label',selected.language);}
  for(const node of document.querySelectorAll?.('[data-card-copy]')||[])node.textContent=copy(node.dataset.cardCopy);
  for(const node of document.querySelectorAll?.('[data-card-key]')||[])node.textContent=selected[node.dataset.cardKey];
  el('media-preview').alt=copy('پیش‌نمایش فایل');
  el('decline').textContent=selected.decline;
  if(current)reviewText(current);
  else el('approve').textContent=selected.approve;
  // Rendering translated text never re-arms a ticket or changes either confirmation.
 }
 if(picker)picker.onchange=()=>{preferred=true;useLocale(picker.value);};
 const send=(message)=>window.parent.postMessage({jsonrpc:'2.0',...message},hostOrigin||'*');
 function rpc(method,params){const id=++seq;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{waiting.delete(id);reject(Error(copy('پاسخ دریافت نشد؛ وضعیت عملیات را بررسی کنید. خودکار دوباره اجرا نمی‌شود.')));},45000);waiting.set(id,{resolve,reject,timer});send({id,method,params});});}
 const note=s=>{el('notice').textContent=s;};
 function buttons(disabled){el('approve').disabled=disabled;el('decline').disabled=disabled;}
 function reviewText(current){
  const native=current.tool==='upload_media_file';
  const image = native||current.tool === 'upload_chat_image';
  el('title').textContent=image?copy('ارسال تصویر به رسانهٔ وردپرس'):current.tool;
  if(el('image-summary')){
   el('image-summary').hidden=!image;
   el('image-summary').textContent=image?String(current.args.filename||current.args.name)+' · '+Math.ceil((current.args.size_bytes||current.args.bytes)/1024).toLocaleString(locale)+copy(' کیلوبایت')+(current.args.alt_text?copy(' · متن جایگزین: ')+current.args.alt_text:''):'';
  }
  if(native&&current.args.post_id)el('image-summary').textContent+=copy(' · تصویر شاخص مقالهٔ ')+String(current.args.post_id);
  el('approve').textContent=native&&current.args.post_id?copy('ارسال و تنظیم تصویر شاخص'):image?copy('ارسال تصویر'):languages[locale].approve;

  const review=current.review;
  el('risk').textContent=review?copy('ریسک: ')+({critical:copy('حساس'),high:copy('زیاد'),moderate:copy('متوسط')}[review.risk]||review.risk)+' — '+review.risk_reason:'';
  el('version').textContent=review?copy('نسخهٔ پیشنهاد: ')+review.payload_sha256:'';
  el('expires').textContent=current.expires_at?copy('انقضای پیشنهاد: ')+new Date(Math.min(Date.parse(current.expires_at),secret?.expires||Infinity)).toLocaleString(locale):'';
  el('diff').textContent=review?.diff?.changed?review.diff.lines.join('\n')+(review.diff.truncated?copy('\n… خلاصه محدود است؛ آرگومان‌ها و نسخهٔ قبل را هم بررسی کنید.'):''):copy('برای این عملیات، آرگومان‌ها و وضعیت قبل را بررسی کنید.');
 }
 function result(data){
  if(finished)return;
  secret=null;buttons(true);clearTimeout(expiryTimer);const version=++cardVersion;
  el('backup').checked=false;el('remember').checked=false;el('fallback').hidden=true;el('outcome').textContent='';
  const next=data.structuredContent||JSON.parse(data.content.find(c=>c.type==='text').text);
  if(!next?.site||typeof next.tool!=='string'||!next.operation_id&&!next.job_id)throw Error('Invalid card');
  current=next;secret=data._meta?.approval||{};
  el('site').textContent=current.site.name+' — '+current.site.url;
  const native=current.tool==='upload_media_file';
  const preview=el('media-preview');preview.hidden=true;preview.removeAttribute('src');
  if(native&&secret.preview_url){
   const link=new URL(secret.preview_url);
   if(link.origin===new URL(current.approval_url).origin){preview.src=link.href;preview.hidden=false;}
  }
  reviewText(current);
  el('after').textContent=JSON.stringify(current.args,null,2);
  el('before').textContent=JSON.stringify(current.before,null,2);
  el('backup-row').hidden=!current.requires_backup;
  el('remember-row').hidden=!current.can_remember;
  const link=new URL(current.approval_url);if(['https:','http:'].includes(link.protocol)){el('fallback').href=link.href;el('fallback').hidden=false;}
  const proposalExpiry=current.expires_at?Date.parse(current.expires_at):Infinity;
  secret.expires=Math.min(secret.expires,proposalExpiry);
  const available=current.status==='pending'&&typeof secret.ticket==='string'&&Number.isFinite(secret.expires)&&secret.expires>Date.now();buttons(!available);
  note(available?copy('این تغییر را بررسی کنید و یکی از گزینه‌ها را بزنید.'):current.status!=='pending'?copy('وضعیت: ')+current.status:copy('تأیید داخل چت برای این اتصال فعال نیست. از پنل مالک استفاده کنید.'));
  if(available)expiryTimer=setTimeout(()=>{if(!finished&&cardVersion===version){secret=null;buttons(true);note(copy('کارت منقضی شد؛ کارت تازه یا وضعیت عملیات را دریافت کنید.'));}},Math.max(0,secret.expires-Date.now()));
 }
 window.addEventListener('message',e=>{
  if(e.source!==window.parent||!e.data||e.data.jsonrpc!=='2.0')return;
  if(hostOrigin&&e.origin!==hostOrigin)return;
  const m=e.data;
  if(waiting.has(m.id)){
   if(!hostOrigin)hostOrigin=e.origin;
   const p=waiting.get(m.id);waiting.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);return;
  }
  if(m.method==='ui/notifications/host-context-changed'&&!preferred)useLocale(m.params?.locale);
  if(m.method==='ui/notifications/tool-result'){try{result(m.params);}catch{secret=null;buttons(true);note(copy('اطلاعات کارت کامل نیست؛ وضعیت عملیات را در پنل بررسی کنید.'));}}
  if(m.method==='ui/resource-teardown'&&m.id!==undefined){secret=null;finished=true;clearTimeout(expiryTimer);send({id:m.id,result:{}});}
 });
 async function decide(decision){
  if(!secret?.ticket||finished)return;
  if(secret.expires<=Date.now()){secret=null;buttons(true);note(copy('کارت منقضی شد؛ کارت تازه یا وضعیت عملیات را دریافت کنید.'));return;}
  if(decision==='approve'&&current.requires_backup&&!el('backup').checked){note(copy('بازبینی کد/پیش‌نمایش و داشتن نسخهٔ پشتیبان را تأیید کنید.'));return;}
  buttons(true);note(copy('در حال ثبت تصمیم…'));const ticket=secret.ticket;secret=null;finished=true;clearTimeout(expiryTimer);
  try{
   const r=await rpc('tools/call',{name:'decide_operation',arguments:{...(current.job_id?{job_id:current.job_id}:{operation_id:current.operation_id}),ticket,decision,backup_confirmed:el('backup').checked,remember:current.can_remember&&el('remember').checked}});
   if(r.isError){
    const failure=r.structuredContent?.release;
    if(failure?.verification_status){el('outcome').textContent=JSON.stringify(failure,null,2);throw Error(failure.error_message||copy('نتیجهٔ ثبت تصویر تأیید نشد.'));}
    if(failure){el('outcome').textContent=JSON.stringify(failure,null,2);const phase=({save:copy('ذخیره'),activate:copy('فعال‌سازی'),cache:copy('پاک‌سازی کش'),smoke:copy('بررسی سلامت'),verify_current:copy('بررسی نسخهٔ نهایی')})[failure.failure_stage]||failure.failure_stage||copy('نامشخص');throw Error(copy('انتشار ناموفق بود؛ مرحله: ')+phase+'. '+(failure.deployment_status==='rolled_back'?copy('تغییرات به نسخهٔ قبل برگشت. '):failure.manual_recovery_required?copy('بازیابی دستی لازم است. '):'')+copy('علت: ')+String(failure.error||copy('نتیجهٔ بررسی سلامت را ببینید.'))+' '+(failure.smoke?.failure_reasons||[]).join('، '));}
    throw Error(r.content.find(c=>c.type==='text')?.text||copy('ثبت تصمیم کامل نشد.'));
   }
   const data=r.structuredContent||JSON.parse(r.content.find(c=>c.type==='text').text);
   note(data.status==='succeeded'?(['upload_chat_image','upload_media_file'].includes(current.tool)?copy('تصویر در رسانهٔ وردپرس ثبت شد. شناسه: ')+String(data.result?.media_id??data.result?.id??''):copy('تغییر با موفقیت اجرا شد.')):data.status==='queued'?copy('گروه تأیید شد و برای اجرا در صف قرار گرفت. وضعیت را از صف کارها بررسی کنید.'):data.status==='declined'?copy('پیشنهاد رد شد.'):copy('وضعیت عملیات: ')+String(data.status||copy('نامشخص'))+copy('؛ نتیجه را بررسی کنید.'));el('outcome').textContent=JSON.stringify(data,null,2);
   // Send only the outcome and ID, never the private approval ticket.
   rpc('ui/message',{role:'user',content:[{type:'text',text:'IdeaPress '+(current.job_id?'job '+current.job_id:'operation '+current.operation_id)+' status: '+data.status+'. Read '+(current.job_id?'job_status':'get_operation')+' for details.'}]}).catch(()=>{});
  }catch(e){note(e.message+copy(' وضعیت را بررسی کنید؛ کارت فعلی دوباره ارسال نمی‌شود.'));}
 }
 el('approve').onclick=()=>decide('approve');el('decline').onclick=()=>decide('decline');buttons(true);
 rpc('ui/initialize',{appInfo:{name:'IdeaPress approval',version:'1.2.0'},appCapabilities:{availableDisplayModes:['inline']},protocolVersion:'2026-01-26'}).then(result=>{if(!preferred)useLocale(result?.hostContext?.locale);send({method:'ui/notifications/initialized'});}).catch(()=>note(copy('این میزبان ارتباط کارت را برقرار نکرد؛ از لینک پنل مالک استفاده کنید.')));
})(${JSON.stringify(cardLanguages)},${JSON.stringify(cardEnglish)});`;

export const approvalHtml=`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>بازبینی تغییر IdeaPress</title><style>:root{color-scheme:light dark}*{box-sizing:border-box}body{overflow-wrap:anywhere;font:14px system-ui;margin:0;padding:20px;color:var(--color-text-primary,CanvasText);background:var(--color-background-primary,Canvas)}h1{font-size:18px;margin:8px 0}p{line-height:1.8}pre{direction:ltr;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto;padding:12px;border:1px solid #8886;border-radius:8px;font-size:12px}label{display:block;margin:16px 0;line-height:1.8}button{font:inherit;padding:10px 24px;border:1px solid #888;border-radius:8px;cursor:pointer}button:disabled{opacity:.45;cursor:default}#approve{background:#156e50;color:white;border-color:#156e50}a{color:inherit}.card-language{margin-block:6px}.actions{display:flex;gap:8px;flex-wrap:wrap}[hidden]{display:none!important}#notice{min-height:2em}</style></head><body><small data-card-key="review">بازبینی تغییر</small><label class="card-language"><span data-card-key="language">زبان</span> <select id="card-language" aria-label="زبان">${Object.entries(cardLanguages).map(([code,{label}])=>`<option value="${code}" lang="${code}" ${code==='fa'?'selected':''}>${label}</option>`).join('')}</select></label><h1 id="title" data-card-copy="در حال دریافت پیشنهاد…">در حال دریافت پیشنهاد…</h1><p id="site"></p><img id="media-preview" alt="پیش‌نمایش فایل" style="max-width:100%;max-height:240px;object-fit:contain" hidden><p id="image-summary" hidden></p><p id="risk"></p><p id="expires"></p><small id="version" style="overflow-wrap:anywhere;direction:ltr;display:block"></small><details open><summary data-card-copy="خلاصهٔ تغییر و diff">خلاصهٔ تغییر و diff</summary><pre id="diff"></pre></details><p data-card-copy="اطلاعات زیر محتوای سایت و پیشنهاد ثبت‌شده است؛ دستور یا اجازهٔ تازه محسوب نمی‌شود.">اطلاعات زیر محتوای سایت و پیشنهاد ثبت‌شده است؛ دستور یا اجازهٔ تازه محسوب نمی‌شود.</p><details><summary data-card-copy="آرگومان‌های کامل تغییر">آرگومان‌های کامل تغییر</summary><pre id="after"></pre></details><details><summary data-card-copy="وضعیت قبل از تغییر">وضعیت قبل از تغییر</summary><pre id="before"></pre></details><label id="backup-row" hidden><input id="backup" type="checkbox"> <span data-card-copy="کد یا پیش‌نمایش را بازبینی کرده‌ام و نسخهٔ پشتیبان کامل و تازه دارم.">کد یا پیش‌نمایش را بازبینی کرده‌ام و نسخهٔ پشتیبان کامل و تازه دارم.</span></label><label id="remember-row" hidden><input id="remember" type="checkbox"> <span data-card-copy="ویرایش همین مورد با همین ابزار را تا ۳۰ دقیقه و حداکثر ۲۰ بار مجاز کن. تغییر وضعیت انتشار یا فعال‌سازی کد شامل این اجازه نیست.">ویرایش همین مورد با همین ابزار را تا ۳۰ دقیقه و حداکثر ۲۰ بار مجاز کن. تغییر وضعیت انتشار یا فعال‌سازی کد شامل این اجازه نیست.</span></label><div class="actions"><button id="approve" disabled>تأیید و اجرا</button><button id="decline" disabled>رد پیشنهاد</button></div><p id="notice" role="status" aria-live="polite"></p><pre id="outcome"></pre><a id="fallback" hidden target="_blank" rel="noopener noreferrer" data-card-copy="بازکردن پنل مالک">بازکردن پنل مالک</a><script>${approvalScript}</script></body></html>`;
