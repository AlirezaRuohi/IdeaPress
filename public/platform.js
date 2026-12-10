import { apiPath } from './workspace.js';
import {syncChoices} from './selects.js';
let targets=[];
const labels={requests:'درخواست‌های پذیرفته‌شده',d1_reads:'ردیف خواندن D1 — رزروشده',d1_writes:'ردیف نوشتن D1 — رزروشده',browser_ms:'زمان مرورگر — میلی‌ثانیه',queue_ops:'عملیات صف — رزروشده'};
const states={planned:'منتظر تأیید',queued:'در صف',running:'در حال اجرا',paused:'متوقف',quota_paused:'توقف به دلیل سهمیه',queue_paused:'صف در دسترس نیست',completed:'پایان‌یافته',cancelled:'لغوشده'};
function usageCard(key,label,q,fa){
 const used=q.used_or_reserved[key]||0, allocated=q.allocated[key];
 return `<section class="card"><div class="usage-row"><h3>${label}</h3><strong>${fa(allocated?Math.floor(100*used/allocated):0)}٪</strong></div>
 <progress class="usage-track" aria-label="${label}" value="${used}" max="${allocated||1}"></progress>
 <div class="usage-row usage-caption"><span>${fa(used)} از ${fa(allocated)}</span><span>${fa(q.remaining[key])} باقی‌مانده</span></div>
 <p class="usage-caption">سقف مرجع Cloudflare: ${fa(q.reference_limits[key])}</p></section>`;
}
export async function renderPlatform(view,c){const {api,esc,fa,intro,selected,sites}=c,main=document.querySelector('#main');
 if(view==='permissions'){
  main.innerHTML=intro('دسترسی دستیار','روش تأیید تغییرات','برای هر سایت و اتصال جداگانه تنظیم کنید. ذخیرهٔ تنظیمات، اجازه‌های موقت و کارت‌های قبلی همان اتصال را باطل می‌کند.');
  if(!selected){main.innerHTML+='<div class="card">ابتدا یک سایت انتخاب کنید.</div>';return true;}
  const [policies,clients]=await Promise.all([api('/approval-policies/'+selected),api('/clients')]);
  const actors=[{actor:'owner',name:'پنل مالک و دستیار داخلی'},{actor:'mcp/static-token',name:'Codex با توکن ثابت'},{actor:'mcp/stdio',name:'Codex محلی با stdio'},...clients.map(x=>({actor:'mcp/'+x.id,name:x.name||x.client_name||x.id}))];
  main.innerHTML+=`<div class="card"><p><strong>حالت متعادل:</strong> ایجاد و ویرایش پیش‌نویس، فایل قالب آزمایشی، اطلاعات رسانه، تأیید/نگه‌داشتن دیدگاه، ایجاد دسته و ذخیرهٔ کد غیرفعال بدون توقف داخلی انجام می‌شود. وضعیت و نسخهٔ قبلی همچنان ثبت می‌شود.</p><p><strong>تغییرات حساس:</strong> انتشار، فعال‌سازی کد، حذف، نصب و به‌روزرسانی، تنظیمات، REST و CLI همچنان به تأیید نیاز دارند.</p><p>تأیید داخل چت یعنی به برنامهٔ انتخاب‌شده برای نمایش تصمیم انسانی اعتماد می‌کنید. کارت در میزبان‌های سازگار نمایش داده می‌شود؛ پیام‌های تأیید خود ChatGPT تابع تنظیمات آن هستند.</p></div>`+actors.map((a,i)=>{const p=policies.find(x=>x.actor===a.actor)||{};return `<form class="card policy-form" data-actor="${esc(a.actor)}"><h2>${esc(a.name)}</h2><label>کارهای ساده<select name="mode"><option value="strict" ${p.mode!=='balanced'?'selected':''}>هر تغییر با تأیید جداگانه</option><option value="balanced" ${p.mode==='balanced'?'selected':''}>متعادل (پیشنهادی) — اجرای کارهای کم‌خطر با اجازهٔ قبلی</option></select></label>${a.actor!=='owner'?`<label class="check"><input name="inline_enabled" type="checkbox" ${p.inline_enabled?'checked':''}> تأیید انسانی داخل چت برای همین اتصال و سایت</label>`:''}<button class="primary">ذخیرهٔ اجازه و لغو اجازه‌های موقت قبلی</button></form>`;}).join('');
  for(const f of document.querySelectorAll('.policy-form'))f.onsubmit=e=>{e.preventDefault();c.execute(async()=>{await api('/approval-policies/'+selected,{actor:f.dataset.actor,mode:f.elements.mode.value,inline_enabled:!!f.elements.inline_enabled?.checked},'PUT');c.notify('روش تأیید ذخیره شد. کارت‌ها و اجازه‌های موقت قبلی باطل شدند.');},e.submitter);};return true;
 }
 if(view==='snippets'){
  main.innerHTML=intro('داخل IdeaPress','کدهای اختصاصی','PHP، CSS، JavaScript، HTML و متن؛ ذخیرهٔ غیرفعال و نگهداری نسخهٔ قبل. WPCode لازم نیست.');
  if(!selected){main.innerHTML+='<div class="card">ابتدا یک سایت انتخاب کنید.</div>';return true;}
  const loc=await api('/tools/snippet_locations',{site_id:selected});
  let current=null,snippetPage=1;
  main.innerHTML+=`<div class="card"><p>توقف اضطراری در wp-config.php: <code dir="ltr">define('IDEAPRESS_DISABLE_SNIPPETS', true);</code></p>${loc.disabled?'<p class="error">اجرای کدها با کلید اضطراری متوقف شده است.</p>':''}<label>اسنیپت‌های موجود<select id="native-list"></select></label><div class="actions"><button id="native-next" class="secondary">صفحهٔ بعد</button><button id="native-new" class="secondary">کد تازه</button></div></div><form id="native-form" class="card"><label>عنوان<input name="title" required maxlength="200"></label><label>نوع کد<select name="code_type">${Object.keys(loc.locations).map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select></label><label>محل اجرا<select name="location"></select></label><label>اولویت اجرا<input name="priority" type="number" min="1" max="100" value="20"></label><details><summary>تنظیم PHP action hook</summary><label>Hook<input name="hook" value="init" dir="ltr"></label><label>Contextها با ویرگول<input name="contexts" value="frontend" dir="ltr"></label><label>تعداد آرگومان<input name="accepted_args" type="number" min="0" max="10" value="0"></label><p>فقط با محل php_hook استفاده می‌شود. آرگومان‌ها در $args هستند؛ REST/AJAX/cron نیازمند آزمون جدا هستند.</p></details><label>کد<textarea name="code" dir="ltr" rows="18" maxlength="200000" style="font-family:monospace"></textarea></label><p id="native-state"></p><button class="primary">ذخیرهٔ غیرفعال</button><details><summary>ذخیره و انتشار با یک تأیید</summary><label>مسیر عمومی بررسی سلامت<input name="health_path" value="/" dir="ltr" maxlength="1000"></label><label>متن مورد انتظار (اختیاری)<input name="health_contains" maxlength="1000"></label>${(loc.cache_actions||[]).map(x=>`<label class="check"><input type="checkbox" name="release_cache" value="${esc(x)}"> پاک‌سازی ${esc(x)} در همین انتشار و بازگردانی احتمالی</label>`).join('')}<button type="button" id="native-release" class="secondary">اعتبارسنجی و پیشنهاد انتشار</button><p>نسخهٔ دقیق کد، کش و بررسی سلامت در یک پیشنهاد تأیید می‌شود. کد مدیریتی به بررسی Staging جدا نیاز دارد.</p></details><div id="native-actions" class="actions" hidden><button type="button" class="secondary" id="native-activate">پیشنهاد فعال‌سازی</button><button type="button" class="secondary" id="native-stop">توقف اجرا</button><button type="button" class="danger" id="native-delete">پیشنهاد انتقال به زباله‌دان</button></div><label>نسخه‌های قبل<select id="native-revisions"></select></label><button type="button" id="native-restore" class="secondary">پیشنهاد بازگردانی نسخه</button></form>`;
  const f=document.querySelector('#native-form'),select=document.querySelector('#native-list');
  const locations=()=>{f.elements.location.innerHTML=(loc.locations[f.elements.code_type.value]||[]).map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');};f.elements.code_type.onchange=locations;
  const show=s=>{current=s;f.elements.title.value=s?.title||'';f.elements.code_type.value=s?.code_type||'css';locations();if(s)f.elements.location.value=s.location;f.elements.code.value=s?.code||'';f.elements.priority.value=s?.priority||20;f.elements.hook.value=s?.hook||'init';f.elements.contexts.value=(s?.contexts||['frontend']).join(',');f.elements.accepted_args.value=s?.accepted_args||0;document.querySelector('#native-actions').hidden=!s;document.querySelector('#native-state').textContent=s?(s.active?'فعال':'غیرفعال')+(s.last_error?' — '+s.last_error:''):'';syncChoices(f.elements.code_type);document.querySelector('#native-revisions').innerHTML='<option value="">یک نسخه انتخاب کنید</option>'+(s?.backups||[]).map(b=>`<option value="${b.id}">${esc(b.created)} — ${b.id}</option>`).join('');};
  const load=async()=>{const list=await api('/tools/list_snippets',{site_id:selected,page:snippetPage});select.innerHTML='<option value="">انتخاب کد…</option>'+list.items.map(x=>`<option value="${x.id}">${esc(x.title)} — ${x.active?'فعال':'غیرفعال'}</option>`).join('');document.querySelector('#native-next').disabled=!list.next_page;};await load();show(null);
  select.onchange=()=>c.execute(async()=>show(select.value?await api('/tools/get_snippet',{site_id:selected,id:Number(select.value)}):null));
  document.querySelector('#native-new').onclick=()=>{select.value='';syncChoices(select);show(null);};document.querySelector('#native-next').onclick=()=>c.execute(async()=>{snippetPage++;await load();});
  const perform=async(name,args)=>{const result=await api('/tools/'+name,{site_id:selected,...args});c.notify(result.status==='succeeded'?'تغییر اجرا شد.':'پیشنهاد ثبت شد؛ از بخش درخواست‌ها تأیید کنید.');if(result.status==='succeeded'){const s=result.result?.snippet;if(s){show(s);await load();select.value=String(s.id);syncChoices(select);}}};
  const hookFields=()=>f.elements.location.value==='php_hook'?{hook:f.elements.hook.value,contexts:f.elements.contexts.value.split(',').map(s=>s.trim()).filter(Boolean),accepted_args:Number(f.elements.accepted_args.value)}:{};
  f.onsubmit=e=>{e.preventDefault();c.execute(()=>perform('save_snippet',{...(current?{id:current.id,base_hash:current.hash}:{}),title:f.elements.title.value,code_type:f.elements.code_type.value,location:f.elements.location.value,...hookFields(),code:f.elements.code.value,priority:Number(f.elements.priority.value)}),e.submitter);};
  for(const [button,name] of [['native-activate','activate_snippet'],['native-stop','deactivate_snippet'],['native-delete','delete_snippet']])document.getElementById(button).onclick=e=>c.execute(async()=>{if(!current)throw Error('ابتدا کد ذخیره‌شده را انتخاب کنید.');if(name==='activate_snippet'&&['title','code','code_type','location'].some(k=>f.elements[k].value!==current[k]))throw Error('ابتدا تغییرات را ذخیره کنید؛ فعال‌سازی روی نسخهٔ ذخیره‌شده انجام می‌شود.');if(name==='activate_snippet'&&current.location==='php_hook'&&JSON.stringify(hookFields())!==JSON.stringify({hook:current.hook,contexts:current.contexts,accepted_args:current.accepted_args}))throw Error('ابتدا تنظیمات Hook را ذخیره کنید.');if(name==='activate_snippet'&&Number(f.elements.priority.value)!==current.priority)throw Error('ابتدا اولویت را ذخیره کنید.');await perform(name,{id:current.id,base_hash:current.hash});},e.target);
  document.querySelector('#native-release').onclick=e=>c.execute(async()=>{const args={site_id:selected,...(current?{id:current.id,base_hash:current.hash}:{}),title:f.elements.title.value,code_type:f.elements.code_type.value,location:f.elements.location.value,...hookFields(),code:f.elements.code.value,priority:Number(f.elements.priority.value),health_path:f.elements.health_path.value,health_contains:f.elements.health_contains.value,cache_actions:[...f.querySelectorAll('[name="release_cache"]:checked')].map(x=>x.value)};const preview=await api('/tools/preview_snippet',args);await perform('deploy_snippet',{...args,review_hash:preview.review_hash});},e.target);
  document.querySelector('#native-restore').onclick=e=>c.execute(async()=>{const revision_id=Number(document.querySelector('#native-revisions').value);if(!current||!revision_id)throw Error('کد و نسخهٔ قبل را انتخاب کنید.');await perform('restore_snippet',{id:current.id,base_hash:current.hash,revision_id});},e.target);return true;
 }
 if(view==='quota'){const [q,p,catalog]=await Promise.all([api('/quota'),api('/profile'),api('/catalog')]);main.innerHTML=intro('حساب و منابع','سهمیه و اتصال‌ها','سهمیه در ابتدای هر روز UTC تازه می‌شود.')+(q.allocated?`<div class="card"><p>ظرفیت تقریبی باقی‌مانده برای درخواست خواندن ساده: <strong>${fa(q.approximate_read_calls_remaining)}</strong></p><p class="muted">بودجهٔ این نصب بر پایهٔ ${fa(q.share_percent)}٪ سقف پلن رایگان تنظیم شده است. مصرف D1 و صف تخمینی و محافظه‌کارانه رزرو می‌شود؛ این اعداد مصرف کل حساب Cloudflare نیستند.</p></div><div class="grid">${Object.entries(labels).map(([key,label])=>usageCard(key,label,q,fa)).join('')}</div><div class="card"><h3>فضای دیتابیس</h3><p>${q.database_storage?.bytes?fa(Math.round(q.database_storage.bytes/1000000)):'نامشخص'} از ${fa(Math.round(q.database_storage?.allocated_bytes/1000000))} مگابایت</p><p class="muted">سقف پلن رایگان برای هر دیتابیس ۵۰۰ مگابایت است. فضای ذخیره‌سازی روزانه تازه نمی‌شود.</p></div><p class="muted">تازه‌سازی: ${new Date(q.reset_at).toLocaleString('fa-IR')} · محدودیت CPU هر درخواست مستقل است.</p>`:'<p>بودجهٔ منابع تنظیم نشده است.</p>')+`<div class="card"><h2>وضعیت امکانات</h2><p>نسخهٔ سرور: ${esc(catalog.server_version)} · ابزارهای مدل: ${fa(catalog.model_tool_count??catalog.tool_count)} · کنترل خصوصی کارت: ${fa(catalog.app_only_tool_count||0)}</p><p>صف پس‌زمینه: ${p.background_jobs?'آماده':'نیازمند تنظیم'} · Unsplash: ${p.unsplash_configured?'آماده':'نیازمند کلید سرویس'}</p><p class="muted">اگر ابزارها در ChatGPT به‌روز نشده‌اند، ابتدا نسخهٔ سرور را بررسی کنید. در صورت وجود گزینهٔ تازه‌سازی، فهرست ابزارها را دوباره بارگیری کنید.</p></div>`;return true;}
 if(view==='updates'){main.innerHTML=intro('نگهداری سایت‌ها','به‌روزرسانی‌ها','بررسی اولیه تغییری ایجاد نمی‌کند. نسخهٔ مقصد هر به‌روزرسانی در پیشنهاد ثبت می‌شود.')+`<form id="updates-form" class="card"><h2>انتخاب سایت‌ها</h2>${sites.map(s=>`<label class="check"><input name="sites" type="checkbox" value="${esc(s.id)}" ${s.id===selected?'checked':''}>${esc(s.name)}</label>`).join('')}<button class="secondary">بررسی بدون تغییر</button></form><div id="update-results"></div>`;document.querySelector('#updates-form').onsubmit=e=>{e.preventDefault();c.execute(async()=>{const ids=new FormData(e.target).getAll('sites');if(!ids.length||ids.length>10)throw Error('بین یک تا ده سایت انتخاب کنید.');const plan=await api('/tools/plan_updates',{site_ids:ids});targets=[];document.querySelector('#update-results').innerHTML=plan.sites.map(s=>{if(s.error)return `<div class="card error">${esc(sites.find(x=>x.id===s.site_id)?.name)}: ${esc(s.error)}</div>`;const i=s.inventory,rows=[];for(const kind of ['plugin','theme'])for(const p of i[kind==='plugin'?'plugins':'themes']||[])if(p.update_version)rows.push({site_id:s.site_id,kind,item:p.id,target_version:p.update_version,label:(p.name||p.id)+' '+p.version+' ← '+p.update_version});for(const core of i.core_updates||[])rows.push({site_id:s.site_id,kind:'core',target_version:core.version,locale:core.locale,label:'WordPress '+i.wordpress+' ← '+core.version});return `<div class="card"><h2>${esc(sites.find(x=>x.id===s.site_id)?.name)}</h2><p>WordPress ${esc(i.wordpress)}</p>${rows.map(r=>{const n=targets.push(r)-1;return `<label class="check"><input type="checkbox" class="update-choice" value="${n}">${esc(r.label)}</label>`;}).join('')||'<p>پیشنهاد به‌روزرسانی در حافظهٔ وردپرس ثبت نشده است.</p>'}<button class="secondary" data-action="refresh-update-offers" data-id="${esc(s.site_id)}">پیشنهاد بررسی تازهٔ نسخه‌ها</button></div>`;}).join('')+`<button class="primary" data-action="plan-selected-updates">ثبت پیشنهاد برای موارد انتخاب‌شده</button>`;},e.submitter);};return true;}
 if(view==='jobs'){const rows=await api('/fleets');main.innerHTML=intro('عملیات گروهی','صف کارها','بعد از تأیید، کار در سرور ادامه پیدا می‌کند و بستن این صفحه آن را متوقف نمی‌کند.')+`<div class="stack">${rows.map(j=>`<div class="card"><div class="row"><strong>${fa(j.operations.length)} عملیات</strong><span>${esc(states[j.state]||j.state)}</span></div><p>${new Date(j.created).toLocaleString('fa-IR')}</p><p>انجام‌شده: ${fa(j.progress?.succeeded||0)} از ${fa(j.operations.length)} · ناموفق: ${fa(j.progress?.failed||0)}</p><progress style="width:100%" value="${(j.progress?.succeeded||0)+(j.progress?.failed||0)}" max="${j.operations.length||1}"></progress>${j.last_error?`<p class="error">${esc(j.last_error)}</p>`:''}<div class="actions"><button class="secondary" data-action="review-fleet" data-id="${esc(j.id)}">جزئیات و اجرای گروه</button>${['queued','running'].includes(j.state)?`<button class="secondary" data-action="pause-job" data-id="${esc(j.id)}">توقف</button>`:''}${!['completed','cancelled'].includes(j.state)?`<button class="danger" data-action="cancel-job" data-id="${esc(j.id)}">لغو موارد منتظر</button>`:''}</div></div>`).join('')||'<div class="card">هنوز کاری ثبت نشده است.</div>'}</div>`;return true;}
 if(view==='uploads'){const u=new URL(location.href),id=u.searchParams.get('upload');main.innerHTML=intro('رسانهٔ وردپرس','ارسال تصویر','JPEG، PNG، GIF یا WebP تا ۲ مگابایت برای هر تصویر.')+(!id?`<div class="grid"><section class="card"><h2>پیوست در ChatGPT</h2><p>تصویر را به پیام پیوست کنید و از IdeaPress بخواهید آن را به رسانهٔ سایت مشخصی بفرستد. درخواست را در چت یا در پنل تأیید کنید.</p><button class="secondary" data-view="approvals">مشاهدهٔ درخواست‌ها</button></section><section class="card"><h2>ارسال از دستگاه</h2><p>تصویر و متن جایگزین را برای سایت انتخاب‌شده وارد کنید.</p><button class="primary" data-action="request-local-upload">انتخاب تصویر</button></section></div>`:`<form id="upload-form" class="card"><label>تصویر<input id="local-image" type="file" accept="image/jpeg,image/png,image/gif,image/webp" required></label><img id="upload-preview" alt="پیش‌نمایش تصویر انتخاب‌شده" hidden><label>متن جایگزین<input id="upload-alt" maxlength="2000"></label><button class="primary">تأیید و ارسال به وردپرس</button><progress id="upload-progress" aria-label="ارسال تصویر به وردپرس" hidden></progress><p id="upload-state" role="status"></p></form>`);if(!id)return true;
  const form=document.querySelector('#upload-form');
  const state=document.querySelector('#upload-state');
  const progress=document.querySelector('#upload-progress');
  const fileInput=document.querySelector('#local-image');
  const image=document.querySelector('#upload-preview');
  const submit=form.querySelector('button.primary');
  const captions={waiting:'آمادهٔ انتخاب تصویر',uploading:'در حال ثبت تصویر در وردپرس',failed:'ارسال کامل نشد',expired:'مهلت ارسال به پایان رسیده است',uncertain:'نتیجهٔ ارسال قطعی نیست. رسانه‌های وردپرس را بررسی کنید.'};
  function show(data){
   form.dataset.uploadState=data.state;
   state.textContent=data.state==='succeeded'?'تصویر در وردپرس ثبت شد. شناسهٔ رسانه '+data.result.id:captions[data.state]||data.state;
   submit.disabled=data.state!=='waiting';
  }
  show(await api('/uploads/'+id));
  fileInput.onchange=()=>{
   const old=image.getAttribute('src');
   if(old)URL.revokeObjectURL(old);
   const file=fileInput.files[0];
   image.hidden=!file;
   if(file)image.src=URL.createObjectURL(file);
   else image.removeAttribute('src');
  };
  form.onsubmit=e=>{
   e.preventDefault();
   c.execute(async()=>{
    const file=fileInput.files[0];
    if(!file||file.size>2097152)throw Error('یک تصویر تا ۲ مگابایت انتخاب کنید.');
    state.textContent='در حال ارسال تصویر…';
    progress.hidden=false;
    form.dataset.uploadState='transferring';
    try{
     const response=await fetch(apiPath('/uploads/'+encodeURIComponent(id)+'/file?token='+encodeURIComponent(u.searchParams.get('token')||'')),{
      method:'POST',
      headers:{'content-type':file.type,'x-file-name':encodeURIComponent(file.name),'x-alt-text':encodeURIComponent(document.querySelector('#upload-alt').value)},
      body:file,
     });
     const data=await response.json();
     if(!response.ok)throw Error(data.error||'ارسال کامل نشد.');
     show(data);
     u.searchParams.delete('token');
     history.replaceState(null,'',u);
     c.notify('تصویر با موفقیت ثبت شد.');
    }catch(error){
     show(await api('/uploads/'+id));
     throw error;
    }finally{
     progress.hidden=true;
    }
   },submit).finally(()=>{submit.disabled=form.dataset.uploadState!=='waiting';});
  };
  return true;
 }
 return false;
}
export async function platformAction(a,b,c){const {api,notify,render,selected}=c;
 if(a==='plan-selected-updates'){const chosen=[...document.querySelectorAll('.update-choice:checked')].map(x=>{const {label,...target}=targets[Number(x.value)];return target;});if(!chosen.length||chosen.length>10)throw Error('بین یک تا ده به‌روزرسانی انتخاب کنید.');await api('/tools/fleet_updates',{targets:chosen});notify('پیشنهاد گروهی ثبت شد. جزئیات را در صف کارها بررسی کنید.');location.hash='jobs';return true;}
 if(a==='refresh-update-offers'){await api('/tools/refresh_updates',{site_id:b.dataset.id});notify('پیشنهاد بررسی نسخه‌ها ثبت شد؛ آن را در درخواست‌ها تأیید کنید.');return true;}
 if(a==='pause-job'||a==='cancel-job'){await api('/fleets/'+b.dataset.id+'/'+(a==='pause-job'?'pause':'cancel'),{});await render();return true;}
 if(a==='request-local-upload'){if(!selected)throw Error('ابتدا یک سایت انتخاب کنید.');const u=await api('/tools/request_upload',{site_id:selected});location.assign(u.upload_url);return true;}return false;
}
