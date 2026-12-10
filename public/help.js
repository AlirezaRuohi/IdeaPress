import { copy, language, t } from './language.js';
import { englishChapters } from './help-en.js';

const chapters = [
  {id:'start', group:'شروع', title:'راه‌اندازی و ارتقا', page:'connect', steps:[
    'در وردپرس، IdeaPress Bridge را از بخش افزونه‌ها نصب کنید. اگر Bridge نسخهٔ ۰.۷.۱ فعال است، برای این نسخه کافی است.',
    'برای ارتقا، فایل‌های نسخهٔ جدید را استخراج کنید و پیکربندی Wrangler، شناسهٔ D1، فایل اسرار و کلید رمزگذاری قبلی را به همان مسیرها در پوشهٔ جدید منتقل کنید.',
    'در ویندوز، در پوشهٔ package.json ابتدا npm.cmd ci و سپس npm.cmd run cf:build و npm.cmd run cf:deploy را اجرا کنید.',
    'نشانی Worker با مسیر /health شمارهٔ نسخهٔ فعال را نشان می‌دهد. پنل IdeaPress را از آدرس اصلی Worker باز کنید.',
  ]},
  {id:'cloudflare', group:'شروع', title:'ساخت Worker برای نصب اول', page:'connect', steps:[
    'Node.js نسخهٔ ۲۴٫۱۸ یا بالاتر و npm را نصب کنید. در پوشهٔ پروژه npm.cmd ci و npm.cmd run cf:init را اجرا کنید.',
    'با npx.cmd wrangler login وارد حساب Cloudflare شوید و با npx.cmd wrangler d1 create ideapress یک دیتابیس بسازید.',
    'در cloudflare/wrangler.jsonc شناسهٔ دیتابیس را در database_id و نام میزبان وردپرس را در WP_ALLOWED_HOSTS وارد کنید. برای چند سایت، میزبان‌ها را با کاما جدا کنید.',
    'npm.cmd run cf:build و npm.cmd run cf:deploy را اجرا کنید. نشانی Worker را از خروجی انتشار بردارید و با ADMIN_PASSWORD از فایل خصوصی cloudflare/.secrets.json وارد شوید.',
  ]},
  {id:'wordpress', group:'شروع', title:'اتصال سایت وردپرسی', page:'sites', steps:[
    'در «سایت‌های من» روی «اتصال سایت» بزنید و آدرس HTTPS عمومی وردپرس را وارد کنید. برای Cloudflare، دامنه باید در WP_ALLOWED_HOSTS ثبت باشد.',
    'برای ثبت تغییرات، دسترسی مدیریت را انتخاب کنید. اتصال فقط‌خواندن برای بررسی اطلاعات سایت مناسب است.',
    'در پیشخوان وردپرس اجازهٔ اتصال را تأیید کنید. برای بررسی نتیجه به پنل IdeaPress برگردید.',
    'اگر اتصال خودکار در هاست شما پشتیبانی نمی‌شود، در «روش پیشرفته» از Application Password وردپرس استفاده کنید.',
  ]},
  {id:'chatgpt', group:'شروع', title:'اتصال ChatGPT و Codex', page:'connect', steps:[
    'در صفحهٔ «ChatGPT و Codex» نشانی MCP را کپی کنید. این نشانی شامل مسیر /mcp است.',
    'اگر افزودن MCP سفارشی در ChatGPT در دسترس است، همان نشانی را وارد کنید، با OAuth وارد IdeaPress شوید و اجازهٔ اتصال را تأیید کنید.',
    'در Codex می‌توانید از همان نشانی و ثبت کلاینت OAuth استفاده کنید. فرمان‌های خط فرمان در صفحهٔ اتصال قرار دارند.',
    'در یک چت جدید IdeaPress را انتخاب کنید و بگویید «سایت‌های وردپرسی متصل را نشان بده».',
  ]},
  {id:'permissions', group:'درخواست‌ها و دسترسی', title:'روش تأیید و دسترسی هر اتصال', page:'permissions', steps:[
    'سایت را از بالای پنل انتخاب کنید. در «روش تأیید»، برنامه یا حسابی را که برای آن اجازه می‌دهید پیدا کنید.',
    'در حالت سخت‌گیرانه، تغییرات به‌صورت درخواست ثبت می‌شوند. حالت متعادل، اجرای کارهای کم‌خطر مشخص را با اجازهٔ قبلی ممکن می‌کند.',
    'برای تصمیم‌گیری داخل چت، تأیید انسانی داخل چت را برای همان سایت و همان اتصال فعال کنید.',
    'اگر کارت در میزبان چت نمایش داده نشد، همان درخواست را از پنل بررسی کنید. تغییرات حساس مانند انتشار و نصب همچنان به تأیید نیاز دارند.',
  ]},
  {id:'requests', group:'درخواست‌ها و دسترسی', title:'بررسی درخواست و مشاهدهٔ نتیجه', page:'approvals', steps:[
    'در «درخواست‌ها»، زبانهٔ منتظر بررسی را باز کنید و با نام عملیات، فایل، شناسه یا سایت جست‌وجو کنید.',
    'در جزئیات، سایت مقصد، تغییر پیشنهادی و نسخهٔ قبلی را بررسی کنید. درخواست را تأیید یا رد کنید.',
    'در «نتیجه‌ها» رسید عملیات و دلیل خطا را ببینید. اگر اجرای یک عملیات نامطمئن بود، پیش از ساخت درخواست تازه وضعیت سایت را بررسی کنید.',
  ]},
  {id:'media', group:'محتوا و رسانه', title:'ارسال تصویر به رسانه‌های وردپرس', page:'uploads', steps:[
    'تصویر را به پیام ChatGPT پیوست کنید و سایت مقصد را در پیام بنویسید.',
    'در صورت نیاز متن جایگزین تصویر را هم بنویسید. هر درخواست یک فایل JPEG، PNG، GIF یا WebP تا ۲ مگابایت می‌پذیرد.',
    'در کارت چت یا در پنل تأیید کنید. پس از ثبت، شناسهٔ رسانه و لینک تصویر را در نتیجه ببینید.',
    'اگر میزبان چت فایل را به ابزار نمی‌رساند، از صفحهٔ «ارسال تصویر» فایل را از دستگاه خود انتخاب کنید.',
  ], example:'این تصویر را در رسانه‌های وردپرس سایت بستنی تحفه ثبت کن. متن جایگزین: بستنی شکلاتی.'},
  {id:'content', group:'محتوا و رسانه', title:'نوشته‌ها، برگه‌ها، دسته‌ها و دیدگاه‌ها', page:'content', steps:[
    'از منوی نوع محتوا، نوشته‌ها، برگه‌ها، رسانه، دسته‌ها، برچسب‌ها یا دیدگاه‌ها را انتخاب کنید و در همان بخش جست‌وجو کنید.',
    'برای ویرایش، مورد را باز کنید و فیلدهای موردنظر را تغییر دهید. وضعیت انتشار را پیش از ثبت پیشنهاد بررسی کنید.',
    'برای نوشته یا برگهٔ موجود، «نسخه‌های پیشین» مسیر مشاهده و پیشنهاد بازیابی است.',
    'تنظیمات عمومی سایت در «تنظیمات سایت» و سبک نوشتن یا دستورالعمل‌های ثابت در «راهنمای دستیار» مدیریت می‌شوند.',
  ]},
  {id:'theme', group:'محتوا و رسانه', title:'قالب آزمایشی، فایل‌ها و پیش‌نمایش', page:'theme', steps:[
    'یک پیش‌نویس از قالب فعلی بسازید یا از قالب تازه شروع کنید. فایل‌های پیش‌نویس را از همان صفحه باز کنید.',
    'تغییر فایل را در نسخهٔ پیش‌نویس ذخیره و نتیجه را در پیش‌نمایش بررسی کنید. مشاهدهٔ پیش‌نمایش به ورود در وردپرس نیاز دارد.',
    'بعد از بررسی پیش‌نمایش و آماده‌کردن پشتیبان، پیشنهاد انتشار را ثبت و تأیید کنید. اگر قالب قبلی موجود است، گزینهٔ بازگشت از همین صفحه پیدا می‌شود.',
  ]},
  {id:'snippets', group:'محتوا و رسانه', title:'کدهای اختصاصی و بازگردانی', page:'snippets', steps:[
    'عنوان، نوع کد و محل اجرا را وارد کنید. ذخیرهٔ غیرفعال برای بررسی نسخهٔ جدید قبل از اثرگذاری روی سایت است.',
    'پیش از فعال‌سازی یا انتشار، کد و محل اجرا را بررسی کنید. مسیر بررسی سلامت عمومی و متن مورد انتظار را در صورت نیاز مشخص کنید.',
    'وضعیت انتشار و نتیجهٔ بررسی سلامت در رسید درخواست دیده می‌شود. برای توقف کد یا بازگردانی نسخه، همان اسنیپت را باز کنید.',
    'برای توقف اضطراری اجرای اسنیپت‌ها، ثابت IDEAPRESS_DISABLE_SNIPPETS را در wp-config.php فعال کنید.',
  ]},
  {id:'jobs', group:'نگهداری', title:'به‌روزرسانی‌ها و کارهای گروهی', page:'jobs', steps:[
    'در «به‌روزرسانی‌ها» سایت‌ها را انتخاب و نسخه‌های موجود را بررسی کنید. بررسی اولیه تغییری روی سایت اعمال نمی‌کند.',
    'موارد موردنظر را انتخاب کنید و پیشنهاد گروهی بسازید. در «کارهای گروهی» جزئیات و نسخه‌های مقصد را بازبینی و اجرا را تأیید کنید.',
    'پس از شروع، پیشرفت را از همان صفحه ببینید. توقف یا لغو روی موارد منتظر اثر می‌گذارد و عملیات آغازشده از نتیجهٔ خودش پیروی می‌کند.',
  ]},
  {id:'usage', group:'نگهداری', title:'سهمیهٔ روزانه و تاریخچه', page:'quota', steps:[
    'در «سهمیه و اتصال‌ها»، مصرف رزروشده و بودجهٔ روزانهٔ همین نصب را ببینید. سهمیهٔ روزانه بر اساس UTC تازه می‌شود.',
    'فضای ذخیره‌سازی و محدودیت پردازش هر درخواست جداگانه محاسبه می‌شوند. جزئیات کار گروهی در صفحهٔ خودش قرار دارد.',
    'برای دیدن عملیات ثبت‌شده، اجراکننده و زمان، «تاریخچه» را با سایت موردنظر باز کنید.',
  ]},
  {id:'trouble', group:'نگهداری', title:'رفع خطاهای رایج', page:'sites', steps:[
    'برای رفع خطای WP_ALLOWED_HOSTS، دامنهٔ درست وردپرس را در پیکربندی Worker ثبت و Worker را دوباره منتشر کنید.',
    'اگر وردپرس خطای دسترسی می‌دهد، HTTPS، فعال بودن Bridge، اعتبار مجوز و نوع دسترسی اتصال را در «سایت‌های من» بررسی کنید.',
    'اگر ابزار جدید دیده نمی‌شود، ابتدا نسخه را از /health بررسی کنید. اگر تنظیمات اتصال گزینهٔ تازه‌سازی ابزارها دارد، فهرست را دوباره بارگیری کنید.',
    'اگر پیوست وارد نمی‌شود، فرمت و اندازه را بررسی کنید یا از پنل تصویر را مستقیماً از دستگاه بفرستید.',
  ]},
];

function normalized(text) {
  return String(text).normalize('NFKC').toLocaleLowerCase('fa').replace(/[كي]/g, c=>c==='ك'?'ک':'ی').replace(/[\u200c\s]+/g,' ').trim();
}

export function renderHelp(root,{publicView=false}={}) {
  const topics = language === 'fa' ? chapters : englishChapters;
  root.innerHTML=`<section class="intro help-intro">
    <div><h1>${t('help')}</h1><p>${copy('از اتصال اولین سایت تا تأیید تغییر، ارسال تصویر و نگهداری وردپرس.','Connect a site, review changes, upload images and maintain WordPress.')}</p></div>
    ${publicView?`<a class="secondary" href="#connect">${copy('بازگشت به ورود','Back to sign-in')}</a>`:`<button type="button" class="secondary" data-view="connect">${t('connect')}</button>`}
  </section>
  <div class="guide-layout">
    <div class="card guide-search-box"><label><span>${copy('جست‌وجو در راهنما','Search the guide')}</span><input class="guide-search" type="search" placeholder="${copy('اتصال، تصویر، تأیید، سهمیه…','Connection, image, approval, quota…')}" autocomplete="off"></label><p class="guide-count" role="status"></p></div>
    <nav class="card guide-index" aria-label="موضوعات راهنما"></nav>
    <div class="guide-results"></div>
  </div>`;
  const input=root.querySelector('.guide-search');
  const index=root.querySelector('.guide-index');
  const results=root.querySelector('.guide-results');
  const count=root.querySelector('.guide-count');
  const fa=new Intl.NumberFormat(language);
  const update=()=>{
    const words=normalized(input.value).split(' ').filter(Boolean);
    const visible=topics.filter(c=>{
      const match=normalized([c.group,c.title,c.example,...c.steps].join(' '));
      return words.every(term=>match.includes(term));
    });
    index.innerHTML=[...new Set(visible.map(c=>c.group))].map(group=>`<div><strong>${group}</strong>${visible.filter(c=>c.group===group).map(c=>`<button type="button" data-guide="${c.id}">${c.title}</button>`).join('')}</div>`).join('');
    index.hidden=!visible.length;
    results.innerHTML=visible.map(c=>`<article class="card guide-chapter" data-chapter="${c.id}" tabindex="-1">
      <p class="guide-category">${c.group}</p><h2>${c.title}</h2><ol>${c.steps.map(step=>`<li>${step}</li>`).join('')}</ol>
      ${c.example?`<blockquote>${c.example}</blockquote>`:''}
      ${publicView?'':`<button class="secondary" type="button" data-view="${c.page}">${copy('باز کردن این بخش ←','Open this section →')}</button>`}
    </article>`).join('')||`<div class="card empty"><h2>${copy('موضوعی پیدا نشد','No topics found')}</h2><p>${copy('عبارت کوتاه‌تری وارد کنید.','Try a shorter search.')}</p></div>`;
    count.textContent=`${fa.format(visible.length)} ${copy('موضوع',visible.length===1?'topic':'topics')}`;
  };
  index.addEventListener('click',event=>{
    const id=event.target.closest('[data-guide]')?.dataset.guide;
    const target=[...results.querySelectorAll('[data-chapter]')].find(x=>x.dataset.chapter===id);
    if(target){target.scrollIntoView({block:'start'});target.focus({preventScroll:true});}
  });
  input.addEventListener('input',update);
  update();
}
