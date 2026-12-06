# ارتقا به IdeaPress 0.5.0 و Bridge 0.3.0

این نسخه ۵۳ ابزار MCP دارد؛ ۲۵ ابزار به نسخهٔ قبلی اضافه شده‌اند. قابلیت‌ها داخل همان اتصال IdeaPress Web در ChatGPT و اتصال MCP در Codex قابل استفاده‌اند. برای سایت‌های WordPress تک‌سایته طراحی شده است.

## چه چیزی اضافه شده است؟

| قابلیت | ابزار | شرط استفاده |
|---|---|---|
| خواندن و ذخیرهٔ ساختار Elementor | `get_elementor`, `save_elementor` | Elementor فعال؛ هش فعلی سند |
| ساخت/حذف/جابه‌جایی کانتینر، سکشن و ویجت | `patch_elementor` | نوع عنصر باید در همان نصب Elementor فعال باشد |
| کنترل‌های واقعی Core، Pro و افزونه‌های جانبی | `elementor_widgets` | Pro/افزونهٔ مربوط و مجوزهای آن باید روی خود سایت فعال باشند |
| تنظیمات موبایل/تبلت، فاصله‌ها، ستون‌ها و Query | `patch_elementor` | ابتدا نام و نوع کنترل را از ویجت واقعی بخوانید؛ کلید حدس‌زده استفاده نکنید |
| عیب‌یابی و بازگردانی Elementor | `diagnose_elementor`, `list_elementor_backups`, `restore_elementor` | پیش از هر ذخیره، نسخهٔ قابل‌بازگشت ساخته می‌شود |
| REST API همهٔ namespaceهای فعال | `list_rest_routes`, `read_rest_api`, `write_rest_api` | مجوزهای خود مسیر وردپرس حفظ می‌شوند؛ سیاست namespace قابل محدودسازی است |
| اجرای WP-CLI واقعی | `wp_cli_info`, `wp_cli` | نصب CLI روی هاست و فعال بودن `proc_open`؛ تنظیم مسیر مورد اعتماد توسط مدیر هاست |
| نصب، فعال/غیرفعال‌سازی، به‌روزرسانی و حذف افزونه/قالب | `get_inventory`, `manage_extension` | قابلیت مدیریتی متناظر وردپرس؛ نصب از WordPress.org؛ تغییر فایل‌ها نیازمند دسترسی مستقیم فایل‌سیستم |
| به‌روزرسانی هسته | `refresh_updates`, `update_core` | نسخه/locale دقیقِ پیشنهادشده توسط وردپرس و پشتیبان کامل |
| به‌روزرسانی گروهی چند سایت | `fleet_updates`, `fleet_status` | هر مورد، پیشنهاد و نتیجهٔ مستقل و پایدار دارد؛ اجرا از پنل مالک |
| فرمان‌های نگهداری | `maintenance` | پاک‌کردن Object Cache، rewrite، CSS المنتور یا کش LiteSpeed، در صورت وجود |
| Abilities API افزونه‌های سازگار | `list_abilities`, `run_ability` | WordPress دارای Abilities API و ثبت واقعی آن قابلیت توسط افزونه |
| Lighthouse و PageSpeed | `audit_page` | سرویس واقعی Google؛ سهمیهٔ API و در صورت نیاز کلید اختصاصی |
| HTML پس از اجرای JavaScript | `render_page` | Cloudflare Browser Run با binding مرورگر یا API token مخصوص سرویس |
| بررسی آمادگی سرویس‌ها و تشخیص درخواست PHP | `analysis_status`, `get_diagnostics` | اعداد PHP فقط متعلق به همان درخواست مدیریتی هستند |

ویژگی‌های قبلی محتوا، رسانه، فایل قالب آزمایشی، پیش‌نمایش و بازگشت قالب باقی مانده‌اند. هیچ polling یا اسکریپت عمومی جدیدی برای بازدیدکننده اضافه نشده است. ماژول‌های مدیریتی جدید PHP فقط برای درخواست REST بارگذاری می‌شوند. ممیزی سرعت و اجرای مرورگر فقط در پاسخ به درخواست مشخص انجام می‌شوند؛ این طراحی جای اندازه‌گیری A/B مصرف CPU/RAM را نمی‌گیرد.

## مراحل ارتقا در ویندوز

۱. در وردپرس، ZIP افزونهٔ `ideapress-bridge-0.3.0.zip` را از «افزونه‌ها ← افزودن ← بارگذاری» نصب کنید و جایگزینی نسخهٔ فعلی را تأیید کنید. پوشهٔ افزونه همچنان `ideapress` است. اتصال و Application Password قبلی حفظ می‌شوند.

۲. محتوای پوشهٔ `ideapress` داخل ZIP سورس 0.5.0 را روی **همان پوشهٔ پروژهٔ فعلی** کپی و فایل‌های هم‌نام کد را جایگزین کنید. فایل‌های واقعی `cloudflare/wrangler.jsonc`، `.secrets.json`، `.dev.vars`، `.env` و داده‌های شخصی داخل ZIP نیستند و نباید حذف شوند. وابستگی جدیدی اضافه نشده؛ اگر `node_modules` فعلی موجود است، نصب مجدد لازم نیست.

۳. CMD را در همان پوشه باز کنید و اجرا کنید:

```cmd
npm.cmd run cf:upgrade -- --hosts bastanitohfeh.com,www.bastanitohfeh.com
npm.cmd run cf:deploy
```

دستور اول تنظیمات دیتابیس و رمزها را نگه می‌دارد، allowlist را برای سایت شما تنظیم می‌کند و binding مرورگر `BROWSER` را اضافه می‌کند. دستور دوم migration جدید `0002_fleet_jobs.sql` را روی **همان دیتابیس موجود** اجرا و Worker را منتشر می‌کند. دیتابیس جدید نسازید؛ `ENCRYPTION_KEY` را عوض نکنید. رمزهای موجود همراه کد منتشر می‌شوند؛ رمزهای دیگری که قبلاً روی Worker ثبت شده و در فایل محلی نیستند، حفظ می‌شوند.

۴. در صفحهٔ اتصال **IdeaPress Web** در ChatGPT، ابزارها را Refresh کنید تا فهرست جدید دریافت شود. برای استفادهٔ وب از مسیر رسمی «Add custom MCP server» و OAuth/DCR استفاده می‌شود؛ واردکردن ZIP پلاگین به‌تنهایی اتصال وب ایجاد نمی‌کند. اتصال موجود را نگه دارید. اگر میزبان گفتگو فهرست قبلی ابزارها را نگه داشته است، پس از Refresh اتصال، ابزارهای در دسترس گفتگو را بررسی کنید.

۵. در همین چت درخواست کنید: «با IdeaPress Web، اطلاعات سایت و فهرست ابزارها و وضعیت سرویس‌های تحلیل را بررسی کن.» Bridge باید 0.3.0 و سلامت Worker باید 0.5.0 گزارش شود.

## راه‌اندازی قابلیت‌های وابسته به هاست/سرویس

### WP-CLI

در `wp-config.php`، قبل از خط بارگذاری وردپرس، مسیر واقعی مورد تأیید مدیر هاست را تنظیم کنید. این‌ها مثال‌اند و باید با مسیر واقعی هاست جایگزین شوند:

```php
define('IDEAPRESS_WP_CLI', '/home/ACCOUNT/bin/wp-cli.phar');
define('IDEAPRESS_PHP_CLI', '/usr/bin/php');
```

اگر مسیر، فایل اجرایی `wp` باشد، مانند `/usr/local/bin/wp`، مستقیماً بدون shell اجرا می‌شود. آرگومان‌ها یک لیست‌اند، مثلاً `["plugin","list","--format=json"]`. مسیر سایت، URL و کاربر از اتصال تعیین می‌شوند و قابل تعویض با آرگومان نیستند. همهٔ فرمان‌ها از مسیر تأیید مالک می‌گذرند. سقف اجرا ۲۵ ثانیه و سقف خروجی حدود ۱ مگابایت است. در هاستی که اجرای process ممنوع است، `wp_cli_info` محدودیت واقعی را گزارش می‌کند؛ بقیهٔ مدیریت وردپرس به CLI وابسته نیست.

### سیاست REST

پیش‌فرض، دسترسی مدیر به namespaceهای نصب‌شده با حفظ permission callback همان مسیر است. برای محدودکردن، در `wp-config.php` مثلاً بنویسید:

```php
define('IDEAPRESS_REST_NAMESPACES', array('wp/v2', 'wc/v3', 'elementor/v1'));
```

فقط مسیر محلی زیر `/wp-json` پذیرفته می‌شود. query در `params` قرار می‌گیرد. URL خارجی، مسیر پیمایشی و فراخوانی بازگشتی IdeaPress پذیرفته نمی‌شود. متدهای POST/PUT/PATCH/DELETE فقط پیشنهاد تغییر می‌سازند. برای تغییرات Elementor از ابزار تخصصی آن استفاده کنید تا پشتیبان، هش و پاک‌سازی CSS انجام شوند.

### PageSpeed و Lighthouse

ممیزی با Google PageSpeed Insights API واقعی اجرا می‌شود؛ امتیاز ساختگی یا تخمینی تولید نمی‌شود. آزمایش بدون کلید در این محیط پاسخ 429 سهمیه دریافت کرد. برای استفادهٔ قابل اتکا، کلید Google PageSpeed Insights خودتان را به‌عنوان Worker secret ثبت کنید:

```cmd
npx.cmd wrangler secret put PAGESPEED_API_KEY --config cloudflare/wrangler.jsonc
```

کلید را فقط در ورودی خصوصی دستور وارد کنید، نه در گفتگو. برای مسیر Node، همین نام در `.env` قابل تنظیم است. دسته‌های performance، accessibility، best-practices و seo و نمای mobile/desktop پشتیبانی می‌شوند. پاسخ شامل زمان ممیزی، معیارهای آزمایشگاهی و دادهٔ میدانی موجود است؛ خطا یا نبود داده گزارش می‌شود.

### DOM رندرشده

روی Workers، دستور ارتقا binding زیر را اضافه می‌کند و برای فراخوانی Browser Run به API token نیازی نیست:

```json
"browser": {"binding":"BROWSER"}
```

این ابزار یک صفحهٔ عمومی از دامنهٔ متصل را با viewport انتخاب‌شده باز می‌کند و HTML پس از اجرای JavaScript و انتظار برای network idle را برمی‌گرداند. رمز وردپرس، cookie ورود، nonce و نشانی پیش‌نمایش خصوصی به سرویس تحلیل ارسال نمی‌شوند. روی Node، می‌توانید `BROWSER_ACCOUNT_ID` و `BROWSER_API_TOKEN` مخصوص Browser Run را تنظیم کنید.

Browser Run سهمیهٔ جدا دارد؛ در مستندات بررسی‌شدهٔ Cloudflare، پلن Free دارای ۱۰ دقیقه استفاده از مرورگر در روز است. کد، پلن حساب را ارتقا نمی‌دهد. Quick Action واقعی مرورگر در workerd محلی پشتیبانی نمی‌شود و اجرای زندهٔ آن باید پس از انتشار، در حساب Cloudflare خودتان بررسی شود.

## ترتیب استفاده و تأیید تغییرات

- Elementor: خواندن سند و کنترل ویجت ← ثبت پیشنهاد با هش فعلی ← بررسی در پنل ← تأیید ← بررسی نتیجه با `get_operation` و در صورت نیاز `render_page`.
- به‌روزرسانی: درخواست `refresh_updates` ← تأیید بررسی نسخه‌ها ← خواندن `get_inventory` ← پیشنهاد نسخهٔ دقیق ← تأیید پشتیبان و اجرا.
- گروهی: حداکثر ۳۰ هدف در هر برنامه؛ پنل هر سایت، افزونه/قالب و نسخه را پیش از اجرای گروه نمایش می‌دهد. درخواست‌ها به‌ترتیب اجرا و نتیجهٔ هر مورد جداگانه در D1/SQLite ثبت می‌شود. بستن پنل یا قطع شبکه می‌تواند اجرای گروه را در میانه متوقف کند؛ موارد موفق دوباره اجرا نمی‌شوند و موارد ناموفق/نامشخص نیازمند بررسی و پیشنهاد تازه‌اند. پیشنهادها پس از ۳۰ دقیقه منقضی می‌شوند.

## دامنهٔ آزمون و مواردی که هنوز اجرای زنده نشده‌اند

آزمون WordPress/Elementor با WordPress 6.9.x، PHP 8.3 و Elementor 3.31.2 واقعی انجام شده است. نصب و به‌روزرسانی افزونه/قالب با Upgrader واقعی و بسته‌های آزمایشی محلی انجام می‌شود. کنترل‌های Pro از ویجت نصب‌شده کشف می‌شوند، اما یک بستهٔ دارای مجوز Elementor Pro در محیط آزمون نصب نشده است. API اجرای WP-CLI و Core_Upgrader پیاده‌سازی شده‌اند؛ اجرای WP-CLI روی هاست واقعی و ارتقای کامل هستهٔ سایت کاربر در این آزمون انجام نشده‌اند. فراخوانی زندهٔ Browser Run، موفقیت PageSpeed با کلید شخصی و محدودیت CPU پلن Free باید روی حساب مقصد سنجیده شوند. هیچ درصدی برای سربار افزونه یا برابری کامل با همهٔ امکانات سرویس تجاری WPVibe ادعا نمی‌شود.

## منابع API

- [ساختار دادهٔ Elementor](https://developers.elementor.com/docs/data-structure/)
- [چرخهٔ ذخیرهٔ سند Elementor](https://github.com/elementor/elementor/blob/main/core/base/document.php)
- [WordPress Plugin Upgrader](https://developer.wordpress.org/reference/classes/plugin_upgrader/)
- [WordPress Abilities API](https://developer.wordpress.org/apis/abilities-api/)
- [Google PageSpeed API](https://developers.google.com/speed/docs/insights/v5/reference/pagespeedapi/runpagespeed)
- [Cloudflare rendered content](https://developers.cloudflare.com/browser-run/quick-actions/content-endpoint/)
- [Cloudflare Browser Run pricing](https://developers.cloudflare.com/browser-run/pricing/)
