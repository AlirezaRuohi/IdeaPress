# برنامهٔ تکمیل محصول IdeaPress

شاخه: `complete/ideapress-product-and-redesign` · مبنا: `docs/PRODUCT_COMPLETION_AUDIT.fa.md`

## ترتیب کارها

| مرحله | کار | فایل‌ها | وابستگی | وضعیت |
|---|---|---|---|---|
| 1 | زیرساخت i18n مشترک SaaS: `language.js` برای `saas.html`، کلیدهای جدید `locale-data.js` | `public/locale-data.js`, `public/language.js`, `public/saas.html` | — | انجام |
| 2 | بازنویسی `saas.js` با i18n، `dir`/`lang` پویا، اعداد/تاریخ زبان‌محور، حالت‌های Loading/Error، Onboarding وضعیت دامنه | `public/saas.js` | 1 | انجام |
| 3 | Design System: توکن‌های رنگ/فاصله/شعاع/حرکت + Dark Mode در `style.css` و `saas.css` | `public/style.css`, `public/saas.css` | — | انجام |
| 4 | بازطراحی صفحهٔ ورود/ثبت‌نام SaaS (معرفی ارزش، مراحل ۱-۲-۳، کارت‌ها) و صفحهٔ حساب (Stepper وضعیت دامنه) و پنل مدیر (فیلتر، Badge، Dialog) | `public/saas.html`, `public/saas.css` | 2,3 | انجام |
| 5 | قابلیت‌های حساب: تغییر رمز، خروج از همهٔ دستگاه‌ها، حذف امن حساب | `cloudflare/saas-worker.js`, `cloudflare/saas-accounts.js`, `public/saas.js` | 2 | انجام |
| 6 | قابلیت‌های مدیر: فیلتر وضعیت دامنه، نمایش نام مالک در صف بررسی، خطای زبان‌محور | `cloudflare/saas-accounts.js`, `cloudflare/saas-worker.js` | 2 | انجام |
| 7 | i18n فضای کاری: `app.js` (titles، consent، منو، خطاهای اصلی)، `selects.js`، `language.js` | `public/app.js`, `public/selects.js`, `public/language.js` | 1 | انجام |
| 8 | Onboarding در فضای کاری (نوار راه‌اندازی مرحله‌به‌مرحله در صفحهٔ «سایت‌های من» و «اتصال») | `public/app.js` | 7 | انجام |
| 9 | تست چندزبانگی `test/i18n.test.js` | `test/i18n.test.js` | 1,7 | انجام |
| 10 | تست بصری چندزبانه/چند Viewport + Dark Mode `test/saas-i18n-browser.mjs` | `test/saas-i18n-browser.mjs` | 4 | انجام |
| 11 | به‌روزرسانی مستندات (`SAAS.fa.md`, `README.md`, `LOCALIZATION.md`) | `docs/*` | همه | انجام |
| 12 | اجرای کامل تست‌ها، Commit، PR | — | همه | انجام |

## اصول غیرقابل مذاکره

- هیچ پرداخت/اشتراک/Billing.
- هیچ حذف یا تغییر در مسیرهای گیت دامنه، جداسازی Workspace، OAuth/PKCE، SSRF و CSP.
- همهٔ انتخابگرهای مورد انتظار تست‌های موجود حفظ می‌شوند.
- متن‌های فنی طولانی فارسی در `platform.js` به‌صورت آگاهانه ترجمه نمی‌شوند تا ترجمهٔ بی‌کیفیت ساخته نشود؛ در عوض عنوان‌ها، برچسب‌ها و پیام‌های اصلی ترجمه می‌شوند.
