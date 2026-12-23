import { iconMarkup } from './icons.js';
import { apiPath, workspacePath, workspaceUrl, siteStorageKey } from './workspace.js';
import { copy, language, setupLanguage, t } from './language.js';
import { setupTheme } from './theme.js';
import {startChoices, syncChoices} from './selects.js';
import {renderHelp} from './help.js';
import {renderRequests, requestDetails, requestLabel} from './requests.js';
import {connectionWizard} from './connections.js';
import {renderPlatform,platformAction} from './platform.js';
const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let sites=[],selected=localStorage.getItem(siteStorageKey)||'',view='connect',ops=[],session={},page=1,consent=new URL(location.href).searchParams.get('consent');
let conversationId='',chatBusy=false;
const requestsState={tab:'pending',query:'',site:'all',page:1};
const chatKey=()=> 'ideapress_chat_'+(selected||'general')+workspacePath;
const titles={help:'راهنمای IdeaPress',permissions:'روش تأیید تغییرات',snippets:'کدهای اختصاصی',updates:'به‌روزرسانی‌ها',jobs:'صف کارها',uploads:'ارسال تصویر',quota:'سهمیه و اتصال‌ها',settings:'تنظیمات سایت',assistant:'دستیار',sites:'سایت‌های من',content:'محتوا',theme:'قالب و پیش‌نمایش',approvals:'درخواست‌ها',skills:'راهنمای دستیار',audit:'تاریخچه',connect:'اتصال ChatGPT و Codex'};
const fa=n=>Number(n).toLocaleString(language);
async function api(path,body,method=body===undefined?'GET':'POST'){
 const r=await fetch(apiPath(path),{method,headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});let data;try{data=await r.json();}catch{throw Error('پاسخ سرور قابل خواندن نیست.');}if(!r.ok){if(r.status===401){$('#workspace').hidden=true;if(workspacePath){const signin=new URL('/signin',location.origin);signin.searchParams.set('next',location.pathname+location.search+location.hash);location.replace(signin);}else showPublic();}const error=Error(data.error||'درخواست انجام نشد.');error.status=r.status;error.conversation_id=data.conversation_id;throw error;}return data;
}
const tool=(name,args={})=>{if(name!=='list_sites'&&!selected)throw Error('ابتدا یک سایت را انتخاب کنید.');return api('/tools/'+name,{...(selected?{site_id:selected}:{}),...args});};
function notify(text){$('#toast').textContent=text;$('#toast').hidden=false;clearTimeout(notify.timer);notify.timer=setTimeout(()=>$('#toast').hidden=true,6000);}
function modal(title,html){
 const dialog=$('#modal'),body=$('#modal-body');
 $('#modal-title').textContent=title;
 body.innerHTML=html;
 syncChoices(body);
 if(!dialog.open)dialog.showModal();
 body.scrollTop=0;
}
function intro(_category,title,subtitle,action=''){
 return `<section class="intro"><div><h1>${title}</h1><p>${subtitle}</p></div>${action}</section>`;
}
function empty(title,description,button=''){return `<div class="card empty"><div class="welcome-symbol">${iconMarkup('inbox')}</div><h2>${title}</h2><p>${description}</p>${button}</div>`;}
async function refresh(){[sites,ops]=await Promise.all([api('/sites'),api('/requests')]);if(!sites.some(s=>s.id===selected))selected=sites[0]?.id||'';$('#site-select').innerHTML='<option value="">'+esc(t('chooseSite'))+'</option>'+sites.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');$('#site-select').value=selected;syncChoices($('#site-select'));$('#pending-count').textContent=fa(ops.filter(o=>o.status==='pending'&&o.created>Date.now()-1800000).length);}
async function enter(){session=await api('/session');$('#login').hidden=true;$('#public-help').hidden=true;$('#workspace').hidden=false;await refresh();if(consent){await showConsent();}await render();const query=new URL(location.href).searchParams;const siteUrl=query.get('connect_site'),connectionId=query.get('connection');if(siteUrl||connectionId){await connectionWizard({api,esc,modal,refresh,notify,siteUrl:siteUrl||'',connectionId:connectionId||''});history.replaceState(null,'',workspaceUrl('/#sites'));}}
async function showConsent(){const data=await api('/consent/'+encodeURIComponent(consent));modal('اجازهٔ اتصال دستیار',`<p>برنامهٔ <strong>${esc(data.name)}</strong> درخواست اتصال دارد.</p><p>${esc(data.scope)}</p><p class="muted">نشانی بازگشت</p><pre>${esc(data.redirect)}</pre><div class="banner">این اتصال به همهٔ سایت‌های این فضای شخصی دسترسی خواندن می‌دهد. دسترسی تازه ابتدا فقط خواندن و پیشنهاد است. مالک می‌تواند بعداً برای هر سایت و اتصال، کارهای ساده و تأیید داخل چت را فعال کند.</div><div class="actions"><button class="primary" data-action="consent-allow">اجازهٔ اتصال</button><button class="secondary" data-action="consent-deny">رد درخواست</button></div>`);}
async function render(){
 view=titles[location.hash.slice(1)]?location.hash.slice(1):view;$('#page-name').textContent=t(({approvals:'requests',uploads:'upload',skills:'help',audit:'history',assistant:'help'})[view]||view)??titles[view];document.querySelectorAll('.nav').forEach(x=>{const active=x.dataset.view===view;x.classList.toggle('active',active);if(active)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current');});
 const main=$('#main');
 if(view==='help'){renderHelp(main);return;}
 if(await renderPlatform(view,{api,esc,fa,intro,selected,sites,execute,notify}))return;
 if(view==='assistant'){
 main.innerHTML=intro('فضای ساختن شما','امروز چه چیزی بسازیم؟','اینجا همه‌چیزِ مهم برای تو جمع شده.',`<span class="tag green">${iconMarkup('sparkles')} دستیار وردپرس شما</span>`)+`<div class="stats"><div class="card"><div class="stat-top">سایت‌های متصل <span class="stat-icon">${iconMarkup('globe')}</span></div><div class="stat-number">${fa(sites.length)}</div><div class="stat-note">همه در یک فضای کار</div></div><div class="card"><div class="stat-top">منتظر بررسی شما <span class="stat-icon">${iconMarkup('circle-check')}</span></div><div class="stat-number">${fa(ops.filter(o=>o.status==='pending'&&o.created>Date.now()-1800000).length)}</div><div class="stat-note">پیشنهادهای آمادهٔ اجرا</div></div><div class="card"><div class="stat-top">تغییرات انجام‌شده <span class="stat-icon">${iconMarkup('chart-column')}</span></div><div class="stat-number">${fa(ops.filter(o=>o.status==='succeeded').length)}</div><div class="stat-note">در ۱۰۰ عملیات اخیر</div></div></div><div class="chat-layout"><section class="card chat-card"><div class="chat-top"><span>${iconMarkup('message-square')} گفت‌وگو با IdeaPress</span><span class="tag">${session.ai?'آمادهٔ گفت‌وگو':'نیازمند کلید مدل'}</span></div><div class="chat-body" id="messages"><div class="welcome-symbol">${iconMarkup('sparkles')}</div><h2>از کجا شروع کنیم؟</h2><p>دربارهٔ سایتتان بپرسید یا تغییری که در ذهن دارید را بنویسید.</p><div class="suggestions"><button data-prompt="اطلاعات و وضعیت سایت را بررسی کن">${iconMarkup('globe')} بررسی سایت</button><button data-prompt="یک پیش‌نویس نوشته دربارهٔ معرفی کسب‌وکارم پیشنهاد بده">${iconMarkup('file-text')} نوشتن یک مطلب</button><button data-prompt="وضعیت قالب و پیش‌نمایش را بررسی کن">${iconMarkup('palette')} کار روی قالب</button></div></div><form id="chat-form" class="composer"><div class="composer-box"><textarea id="chat-input" aria-label="پیام شما" placeholder="ایده‌ات را بنویس…" required></textarea><button type="submit" aria-label="ارسال پیام">${iconMarkup('send')}</button></div><div class="composer-note"><span>تغییرات سایت، بعد از بررسی شما اجرا می‌شوند.</span><span>IdeaPress AI</span></div></form></section><aside class="assistant-side"><div class="card side-note"><span class="welcome-symbol">${iconMarkup('layers')}</span><h3>یک ایده، چند قدم ساده</h3><p>از یک نوشتهٔ تازه تا بهتر کردن ظاهر سایت.</p><ol class="steps"><li><b>۱</b>سایتتان را متصل کنید.</li><li><b>۲</b>تغییر موردنظرتان را بگویید.</li><li><b>۳</b>پیشنهاد را بررسی و اجرا کنید.</li></ol></div><div class="card"><span class="note-label">یادداشت کوچک</span><p class="muted" style="margin:10px 0">می‌توانید دستیار دلخواهتان را هم متصل کنید.</p><button class="secondary" data-view="connect">اتصال با MCP ${iconMarkup('arrow-left')}</button></div></aside></div>`;
 $('#chat-form').addEventListener('submit',sendChat);$('#chat-form button').disabled=!session.ai||chatBusy;conversationId=localStorage.getItem(chatKey())||'';await showConversations();if(conversationId)await loadConversation(conversationId);return;
 }
 if(view==='sites'){
 main.innerHTML=intro('سایت‌های شما',t('sites'),copy("سایت وردپرسی خود را اضافه کنید و اتصالش را بررسی کنید.","Add a WordPress site and verify its connection."),'<div class="actions"><button class="primary" data-action="add-site">+ اتصال سایت</button><button class="secondary" data-action="add-site-manual">روش پیشرفته</button><button class="secondary" data-action="connection-metrics">گزارش اتصال‌ها</button></div>')+(sites.length?`<div class="grid">${sites.map(s=>`<article class="card"><div class="row"><h2>${esc(s.name)}</h2><span class="status">ثبت‌شده</span></div><p class="site-url">${esc(s.url)}</p><div class="actions"><button class="secondary" data-action="inspect-site" data-id="${s.id}">بررسی اتصال</button><button class="danger" data-action="disconnect" data-id="${s.id}">قطع اتصال</button></div></article>`).join('')}</div>`:empty('اولین سایت را وصل کنید.','فقط آدرس سایت را وارد کنید و دسترسی را در وردپرس تأیید کنید.','<button class="primary" data-action="add-site">افزودن سایت</button>'));return;
 }
 if(!selected&&['content','theme','settings'].includes(view)){main.innerHTML=empty('ابتدا یک سایت متصل کنید.',copy("سایت‌های شما از اینجا قابل مدیریت خواهند بود.","Manage connected sites here."),'<button class="primary" data-view="sites">سایت‌های من</button>');return;}
 if(view==='settings'){const d=await tool('get_settings');main.innerHTML=intro('سایت شما',t('settings'),copy("تغییرات پس از بررسی شما اعمال می‌شوند.","Changes run after your review."))+`<div class="card"><form id="settings-form"><label>عنوان سایت<input name="title" value="${esc(d.title)}" required></label><label>توضیح کوتاه<textarea name="description">${esc(d.description)}</textarea></label><label>زبان<input name="language" value="${esc(d.language)}" dir="ltr" placeholder="fa_IR"></label><button class="primary">ثبت پیشنهاد</button></form></div>`;$('#settings-form').addEventListener('submit',e=>{e.preventDefault();execute(()=>proposal('save_settings',Object.fromEntries(new FormData(e.target))),e.submitter);});return;}
 if(view==='content'){
 main.innerHTML=intro('محتوای سایت',t('content'),copy("نوشته‌ها، برگه‌ها، رسانه و دیدگاه‌های سایت را مدیریت کنید.","Manage posts, pages, media and comments."),'<button class="primary" data-action="new-content">+ محتوای تازه</button>')+`<div class="card content-toolbar"><select id="resource" aria-label="نوع محتوا"><option value="posts">نوشته‌ها</option><option value="pages">برگه‌ها</option><option value="media">رسانه</option><option value="categories">دسته‌ها</option><option value="tags">برچسب‌ها</option><option value="comments">دیدگاه‌ها</option></select><form id="search-form" class="actions"><input id="search" placeholder="جست‌وجو…" aria-label="جست‌وجو" ><button class="secondary">جست‌وجو</button></form></div><div id="content-table" class="card">در حال دریافت…</div><div class="actions" style="margin-top:15px"><button class="secondary" data-action="previous-page">قبلی</button><span id="page-count" class="tag"></span><button class="secondary" data-action="next-page">بعدی</button></div>`;
 $('#resource').addEventListener('change',()=>{page=1;loadContent().catch(e=>notify(e.message));});$('#search-form').addEventListener('submit',e=>{e.preventDefault();page=1;loadContent().catch(e=>notify(e.message));});await loadContent();return;
 }
 if(view==='approvals'){renderRequests(main,{ops,sites,esc,fa,state:requestsState});return;}
 if(view==='theme'){
 main.innerHTML=intro('جایی برای ایده‌های تازه',t('theme'),copy("روی نسخهٔ جداگانه کار کنید؛ پیش از انتشار، نتیجه را ببینید.","Work in a separate draft and preview it before publishing."))+'<div id="theme-status" class="card">در حال دریافت…</div><div id="file-editor" style="margin-top:20px"></div>';
 const d=await tool('draft_status');
 $('#theme-status').innerHTML=d.exists?`<div class="row"><div><h2>نسخهٔ پیش‌نویس آماده است.</h2><p class="site-url">${esc(d.slug)}</p></div><span class="tag green">قالب فعال هنوز تغییر نکرده</span></div><div class="actions"><a class="secondary" href="${esc(safeHref(d.preview_url))}" target="_blank" rel="noopener noreferrer">مشاهدهٔ پیش‌نمایش ↗</a><button class="secondary" data-action="load-files">فایل‌های قالب</button><button class="primary" data-action="publish-theme">پیشنهاد انتشار</button></div><p class="muted" style="margin:15px 0 0">برای پیش‌نمایش باید در وردپرس وارد شده باشید. لینک ۱۵ دقیقه اعتبار دارد. تنظیمات ذخیره‌شدهٔ ویرایشگر سایت ممکن است ظاهر قالب را تغییر دهند.</p>`:`<h2>آمادهٔ یک تغییر تازه؟</h2><p class="muted">یک نسخه از قالب فعلی ساخته می‌شود تا فایل‌های آن را ویرایش کنید.</p><button class="primary" data-action="create-draft">کپی قالب فعلی</button><button class="secondary" data-action="classic-theme">ساخت قالب تازه</button>${d.previous?'<button class="secondary" data-action="rollback-theme">پیشنهاد بازگشت به قالب قبلی</button>':''}`;return;
 }
 if(view==='audit'){
 const logs=(await api('/audit')).filter(l=>!selected||l.site_id===selected);main.innerHTML=intro('رد پای تغییرات',t('history'),copy("عملیات ثبت‌شده و نتیجهٔ آن‌ها.","Recorded operations and their outcomes."))+`<div class="card table-wrap"><table><thead><tr><th>عملیات</th><th>سایت</th><th>وضعیت</th><th>اجراکننده</th><th>زمان</th></tr></thead><tbody>${logs.map(l=>`<tr><td><code>${esc(l.action)}</code></td><td>${esc(sites.find(s=>s.id===l.site_id)?.name||'—')}</td><td>${esc(l.status)}</td><td>${esc(l.actor||'owner')}</td><td>${esc(l.at)}</td></tr>`).join('')}</tbody></table>${logs.length?'':'<p class="muted">هنوز عملیاتی ثبت نشده است.</p>'}</div>`;return;
 }
 if(view==='skills'){
 const skills=await api('/skills');main.innerHTML=intro('راهنمای شخصی شما','راهنمای دستیار','لحن برند و روش کارتان را برای استفادهٔ دستیار ذخیره کنید.','<button class="primary" data-action="add-skill">+ راهنمای تازه</button>')+`<div class="grid">${skills.map(s=>`<div class="card"><h3>${esc(s.name)}</h3><pre>${esc(s.content)}</pre><div class="actions"><button class="secondary" data-action="edit-skill" data-id="${s.id}">ویرایش</button><button class="danger" data-action="delete-skill" data-id="${s.id}">حذف</button></div></div>`).join('')}</div>`+(skills.length?'':empty('هنوز راهنمایی ذخیره نکرده‌اید.','مثلاً بنویسید مطالب سایت با چه لحنی نوشته شوند.'));return;
 }
 if(view==='connect'){
 const endpoint=esc(session.mcp_url);
 main.innerHTML=intro('',t('connect'),copy('اتصال دستیارها به سایت‌های وردپرسی شما.','Connect your assistants to your WordPress sites.'),`<button class="secondary" data-view="help">${t('help')}</button>`)+`
 <section class="connection-hero">
    <div class="connection-hero-copy"><h2>${copy("نشانی اتصال مشترک","Shared MCP endpoint")}</h2><p>${copy("این نشانی را در ChatGPT یا Codex وارد کنید و مجوز OAuth را تأیید کنید.","Enter this URL in ChatGPT or Codex, then authorize the connection with OAuth.")}</p>
      <div class="endpoint"><code id="mcp-endpoint" dir="ltr">${endpoint}</code><button class="secondary" type="button" data-action="copy-endpoint">${copy("کپی نشانی","Copy endpoint")}</button></div>
    </div>
    <div class="hero-orb" aria-hidden="true"><i></i><i></i><i></i><span>✦</span></div>
 </section>
 <div class="grid connection-clients">
   <section class="card"><span class="surface-icon" aria-hidden="true">${iconMarkup('message-square')}</span><h2>ChatGPT</h2><p>${copy("در بخش افزونه‌ها یک اتصال MCP سفارشی اضافه کنید و نشانی بالا را وارد کنید.","Add a custom MCP app and enter the URL above.")}</p><button class="secondary" data-view="help">${copy("مراحل اتصال در چت","ChatGPT setup")}</button></section>
   <section class="card"><span class="surface-icon" aria-hidden="true">${iconMarkup('code')}</span><h2>Codex</h2><p>${copy("برای اتصال از خط فرمان، این دو دستور را اجرا کنید.","Run these two commands to connect from the CLI.")}</p><pre>${esc('codex mcp add ideapress --url '+session.mcp_url+'\ncodex mcp login ideapress --oauth-client-registration dcr')}</pre></section>
 </div>
 <section id="connected-clients" class="card"><div class="row"><h2>${copy("برنامه‌های متصل","Connected apps")}</h2>${session.plugin_export_ready?`<a class="secondary" href="${apiPath('/plugin/archive?lang='+language)}">${copy("دانلود بستهٔ کلاینت","Download client package")}</a>`:''}</div><div class="client-list" aria-busy="true"><span class="loading-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="muted">${copy("در حال دریافت اتصال‌ها","Loading connections")}</span></div></section>`;
 const clientList=main.querySelector('.client-list');
 const clients=await api('/clients');
 if(!clientList.isConnected)return;
 clientList.removeAttribute('aria-busy');
 clientList.innerHTML=clients.length?clients.map(c=>`<div class="client-row"><div><strong>${esc(c.name)}</strong><span class="tag ${c.active?'green':''}">${c.active?copy('متصل','Connected'):copy('بدون دسترسی فعال','Inactive')}</span></div><button class="danger" data-action="revoke-client" data-id="${esc(c.id)}">${copy("لغو دسترسی","Revoke access")}</button></div>`).join(''):`<p class="muted">${copy("برنامه‌ای متصل نیست.","No apps connected.")}</p>`;
 }


}
function safeHref(raw){try{const u=new URL(raw);return ['https:','http:'].includes(u.protocol)?u.href:'#';}catch{return '#';}}
async function loadContent(){const type=$('#resource').value;const items=await tool('list_content',{resource:type,search:$('#search').value,page});$('#page-count').textContent='صفحهٔ '+fa(page);document.querySelector('[data-action=previous-page]').disabled=page===1;document.querySelector('[data-action=next-page]').disabled=items.length<20;$('#content-table').innerHTML=`<div class="table-wrap"><table><thead><tr><th>عنوان</th><th>وضعیت</th><th>شناسه</th><th></th></tr></thead><tbody>${items.map(i=>`<tr><td>${esc(i.title?.raw||i.title?.rendered||i.name||i.content?.rendered?.replace(/<[^>]*>/g,'').slice(0,100)||'بدون عنوان')}<small>${esc(i.slug||i.date||'')}</small></td><td><span class="status">${esc(i.status||'—')}</span></td><td>${fa(i.id)}</td><td><button class="secondary" data-action="edit-item" data-id="${i.id}" data-type="${type}">مشاهده / ویرایش</button></td></tr>`).join('')}</tbody></table>${items.length?'':'<p class="muted">موردی پیدا نشد.</p>'}</div>`;}
function contentForm(item={},type='posts'){
 if(item._ideapress?.partial)throw Error('محتوا ناقص دریافت شده است؛ برای جلوگیری از حذف بخشی از متن، ویرایش متوقف شد.');
 const status=item.status||'draft';
 modal(item.id?'ویرایش محتوا':'محتوای تازه',`<form id="edit-form"><label>نوع محتوا<select name="type" ${item.id?'disabled':''}><option value="posts" ${type==='posts'?'selected':''}>نوشته</option><option value="pages" ${type==='pages'?'selected':''}>برگه</option></select></label><label>عنوان<input name="title" value="${esc(item.title?.raw||'')}" required></label><label>نامک<input name="slug" value="${esc(item.slug||'')}"></label><label>خلاصه<textarea name="excerpt" dir="auto">${esc(item.excerpt?.raw||'')}</textarea></label><label>محتوا<textarea name="content" dir="auto" style="min-height:230px">${esc(item.content?.raw||'')}</textarea></label><label>وضعیت<select name="status">${[['draft','پیش‌نویس'],['pending','در انتظار'],['publish','انتشار عمومی'],['private','خصوصی'],...(status==='future'?[['future','زمان‌بندی فعلی']]:[])].map(([v,l])=>`<option value="${v}" ${status===v?'selected':''}>${l}</option>`).join('')}</select></label><div class="actions"><button class="primary" type="submit">ثبت پیشنهاد تغییر</button>${item.id?`<button class="secondary" type="button" data-action="revisions" data-id="${item.id}" data-type="${type}">نسخه‌های پیشین</button><button class="danger" type="button" data-action="trash-item" data-id="${item.id}" data-type="${type}">انتقال به زباله‌دان</button>`:''}</div></form>`);
 $('#edit-form').addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.target);const fields={title:f.get('title'),content:f.get('content'),excerpt:f.get('excerpt'),slug:f.get('slug')};if(!item.id||f.get('status')!==item.status)fields.status=f.get('status');execute(()=>proposal('save_content',{type:item.id?type:f.get('type'),...(item.id?{id:item.id}:{}),fields}),e.submitter);});
}
function termForm(item={},taxonomy='categories'){
 modal(item.id?'ویرایش دسته یا برچسب':'دسته یا برچسب تازه',`<form id="term-form"><label>نام<input name="name" value="${esc(item.name||'')}" required></label><label>نامک<input name="slug" value="${esc(item.slug||'')}"></label><label>توضیح<textarea name="description">${esc(item.description||'')}</textarea></label>${taxonomy==='categories'?`<label>شناسهٔ دستهٔ مادر (۰ برای بدون مادر)<input type="number" min="0" name="parent" value="${item.parent||0}"></label>`:''}<div class="actions"><button class="primary">ثبت پیشنهاد</button>${item.id?`<button type="button" class="danger" data-action="delete-term" data-type="${taxonomy}" data-id="${item.id}">پیشنهاد حذف</button>`:''}</div></form>`);
 $('#term-form').addEventListener('submit',e=>{e.preventDefault();const a=Object.fromEntries(new FormData(e.target));if(a.parent!==undefined)a.parent=Number(a.parent);execute(()=>proposal('save_term',{taxonomy,...(item.id?{id:item.id}:{}),...a}),e.submitter);});
}
async function showConversations(){
 const rows=await api('/conversations'+(selected?'?site_id='+selected:''));const side=$('.assistant-side');if(!side)return;
 side.insertAdjacentHTML('afterbegin',`<div class="card"><div class="row"><h3>گفتگوها</h3><button class="secondary" data-action="new-chat">تازه</button></div><div class="stack">${rows.map(c=>`<button class="secondary" data-action="open-chat" data-id="${c.id}">${esc(c.title)}</button>`).join('')||'<p class="muted">هنوز گفتگویی ندارید.</p>'}</div>${conversationId?'<button class="danger" data-action="delete-chat" style="margin-top:12px">حذف گفتگوی فعلی</button>':''}</div>`);
}
async function loadConversation(id){
 const key=chatKey();
 const site=selected||null;
 try{
  const conversation=await api('/conversations/'+id);
  if(key!==chatKey()||id!==conversationId)return;
  if(conversation.site_id!==site)throw Object.assign(Error('سایت گفتگو متفاوت است.'),{status:409});
  const box=$('#messages');
  if(box)box.innerHTML=conversation.messages.map(m=>`<div class="message ${m.role==='user'?'user':''}">${esc(m.content)}</div>`).join('');
 }catch(error){
  if(error.status===404||error.status===409){
   if(localStorage.getItem(key)===id)localStorage.removeItem(key);
   if(key===chatKey()&&id===conversationId)conversationId='';
  }
  if(key===chatKey())notify(error.message);
 }
}
async function proposal(name,args){const result=await tool(name,args);$('#modal').close();await refresh();notify(result.status==='succeeded'?'تغییر با اجازهٔ قبلی شما اجرا شد.':'پیشنهاد ثبت شد. از بخش پیشنهادها آن را بررسی کنید.');return result;}
async function sendChat(e){
 e.preventDefault();if(chatBusy)return;const message=$('#chat-input').value.trim();if(!message)return;
 const box=$('#messages'),site=selected,key=chatKey(),button=e.submitter||$('#chat-form button');const row=document.createElement('div');row.className='message user';row.textContent=message;box.append(row);$('#chat-input').value='';button.disabled=true;chatBusy=true;$('#site-select').disabled=true;
 try{const reply=await api('/chat',{message,...(site?{site_id:site}:{}),...(conversationId?{conversation_id:conversationId}:{})});conversationId=reply.conversation_id;localStorage.setItem(key,conversationId);const text=document.createElement('div');text.className='message';text.textContent=reply.text;box.append(text);await refresh();}
 catch(error){if(error.conversation_id){conversationId=error.conversation_id;localStorage.setItem(key,conversationId);}notify(error.message);}
 finally{chatBusy=false;button.disabled=false;$('#site-select').disabled=false;if(view==='assistant')await render();}
}
async function execute(fn,button){if(button)button.disabled=true;try{await fn();}catch(e){notify(e.message);}finally{if(button)button.disabled=false;}}
document.addEventListener('click',e=>{const b=e.target.closest('button,[data-view]');if(!b)return;if(b.dataset.view){setNav(false);location.hash=b.dataset.view;return;}if(b.dataset.prompt){$('#chat-input').value=b.dataset.prompt;$('#chat-input').focus();return;}const a=b.dataset.action;if(a)execute(()=>action(a,b),b);});
async function action(a,b){
 if(await platformAction(a,b,{api,notify,render,selected}))return;
 if(a==='connection-metrics'){const d=await api('/connection-metrics');modal('گزارش اتصال‌ها',`<p>رویدادهای ثبت‌شدهٔ ۳۰ روز اخیر، با سقف ${fa(d.max_recent_intents)} درخواست و ${fa(d.max_recent_events)} رویداد اخیر. زمان شامل انتظار کاربر است.</p><table><thead><tr><th>وضعیت</th><th>خطا</th><th>تعداد</th><th>میانگین ثانیه تا آماده‌شدن/پایان درخواست</th></tr></thead><tbody>${d.outcomes.map(r=>`<tr><td>${esc(r.status)}</td><td>${esc(r.error_code||'—')}</td><td>${fa(r.count)}</td><td>${fa(Math.round(r.mean_elapsed_ms/1000))}</td></tr>`).join('')}</tbody></table><h3>مراحل مشاهده‌شده</h3><table><tbody>${d.funnel.map(r=>`<tr><td>${esc(r.event)}</td><td>${fa(r.count)}</td></tr>`).join('')}</tbody></table><p>این آمار، آزمون کاربری یا تضمین نرخ موفقیت نیست و رمز، توکن و وضعیت خصوصی وردپرس در آن ثبت نمی‌شود.</p>`);}
 if(a==='add-site'){await connectionWizard({api,esc,modal,refresh,notify});}
 if(a==='add-site-manual'){modal('اتصال پیشرفته با رمز برنامه',`<form id="site-form"><p class="muted">افزونهٔ IdeaPress Bridge را فعال کنید و از پروفایل وردپرس یک رمز کاربردی بسازید.</p><label>نام سایت<input name="name" required></label><label>نشانی سایت<input name="url" type="url" placeholder="https://example.com" dir="ltr" required></label><label>نام کاربری وردپرس<input name="username" autocomplete="off" dir="ltr" required></label><label>رمز کاربردی وردپرس<input name="password" type="password" autocomplete="off" dir="ltr" required></label><button class="primary">بررسی و اتصال</button><p class="muted">از رمز کاربردی اختصاصی IdeaPress استفاده کنید.</p></form>`);$('#site-form').addEventListener('submit',e=>{e.preventDefault();execute(async()=>{await api('/sites',Object.fromEntries(new FormData(e.target)));$('#modal').close();await refresh();await render();notify('سایت با موفقیت متصل شد.');},e.submitter);});}
 if(a==='inspect-site'){const data=await api('/tools/site_info',{site_id:b.dataset.id});modal('اطلاعات و وضعیت سایت',`<pre>${esc(JSON.stringify(data,null,2))}</pre>`);}
 if(a==='disconnect'){modal('قطع اتصال سایت',`<p>سرور تلاش می‌کند فقط رمز اختصاصی همین اتصال را در وردپرس لغو کند و سپس اطلاعات محلی را پاک می‌کند. نتیجهٔ لغو در وردپرس جداگانه نمایش داده می‌شود.</p><button class="danger" data-action="disconnect-confirm" data-id="${b.dataset.id}">قطع اتصال</button>`);}
 if(a==='disconnect-confirm'){const r=await api('/sites/'+b.dataset.id,{},'DELETE');$('#modal').close();await refresh();await render();notify(r.notice);}
 if(a==='new-content'){const type=$('#resource').value;if(['categories','tags'].includes(type))termForm({},type);else if(type==='media'){modal('ورود تصویر',`<form id="import-form"><label>نشانی HTTPS تصویر<input name="url" type="url" dir="ltr" required></label><label>متن جایگزین<input name="alt_text"></label><button class="primary">ثبت پیشنهاد ورود تصویر</button></form>`);$('#import-form').addEventListener('submit',e=>{e.preventDefault();execute(()=>proposal('upload_media',Object.fromEntries(new FormData(e.target))),e.submitter);});}else contentForm({},['posts','pages'].includes(type)?type:'posts');}
 if(a==='next-page'){page++;try{await loadContent();}catch(e){page--;throw e;}}
 if(a==='previous-page'){page=Math.max(1,page-1);await loadContent();}
 if(a==='edit-item'){const item=await tool('get_content',{resource:b.dataset.type,id:Number(b.dataset.id),max_characters:500000});if(['posts','pages'].includes(b.dataset.type)){contentForm(item,b.dataset.type);}else if(b.dataset.type==='media'){modal('ویرایش رسانه',`<form id="media-form"><label>متن جایگزین تصویر<input name="alt_text" value="${esc(item.alt_text||'')}"></label><label>عنوان<input name="title" value="${esc(item.title?.raw||'')}"></label><button class="primary">ثبت پیشنهاد</button></form>`);$('#media-form').addEventListener('submit',e=>{e.preventDefault();execute(()=>proposal('update_media',{id:item.id,...Object.fromEntries(new FormData(e.target))}));});}else if(b.dataset.type==='comments'){modal('مدیریت دیدگاه',`<pre>${esc(JSON.stringify(item,null,2))}</pre><div class="actions">${[['approved','تأیید'],['hold','در انتظار'],['spam','هرزنامه']].map(([s,label])=>`<button class="secondary" data-action="moderate" data-status="${s}" data-id="${item.id}">${label}</button>`).join('')}</div>`);}else termForm(item,b.dataset.type);}
 if(a==='moderate')await proposal('moderate_comment',{id:Number(b.dataset.id),status:b.dataset.status});
 if(a==='trash-item')await proposal('trash_content',{id:Number(b.dataset.id),type:b.dataset.type});
 if(a==='decline-op'){await api('/operations/'+b.dataset.id+'/decline',{});if($('#modal').open)$('#modal').close();await refresh();await render();}
 if(a==='review-fleet'){
 const job=await api('/fleets/'+b.dataset.id);modal('بررسی عملیات گروهی',`<p>هر مورد جداگانه ثبت می‌شود. با اولین خطا، گروه متوقف می‌شود؛ موارد ناموفق یا انجام‌شده دوباره اجرا نمی‌شوند.</p><div class="stack">${job.operations.map(o=>`<div class="card"><strong>${esc(sites.find(s=>s.id===o.site_id)?.name||o.site_id)}</strong><p>${esc(o.status)}</p><pre>${esc(JSON.stringify(o.args||{},null,2))}</pre>${o.result?`<pre>${esc(JSON.stringify(o.result,null,2))}</pre>`:''}</div>`).join('')}</div><label class="check"><input id="fleet-backup" type="checkbox">نسخهٔ پشتیبان تازه از فایل‌ها و دیتابیس همهٔ سایت‌های این گروه دارم.</label><button class="primary" data-action="approve-fleet" data-id="${esc(job.id)}">تأیید و اجرای موارد منتظر</button><p id="fleet-progress"></p>`);
 }
 if(a==='approve-fleet'){
 if(!$('#fleet-backup')?.checked)throw Error('داشتن نسخهٔ پشتیبان همهٔ سایت‌های گروه را تأیید کنید.');
 await api('/fleets/'+b.dataset.id+'/resume',{backup_confirmed:true,stop_on_error:true});$('#modal').close();location.hash='jobs';await refresh();await render();notify('کار در صف سرور قرار گرفت. نتیجهٔ هر مورد در صف کارها ثبت می‌شود.');
 }
 if(a==='copy-endpoint'){if(!navigator.clipboard)throw Error('نشانی را از کادر اتصال کپی کنید.');await navigator.clipboard.writeText(session.mcp_url);notify('نشانی اتصال کپی شد.');}
 if(a==='refresh-requests'){await refresh();await render();}
 if(a==='review-op'){const op=await api('/operations/'+b.dataset.id);modal(requestLabel(op.tool),requestDetails(op,{sites,esc,fa}));}
 if(a==='approve-op'){
   try {await api('/operations/'+b.dataset.id+'/approve',{backup_confirmed:$('#backup-confirm')?.checked||false});}
   catch(error){const op=await api('/operations/'+b.dataset.id).catch(()=>null);if(op&&$('#modal').open)$('#modal-body').innerHTML=requestDetails(op,{sites,esc,fa});await refresh().catch(()=>{});if(view==='approvals')await render();throw error;}
   $('#modal').close();await refresh();await render();notify('درخواست اجرا شد.');
 }
 if(a==='create-draft')await proposal('create_draft',{});
 if(a==='publish-theme')await proposal('publish_theme',{});
 if(a==='rollback-theme')await proposal('rollback_theme',{});
 if(a==='load-files'){const files=await tool('list_files');$('#file-editor').innerHTML=`<div class="card"><div class="row"><h2>فایل‌های پیش‌نویس</h2><button class="secondary" data-action="new-file">+ فایل تازه</button></div><form id="file-search" class="actions"><input name="query" required placeholder="جست‌وجو در فایل‌ها"><button class="secondary">جست‌وجو</button></form><div id="file-matches"></div>${files.map(f=>`<button class="secondary" data-action="edit-file" data-path="${esc(f.path)}" style="margin:4px"><code>${esc(f.path)}</code></button>`).join('')}</div>`;$('#file-search').addEventListener('submit',e=>{e.preventDefault();execute(async()=>{const r=await tool('search_files',{query:new FormData(e.target).get('query')});$('#file-matches').innerHTML=`${r.truncated?'<p>بخشی از نتیجه‌ها نمایش داده می‌شود.</p>':''}${r.matches.map(m=>`<button class="secondary" data-action="edit-file" data-path="${esc(m.path)}"><code>${esc(m.path)}:${m.line} ${esc(m.text)}</code></button>`).join('')||'<p>نتیجه‌ای پیدا نشد.</p>'}`;});});}
 if(a==='edit-file'||a==='new-file'){const f=a==='edit-file'?await tool('read_file',{path:b.dataset.path}):{path:'',content:'',hash:''};modal('ویرایش فایل پیش‌نویس',`<form id="file-form"><label>مسیر فایل<input name="path" dir="ltr" value="${esc(f.path)}" ${f.path?'readonly':''} required placeholder="style.css"></label><label>محتوای فایل<textarea name="content" dir="ltr" style="min-height:340px">${esc(f.content)}</textarea></label><div class="actions"><button class="primary">ثبت پیشنهاد ذخیره</button>${f.hash?`<button type="button" class="danger" data-action="delete-file" data-path="${esc(f.path)}" data-hash="${f.hash}">پیشنهاد حذف فایل</button>`:''}</div></form>`);$('#file-form').addEventListener('submit',e=>{e.preventDefault();execute(()=>proposal('write_file',{...Object.fromEntries(new FormData(e.target)),base_hash:f.hash}));});}
 if(a==='add-skill'){modal('راهنمای تازه',`<form id="skill-form"><label>نام راهنما<input name="name" required></label><label>روش کار یا لحن موردنظر<textarea name="content" required></textarea></label><button class="primary">ذخیرهٔ راهنما</button></form>`);$('#skill-form').addEventListener('submit',e=>{e.preventDefault();execute(async()=>{await api('/skills',Object.fromEntries(new FormData(e.target)));$('#modal').close();await render();});});}
 if(a==='new-chat'){if(chatBusy)throw Error('منتظر پاسخ پیام قبلی بمانید.');conversationId='';localStorage.removeItem(chatKey());await render();}
 if(a==='open-chat'){if(chatBusy)throw Error('منتظر پاسخ پیام قبلی بمانید.');conversationId=b.dataset.id;localStorage.setItem(chatKey(),conversationId);await render();}
 if(a==='delete-chat'){modal('حذف گفتگو','<p>این گفتگو حذف می‌شود؛ پیشنهادها و تاریخچهٔ عملیات باقی می‌مانند.</p><button class="danger" data-action="confirm-delete-chat">حذف گفتگو</button>');}
 if(a==='confirm-delete-chat'){await api('/conversations/'+conversationId,{},'DELETE');conversationId='';localStorage.removeItem(chatKey());$('#modal').close();await render();}
 if(a==='delete-term')await proposal('delete_term',{id:Number(b.dataset.id),taxonomy:b.dataset.type});
 if(a==='delete-file')await proposal('delete_file',{path:b.dataset.path,base_hash:b.dataset.hash});
 if(a==='classic-theme'){modal('قالب تازه',`<form id="classic-form"><label>نام قالب<input name="name" required maxlength="100"></label><button class="primary">ثبت پیشنهاد ساخت</button></form>`);$('#classic-form').addEventListener('submit',e=>{e.preventDefault();execute(()=>proposal('create_classic_theme',{name:new FormData(e.target).get('name')}));});}
 if(a==='revisions'){const rows=await tool('list_revisions',{type:b.dataset.type,id:Number(b.dataset.id)});modal('نسخه‌های پیشین',rows.map(r=>`<div class="card"><p>${esc(r.title?.raw)} · ${esc(r.date)}</p><details><summary>مشاهدهٔ محتوا</summary><pre>${esc(r.content?.raw)}</pre></details><button class="secondary" data-action="restore-revision" data-type="${b.dataset.type}" data-id="${b.dataset.id}" data-revision="${r.id}">پیشنهاد بازیابی</button></div>`).join('')||'<p>نسخه‌ای ذخیره نشده است.</p>');}
 if(a==='restore-revision')await proposal('restore_revision',{type:b.dataset.type,id:Number(b.dataset.id),revision_id:Number(b.dataset.revision)});
 if(a==='edit-skill'){const skill=(await api('/skills')).find(x=>x.id===b.dataset.id);modal('ویرایش راهنما',`<form id="update-skill"><label>نام<input name="name" value="${esc(skill.name)}" required></label><label>راهنما<textarea name="content" required>${esc(skill.content)}</textarea></label><button class="primary">ذخیره</button></form>`);$('#update-skill').addEventListener('submit',e=>{e.preventDefault();execute(async()=>{await api('/skills/'+skill.id,Object.fromEntries(new FormData(e.target)),'PUT');$('#modal').close();await render();});});}
 if(a==='delete-skill'){modal('حذف راهنما','<p>این راهنما حذف شود؟</p><button class="danger" data-action="confirm-delete-skill" data-id="'+b.dataset.id+'">حذف راهنما</button>');}
 if(a==='confirm-delete-skill'){await api('/skills/'+b.dataset.id,{},'DELETE');$('#modal').close();await render();}
 if(a==='revoke-client'){modal('لغو دسترسی برنامه','<p>دسترسی این برنامه قطع می‌شود؛ اتصال دوباره به اجازهٔ شما نیاز دارد.</p><button class="danger" data-action="confirm-revoke-client" data-id="'+b.dataset.id+'">لغو دسترسی</button>');}
 if(a==='confirm-revoke-client'){await api('/clients/'+b.dataset.id,{},'DELETE');$('#modal').close();await render();}
 if(a==='consent-allow'||a==='consent-deny'){const result=await api('/consent/'+encodeURIComponent(consent),{allow:a==='consent-allow'});location.assign(result.redirect);}
}
$('#login-form').addEventListener('submit',e=>{e.preventDefault();execute(async()=>{try{await api('/login',{password:$('#password').value});$('#password').value='';$('#login-error').textContent='';await enter();}catch(e){$('#login-error').textContent=e.message;}},e.submitter);});
$('#site-select').addEventListener('change',e=>{selected=e.target.value;localStorage.setItem(siteStorageKey,selected);page=1;execute(render);});
function showPublic(){
 const help=location.hash==='#help';
 $('#login').hidden=help;
 $('#public-help').hidden=!help;
 if(help)renderHelp($('#public-guide'),{publicView:true});
}
function setNav(open, restoreFocus=false){
 $('#workspace').classList.toggle('nav-open',open);
 $('#nav-toggle').setAttribute('aria-expanded',String(open));
 $('#nav-backdrop').hidden=!open;
 if(open)$('#sidebar .nav.active')?.focus();
 if(restoreFocus)$('#nav-toggle').focus();
}
$('#nav-toggle').addEventListener('click',()=>setNav($('#nav-toggle').getAttribute('aria-expanded')!=='true'));
$('#nav-backdrop').addEventListener('click',()=>setNav(false,true));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#workspace').classList.contains('nav-open'))setNav(false,true);});
$('#logout').addEventListener('click',()=>execute(async()=>{
 if(workspacePath){
  const result=await fetch('/account/logout',{method:'POST'});
  if(!result.ok)throw Error(copy('خروج انجام نشد.','Sign out failed.'));
  location.assign('/signin');
 }else{
  await api('/logout',{});location.reload();
 }
}));
$('#refresh').addEventListener('click',e=>execute(async()=>{await refresh();await render();},e.currentTarget));
$('#close-modal').addEventListener('click',()=>$('#modal').close());
window.addEventListener('hashchange',()=>execute(async()=>{
 if($('#workspace').hidden){showPublic();return;}
 if(location.hash==='#approvals')await refresh();
 await render();
}));
setupLanguage();
setupTheme(t);
$('#login-intro').textContent=copy('سایت‌های وردپرسی و درخواست‌های چت را از اینجا مدیریت کنید.','Manage WordPress sites and chat requests here.');
startChoices();
if(workspacePath){
 $('#login').hidden=true;
 $('#workspace-account').hidden=false;
 $('#workspace-account').textContent=copy('حساب کاربری و دامنه‌ها','Account and domains');
}else showPublic();
enter().catch(()=>{});
