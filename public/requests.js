import { apiPath } from './workspace.js';
import { copy, language, t } from './language.js';

const labels = {
  upload_chat_image:'ارسال تصویر از چت',
  upload_local_media:'ارسال تصویر از دستگاه',
  upload_media_file:'انتقال فایل و ثبت تصویر در وردپرس',
  upload_media:'ورود تصویر از نشانی',
  update_media:'ویرایش رسانه',
  save_content:'ذخیرهٔ نوشته یا برگه',
  trash_content:'انتقال محتوا به زباله‌دان',
  patch_content:'ویرایش دقیق محتوا',
  save_snippet:'ذخیرهٔ کد اختصاصی',
  deploy_snippet:'انتشار کد اختصاصی',
  activate_snippet:'فعال‌سازی کد',
  deactivate_snippet:'توقف کد',
  moderate_comment:'مدیریت دیدگاه',
  save_term:'ذخیرهٔ دسته یا برچسب',
  save_settings:'ذخیرهٔ تنظیمات سایت',
  publish_theme:'انتشار قالب',
  create_draft:'ساخت پیش‌نویس قالب',
  patch_elementor:'ویرایش Elementor',
  manage_extension:'مدیریت افزونه یا قالب',
  update_core:'به‌روزرسانی وردپرس',
};
const statuses = {
  pending:copy("منتظر بررسی","Pending"),
  executing:copy("در حال اجرا","Running"),
  succeeded:copy("انجام شده","Succeeded"),
  failed:copy("ناموفق","Failed"),
  declined:copy("رد شده","Declined"),
  expired:copy("منقضی شده","Expired"),
};
const tabs = [
  ['pending',copy("منتظر بررسی","Pending")],
  ['executing',copy("در حال اجرا","Running")],
  ['finished',copy("نتیجه‌ها","Results")],
  ['all',copy("همه","All")],
];
const pageSize = 12;
const expiry = 30 * 60 * 1000;
const formatDate = value => new Date(value).toLocaleString(language, {dateStyle:'medium',timeStyle:'short'});
const effectiveStatus = (op, now) => op.status === 'pending' && op.created <= now-expiry ? 'expired' : op.status;
const groupOf = status => ['pending','executing'].includes(status) ? status : 'finished';
export const requestLabel = name => labels[name] || name.replaceAll('_',' ');
const matchesText = (search, text) => {
  const normalize = value => String(value).normalize('NFKC').toLowerCase().replaceAll('ي','ی').replaceAll('ك','ک').replace(/[\s\u200c]+/g,' ');
  return normalize(text).includes(normalize(search));
};

export function renderRequests(main, {ops, sites, esc, fa, state}) {
  if (state.site !== 'all' && !sites.some(site => site.id === state.site)) state.site = 'all';
  const now = Date.now();
  const names = new Map(sites.map(site => [site.id, site.name]));
  const rows = ops.filter(op => state.site === 'all' || op.site_id === state.site).map(op => ({
    ...op, title:requestLabel(op.tool), site:names.get(op.site_id) || 'سایت جدا شده',
    displayStatus:effectiveStatus(op, now),
  }));
  const counts = {pending:0,executing:0,finished:0,all:rows.length};
  for (const op of rows) counts[groupOf(op.displayStatus)]++;
  main.innerHTML = `<section class="intro requests-intro">
      <div><h1>${t('requests')}</h1><p>${copy('تغییرات وردپرس را بررسی کنید و نتیجهٔ اجرا را ببینید.','Review WordPress proposals and check their results.')}</p></div>
      <div class="actions"><button class="secondary" data-view="jobs">${t('jobs')}</button><button class="secondary" data-action="refresh-requests">تازه‌سازی</button></div>
    </section>
    <section class="card request-inbox" aria-label="فهرست درخواست‌ها">
      <div class="request-tabs" aria-label="فیلتر وضعیت">${tabs.map(([id,label])=>`<button type="button" data-request-tab="${id}" aria-pressed="${state.tab===id}">${label}<b>${fa(counts[id])}</b></button>`).join('')}</div>
      <div class="request-filters">
        <label><span>جست‌وجو</span><input id="operation-query" type="search" maxlength="100" value="${esc(state.query)}" placeholder="عملیات، فایل، سایت یا شناسه"></label>
        <label><span>سایت</span><select id="request-site"><option value="all">همهٔ سایت‌ها</option>${sites.map(site=>`<option value="${esc(site.id)}" ${state.site===site.id?'selected':''}>${esc(site.name)}</option>`).join('')}</select></label>
      </div>
      <div id="request-list"></div>
      <div class="request-pagination"><p id="request-count" role="status"></p><div><button class="secondary" id="request-prev">قبلی</button><button class="secondary" id="request-next">بعدی</button></div></div>
    </section>`;

  const list = main.querySelector('#request-list');
  const count = main.querySelector('#request-count');
  const prev = main.querySelector('#request-prev');
  const next = main.querySelector('#request-next');
  const update = () => {
    const search = state.query.trim();
    const matches = rows.filter(op => (state.tab==='all'||groupOf(op.displayStatus)===state.tab) &&
      (!search || matchesText(search, [op.title, op.tool, op.filename, op.site, op.id].filter(Boolean).join(' '))));
    const pages = Math.max(1, Math.ceil(matches.length/pageSize));
    state.page = Math.min(state.page,pages);
    const start = (state.page-1)*pageSize;
    list.innerHTML = matches.slice(start,start+pageSize).map(op=>`<article class="request-row">
      <div class="request-row-main"><h2>${esc(op.title)}</h2>
        <p>${esc(op.site)} <span aria-hidden="true">·</span> <time datetime="${new Date(op.created).toISOString()}">${formatDate(op.created)}</time></p>
        ${op.filename?`<p class="request-file"><bdi>${esc(op.filename)}</bdi></p>`:''}
        ${op.error?`<p class="request-error"><bdi>${esc(op.error)}</bdi></p>`:''}
      </div>
      <span class="request-status" data-status="${esc(op.displayStatus)}">${esc(statuses[op.displayStatus]||op.displayStatus)}</span>
      <button class="${op.displayStatus==='pending'?'primary':'secondary'}" data-action="review-op" data-id="${esc(op.id)}">${op.displayStatus==='pending'?copy("بررسی","Review"):copy("جزئیات","Details")}</button>
    </article>`).join('') || `<div class="request-empty"><h2>${search?'نتیجه‌ای پیدا نشد':'درخواستی در این بخش نیست'}</h2><p>${search?'عبارت جست‌وجو یا سایت را تغییر دهید.':state.tab==='pending'?'پیشنهادهای جدید در اینجا نمایش داده می‌شوند.':'نتیجهٔ درخواست‌ها را در زبانه‌های دیگر ببینید.'}</p></div>`;
    count.textContent = matches.length ? `${fa(start+1)} تا ${fa(Math.min(start+pageSize,matches.length))} از ${fa(matches.length)} · در ۱۰۰ درخواست اخیر` : '۰ درخواست';
    prev.disabled = state.page <= 1;
    next.disabled = state.page >= pages;
  };
  for (const button of main.querySelectorAll('[data-request-tab]')) button.onclick = () => {
    state.tab = button.dataset.requestTab;
    state.page = 1;
    for (const tab of main.querySelectorAll('[data-request-tab]')) tab.setAttribute('aria-pressed', String(tab===button));
    update();
  };
  main.querySelector('#operation-query').oninput = event => {
    state.query = event.target.value;
    state.page = 1;
    update();
  };
  main.querySelector('#request-site').onchange = event => {
    state.site = event.target.value;
    state.page = 1;
    renderRequests(main,{ops,sites,esc,fa,state});
    main.querySelector('#request-site').focus();
  };
  prev.onclick = () => { state.page--; update(); };
  next.onclick = () => { state.page++; update(); };
  update();
}

export function requestDetails(op, {sites, esc, fa}) {
  const status = effectiveStatus(op, Date.now());
  const site = sites.find(s=>s.id===op.site_id)?.name || 'سایت جدا شده';
  const result = op.result;
  const native=op.tool==='upload_media_file';
  const mediaId=result?.media_id??result?.id;
  let mediaLink = '';
  if (['upload_chat_image','upload_local_media','upload_media_file'].includes(op.tool) && status==='succeeded' && mediaId) {
    try {
      const url = new URL(result.source_url??result.url);
      if (['https:','http:'].includes(url.protocol) && !url.username && !url.password) {
        mediaLink = `<a class="secondary media-link" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">مشاهدهٔ تصویر</a>`;
      }
    } catch {}
    mediaLink = `<div class="banner">شناسهٔ رسانه در وردپرس <b>${fa(mediaId)}</b> ${mediaLink}</div>`;
  }
  const upload = op.tool === 'upload_chat_image';
  return `<div class="request-detail">
    <div class="row"><strong>${esc(site)}</strong><span class="request-status" data-status="${esc(status)}">${esc(statuses[status]||status)}</span></div>
    <p class="muted">${formatDate(op.created)} ${op.duration_ms!=null?' · '+fa(Math.round(op.duration_ms))+' میلی‌ثانیه':''}</p>
    ${upload?`<div class="media-summary"><bdi>${esc(op.args.name)}</bdi><span>${fa(Math.ceil(op.args.bytes/1024))} کیلوبایت</span>${op.args.alt_text?`<p>متن جایگزین ${esc(op.args.alt_text)}</p>`:''}</div>`:''}
    ${native&&status==='pending'?`<div class="media-summary"><img class="media-preview" src="${esc(apiPath('/media-preview/'+encodeURIComponent(op.id)))}" alt="پیش‌نمایش فایل"><p><bdi>${esc(op.args.filename)}</bdi> · ${fa(Math.ceil(op.args.size_bytes/1024))} کیلوبایت${op.args.post_id?` · تصویر شاخص مقالهٔ ${fa(op.args.post_id)}`:''}</p></div>`:''}
    ${mediaLink}
    ${result?.message?`<p class="request-error"><bdi>${esc(result.message)}</bdi></p>`:''}
    ${op.review?.diff?.changed?`<details><summary>خلاصهٔ تغییر</summary><pre>${esc(op.review.diff.lines.join('\n'))}</pre></details>`:''}
    <details ${upload?'':'open'}><summary>جزئیات درخواست</summary><pre>${esc(JSON.stringify(op.args,null,2))}</pre>${op.before?`<h3>نسخهٔ فعلی هنگام پیشنهاد</h3><pre>${esc(JSON.stringify(op.before,null,2))}</pre>`:''}</details>
    ${result?`<details><summary>رسید اجرا</summary><pre>${esc(JSON.stringify(result,null,2))}</pre></details>`:''}
    ${status==='pending'?`${op.requires_backup?'<label class="check"><input id="backup-confirm" type="checkbox">تغییر را بررسی کرده‌ام و نسخهٔ پشتیبان تازه دارم.</label>':''}
      <div class="actions"><button class="primary" data-action="approve-op" data-id="${esc(op.id)}">${native&&op.args.post_id?copy('ارسال و تنظیم تصویر شاخص','Upload and set featured image'):native||upload?copy('ارسال به رسانهٔ وردپرس','Upload to WordPress Media'):t('approve')}</button><button class="secondary" data-action="decline-op" data-id="${esc(op.id)}">${t('decline')}</button></div>`:''}
  </div>`;
}
