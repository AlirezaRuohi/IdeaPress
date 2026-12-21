# ممیزی تکمیل محصول IdeaPress

تاریخ: 2026-12-21 · شاخهٔ کار: `complete/ideapress-product-and-redesign` · پایه: `main` @ `4a3be17` · نسخهٔ محصول: 1.0.0

این سند وضعیت واقعی مخزن را پیش از تغییرات ثبت می‌کند. مبنای آن کد، migrationها، تست‌ها و اجرای واقعی آن‌هاست، نه متن README.

## ۱. نقشهٔ معماری فعلی

```
┌────────────────────────────┐        ┌──────────────────────────────┐
│ Cloudflare Worker SaaS     │        │ Cloudflare Worker شخصی        │
│ ideapress-saas             │        │ ideapress-mcp                 │
│  D1 ACCOUNTS (حساب/دامنه)   │        │  D1 DB (سایت‌های یک مالک)      │
│  DO WORKSPACES (هر کاربر)   │        │  Queue JOBS                   │
│  Queue ideapress-saas-jobs │        │  Durable Object ندارد          │
└─────────────┬──────────────┘        └──────────────┬───────────────┘
              │ /w/<id> → DO IdeaPressWorkspace      │
              │   همان createWorker() در cloudflare/ │
              ▼                                      ▼
      public/ (Static Assets)  ←  index.html + app.js + style.css  (فضای کاری)
                               ←  saas.html + saas.js + saas.css   (ورود/حساب/مدیر)
                               ←  locale-data.js (۲۱ زبان، ۳۰ کلید)
                               ←  help.js / help-en.js (راهنما، فقط fa/en)
                               ←  selects.js (Combobox سفارشی برای همهٔ <select>)
                               ←  platform.js / requests.js / connections.js
              │
              ▼
      افزونهٔ WordPress Bridge 1.0.0 (plugin/ideapress)  ←  REST /wp-json/ideapress/v1
      سرور Node مدیر سرویس (server/) — همان createWorker روی Express
```

- `cloudflare/worker.js` (`createWorker`): موتور مشترک شخصی و SaaS — MCP، OAuth/PKCE، تأیید عملیات، سهمیه، صف، فایل‌ها، اسنیپت‌ها، قالب، آپلود.
- `cloudflare/saas-worker.js`: مسیرهای حساب (`/account/*`)، مدیر (`/admin/api/*`)، مسیریابی `/w/<id>` به Durable Object، صف و cron پاک‌سازی.
- `cloudflare/saas-accounts.js`: ثبت‌نام/ورود (PBKDF2 100k + pepper)، نشست (هش‌شده)، دامنه‌ها، رویدادها، Rate limit.
- `server/*`: نسخهٔ Node همان موتور (Express 5) برای مدیر سرویس شخصی؛ `server/index.js` و `server/app.js`.
- `public/*`: SPA بدون فریم‌ورک (ESM)، یک صفحهٔ فضای کاری و یک صفحهٔ SaaS.
- `test/*`: ۹۴ تست `node --test` + `cloudflare-runtime.mjs` (۱۲۲ assertion) + `saas-runtime.mjs` + Playwright (`browser.mjs`، `approval-browser.mjs`، `saas-browser.mjs`) + تست‌های PHP/WordPress.

## ۲. صفحات و ماژول‌ها

| صفحه | فایل | زبان‌ها | وضعیت |
|---|---|---|---|
| ورود مالک (شخصی) | `index.html` + `app.js` | ۲۱ زبان برای ۳۰ کلید؛ بقیهٔ متن‌ها فقط fa/en | ناقص از نظر i18n |
| راهنمای عمومی | `help.js` / `help-en.js` | fa/en | فقط دو زبان |
| فضای کاری | `index.html` + `app.js` + `platform.js` + `requests.js` + `connections.js` | fa/en برای بیشتر متن‌ها | ناقص |
| ورود/ثبت‌نام SaaS | `saas.html` + `saas.js` | فقط فارسی | ناقص |
| حساب کاربری و دامنه | `saas.js` | فقط فارسی | ناقص |
| پنل مدیر | `saas.js` | فقط فارسی | ناقص |
| کارت تأیید داخل چت | `server/approval-ui.js` | ۲۱ زبان برای ۳ کلید | ناقص |

## ۳. مسیرهای اصلی کاربران

1. **بازدیدکنندهٔ بدون حساب** → `/` → ثبت‌نام (نام، ایمیل، رمز ≥۱۲) → حساب کاربری.
2. **کاربر بدون دامنهٔ تأییدشده** → فقط صفحهٔ حساب؛ `/workspace` → 303 به `/account?domain_status=pending`؛ `/w/<id>/*` → 303/403.
3. **کاربر با دامنهٔ تأییدشده** → دکمهٔ «ورود به فضای کاری» فعال → `/workspace` → `/w/<id>/`.
4. **مالک فضای کاری** → اتصال WordPress (ویزارد یا رمز برنامه)، محتوا، درخواست‌ها/تأیید، قالب، اسنیپت، رسانه، صف، مجوزها، سهمیه، تاریخچه، تنظیمات، راهنما.
5. **مدیر سرویس** → `SAAS_ADMIN_PATH` با `SAAS_ADMIN_PASSWORD` → جست‌وجو/فیلتر کاربران، جزئیات، تعلیق/فعال‌سازی، بررسی دامنه، افزودن/لغو دامنه، سوابق.
6. **کاربر ChatGPT/Codex** → نشانی MCP یا بستهٔ پلاگین → OAuth (DCR + PKCE) → ابزارهای MCP.
7. **عملیات نیازمند تأیید** → `pending_approval` → کارت تأیید یا پنل → `approve`/`decline`.
8. **حساب تعلیق‌شده** → نشست‌ها پاک، ورود 401، MCP 404.

## ۴. قابلیت‌های سالم (حفظ می‌شوند)

| ماژول | قابلیت | شاهد |
|---|---|---|
| SaaS | ثبت‌نام/ورود/خروج، PBKDF2+pepper، یکتایی ایمیل، Rate limit | `saas-runtime.mjs`، `saas-accounts.js` |
| SaaS | کنترل دامنه در UI + API + مسیر مستقیم | `saas-runtime.mjs` (۳۰۳/۴۰۳) و `saas-browser.mjs` |
| SaaS | جداسازی Workspaceها و رد دسترسی متقابل | `saas-runtime.mjs` |
| SaaS | تعلیق/فعال‌سازی، ابطال نشست و توکن MCP | `saas-runtime.mjs` |
| SaaS | پنل مدیر: جست‌وجو، فیلتر، صفحه‌بندی، آمار، جزئیات، سوابق | `saas-runtime.mjs` + `saas-browser.mjs` |
| Workspace | ویزارد اتصال بدون رمز، تأیید در وردپرس، قطع اتصال | `browser.mjs`، `connections.js` |
| Workspace | درخواست‌ها، فیلتر، تأیید/رد، تصویر شاخص، صف گروهی با تأیید پشتیبان | `browser.mjs`، `approval-browser.mjs` |
| Workspace | قالب پیش‌نویس، جست‌وجو/ویرایش فایل، انتشار/بازگشت | `browser.mjs` |
| Workspace | اسنیپت بومی، نسخه‌ها، توقف اضطراری | `browser.mjs`، `test/wordpress-snippets-*` |
| Workspace | آپلود تصویر محلی با توکن یک‌بارمصرف | `browser.mjs` |
| Workspace | سهمیه، صف، تاریخچه، تنظیمات، راهنما، دستیار چت | `browser.mjs`، `platform.js` |
| امنیت | SSRF، رمزگذاری AES-GCM، OAuth/PKCE، منشأ درخواست، CSP | `security.test.js`، `cloudflare-network.test.js` |
| اتصال | ۲۱ زبان برای کلیدهای مشترک با RTL/LTR | `locale-data.js`، `browser.mjs` |

## ۵. قابلیت‌های ناقص / معیوب (شکاف‌های شناسایی‌شده)

| # | ماژول | مشکل | اولویت |
|---|---|---|---|
| G1 | SaaS | `saas.html/saas.js` کاملاً فارسی است؛ کاربر انگلیسی‌زبان نمی‌تواند ثبت‌نام/حساب/مدیر را بفهمد. `dir` و `lang` ثابت `fa/rtl`. | P1 |
| G2 | SaaS | `Intl.NumberFormat('fa-IR')` و تاریخ فارسی برای همهٔ زبان‌ها. | P2 |
| G3 | SaaS | هیچ حالت Dark Mode وجود ندارد؛ `color-scheme: light` ثابت. | P2 |
| G4 | SaaS | بعد از ثبت‌نام کاربر مستقیم به `/account` می‌رود اما پیام «مرحلهٔ بعد» ندارد؛ وضعیت دامنه (pending/approved/rejected/none) در URL و متن فقط توصیفی است. | P1 |
| G5 | SaaS | دکمه‌های «تأیید/رد» دامنه با `window.confirm` بومی و بدون نمایش نام کاربر در پنل مدیر. | P2 |
| G6 | SaaS | حساب کاربری: تغییر رمز عبور، مدیریت نشست‌ها، خروج از همهٔ دستگاه‌ها وجود ندارد. | P1 |
| G7 | SaaS | بازیابی رمز عبور و تأیید ایمیل وجود ندارد (نیازمند سرویس ایمیل + Secret؛ فقط ساختار آماده). | P2 |
| G8 | SaaS | مدیر: فیلتر دامنه‌ها (همه/منتظر/تأییدشده/ردشده)، صفحه‌بندی رویدادها و جست‌وجوی دامنه ندارد. | P2 |
| G9 | Workspace | `titles`، `intro`ها، فرم‌ها، دکمه‌ها و پیام‌های خطای `app.js`، `platform.js`، `requests.js`، `connections.js` فقط فارسی‌اند؛ زبان‌های غیرفارسی متن ناهمگون می‌بینند. | P1 |
| G10 | Workspace | `locale-data.js` فقط ۳۰ کلید دارد؛ صفحه‌های اصلی فضای کاری ترجمه نشده‌اند. | P1 |
| G11 | Workspace | `selects.js` متن جایگزین «انتخاب گزینه» و «گزینه‌ای موجود نیست» را به فارسی ثابت دارد. | P2 |
| G12 | Workspace | `document.title` فضای کاری همیشه «IdeaPress — اتصال ChatGPT و Codex» است. | P2 |
| G13 | Workspace | `showConsent` متن فارسی ثابت؛ `consent` صفحهٔ تأیید OAuth برای کاربران غیرفارسی. | P2 |
| G14 | UI | Dark Mode ندارد؛ توکن‌های رنگ فقط Light. | P2 |
| G15 | UI | Skeleton/Loading در بعضی بخش‌ها فقط «در حال دریافت…» است. | P3 |
| G16 | UI | صفحهٔ ورود SaaS معرف ارزش محصول نیست (بدون توضیح مراحل). | P2 |
| G17 | Motion | Transitions هدفمند و `prefers-reduced-motion` در CSS هست، اما انیمیشن‌های ورودی صفحه/مودال/Toast وجود ندارد. | P3 |
| G18 | A11y | `role="alert"` روی `<p class="saas-error">` هست اما اتصال `aria-describedby` به فیلدها کامل نیست. | P2 |
| G19 | Test | تست چندزبانگی برای کلیدهای ناقص/فارسی‌مانده/جهت صفحه وجود ندارد. | P1 |
| G20 | Test | تست بصری چند Viewport و چند زبان (RTL/LTR) برای SaaS و Workspace وجود ندارد. | P1 |
| G21 | Docs | `docs/SAAS.fa.md` می‌گوید بازیابی رمز ندارد؛ با تغییرات جدید باید به‌روز شود. | P2 |
| G22 | Security | `input()` در `saas-worker.js` پیام خطای انگلیسی `JSON required` می‌دهد؛ باید فارسی/زبان‌محور باشد. | P3 |
| G23 | SaaS | نشست کاربر ۸ ساعته است ولی هیچ نمایش «انقضای نشست» یا تمدید صریحی نیست. | P3 |
| G24 | SaaS | حذف امن حساب کاربری وجود ندارد. | P2 |
| G25 | Workspace | عنوان صفحه (title) و راهنمای Onboarding مرحله‌به‌مرحله (نصب Bridge → اتصال → مجوز → ChatGPT) به‌صورت تعاملی در حساب نیست. | P2 |

## ۶. مشکلات امنیتی

هیچ شکاف امنیتی بحرانی در ممیزی پیدا نشد. موارد زیر قابل قبول‌اند و حفظ می‌شوند: CSP سخت‌گیرانه (`script-src 'self'`), `HttpOnly`/`SameSite`, `Secure` در HTTPS, مقایسهٔ ثابت‌زمان رمز, Rate limit ثبت‌نام/ورود/مدیر, اعتبارسنجی `Origin`, جلوگیری از دسترسی متقابل Workspace, عدم افشای `password_hash`.

نکات بهبود (غیر بحرانی):
- S1: `login` برای حساب تعلیق‌شده همان 401 «اطلاعات ورود معتبر نیست» می‌دهد (خوب) — حفظ شود.
- S2: در `saas.js` مقدار خطا مستقیماً در DOM `textContent` می‌رود (XSS ندارد) — حفظ شود.
- S3: `admin` می‌تواند فقط `email/name/status/domains/events` ببیند؛ رمز و توکن هرگز — حفظ شود.
- S4: `POST /account/logout` بدون CSRF token است اما `Origin` بررسی می‌شود و کوکی `SameSite=Lax` است — قابل قبول.

## ۷. بدهی فنی

- `public/app.js` یک فایل ۴۴KB با رشته‌های HTML درون‌خطی و متن‌های فارسی است؛ بدون فریم‌ورک، حفظ می‌شود ولی رشته‌های متن به یک ماژول i18n منتقل می‌شوند.
- `locale-data.js` تک‌فایلی JSON بزرگ است؛ کلیدهای جدید به همان ساختار اضافه می‌شوند (سازگار با `locales.js` و `approval-ui.js`).
- `platform.js` بدون هیچ i18n است؛ فقط عنوان‌ها و برچسب‌های اصلی ترجمه می‌شوند (متن‌های فنی طولانی فارسی می‌مانند تا از ترجمهٔ ماشینی بی‌کیفیت جلوگیری شود؛ در سند ثبت می‌شود).
- `cloudflare/saas-worker.js` همهٔ خطاها فارسی است؛ برای کاربر غیرفارسی قابل فهم نیست → کلیدهای خطا با کد `error_code` اضافه می‌شود و کلاینت پیام زبان‌محور می‌سازد.

## ۸. اولویت توسعه

| اولویت | کارها |
|---|---|
| P0 | حفظ کنترل‌های امنیتی؛ هیچ تغییر شکستنی در مسیرهای گیت دامنه و جداسازی Workspace |
| P1 | i18n کامل SaaS (G1، G4، G6، G19)، i18n فضای کاری (G9، G10)، تست چندزبانگی |
| P2 | Dark Mode (G3، G14)، توکن‌های طراحی، بازطراحی SaaS/حساب/مدیر، تغییر رمز و حذف حساب، فیلترهای مدیر، Onboarding، a11y |
| P3 | Motion، Skeleton، پیام‌های خطا، به‌روزرسانی مستندات |

## ۹. وابستگی‌ها

- i18n SaaS (G1) ← کلیدهای جدید در `locale-data.js` (G10) ← `language.js` برای صفحهٔ SaaS (چون `saas.html` الان `language.js` را import نمی‌کند).
- تغییر رمز (G6) ← جدول `saas_accounts` (فقط `password_hash` موجود است؛ تغییر رمز = `UPDATE password_hash` + ابطال نشست‌ها با `auth_epoch`).
- حذف حساب (G24) ← `ON DELETE CASCADE` روی `saas_domains/sessions/events` موجود است؛ حذف رکورد کافی است.
- Dark Mode ← توکن‌های CSS در `style.css` و `saas.css`.
- بازطراحی ← حفظ همهٔ انتخابگرهای تست‌شده (`#workspace-link`, `#pending-domains tr`, `#admin-users tr`, `#mcp-endpoint`, `#resource + .choice` و…).

## ۱۰. معیار پذیرش

- همهٔ ۹۴ تست `npm test`، `npm run cf:test`، `npm run cf:saas:test -- --browser`، `npm run test:browser`، `npm run test:approval:browser` پاس.
- تست جدید `test/i18n.test.js`: هر ۲۱ زبان همهٔ کلیدها را دارند، خالی نیستند، متن فارسی در زبان غیرفارسی نیست، `dir` درست است.
- تست جدید `test/saas-i18n-browser.mjs`: صفحهٔ ورود/حساب/مدیر در `en`، `ar`، `fa`، `zh-Hans` بدون overflow و با متن زبان درست.
- تست جدید Dark Mode: `prefers-color-scheme: dark` رنگ‌های متفاوت و خوانا می‌دهد.
- هیچ رگرسیونی در تست‌های مرورگری موجود (انتظار متن‌های فارسی مشخص).
- بدون سیستم پرداخت.
