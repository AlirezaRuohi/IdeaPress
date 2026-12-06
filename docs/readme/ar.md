# IdeaPress

[فارسی](../../README.md) · [English](en.md) · **العربية** · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

<div dir="rtl" lang="ar">

[تنزيل WordPress Bridge 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [الشيفرة المصدرية 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [ملاحظات الإصدار](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

أدر ووردبريس من داخل **ChatGPT وCodex**. يشغّل IdeaPress أدوات ووردبريس عبر MCP ويعيد النتائج في المحادثة نفسها. يعمل الاتصال دون واجهة محادثة منفصلة أو مفتاح API للنموذج.

## المكوّنات

- **إضافة WordPress Bridge 1.0.0** لإدارة ملفات القوالب والمعاينة والنشر والتراجع واستيراد الوسائط.
- **خادم MCP 1.0.0** يستخدم Streamable HTTP وOAuth/PKCE ويحمي بيانات الاعتماد.
- **حزمة ChatGPT/Codex** تُنشأ من عنوان الخادم العام وتتضمّن البيان واتصال OAuth والأيقونة ودليل الاستخدام.
- **لوحة الاتصالات** لإضافة المواقع والسماح للعملاء ومراجعة التغييرات. تدعم لوحة المفاتيح وتوفّر مساعدة قابلة للبحث بالفارسية في `/#help` يمكن فتحها أيضاً من صفحة تسجيل الدخول.

يمكن لمالك واحد إدارة عدة مواقع واتصالات OAuth بحصّة موارد مشتركة. يعمل النقل المباشر مع Worker 1.0.0 وBridge 0.8.0 أو أحدث. [نقل الملفات والصورة البارزة (بالفارسية)](../NATIVE-MEDIA.fa.md)

## النشر على Cloudflare

يضم الإصدار Worker وتخزين D1 دائماً وOAuth وعمليات ترحيل البيانات وتهيئة Wrangler. [إعداد الخطة المجانية (بالفارسية)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

عند الترقية، انسخ `cloudflare/wrangler.jsonc` و`cloudflare/.secrets.json` إلى المسارين نفسيهما. احتفظ باسم Worker ومعرّف D1 وقيمة `ENCRYPTION_KEY`. إذا لم تُضبط ارتباطات Browser أو Queue، شغّل `npm run cf:upgrade`. ثم شغّل `npm ci` و`npm run cf:build` و`npm run cf:deploy`. استخدم `npm.cmd` في Windows CMD. يعرض `/health` الإصدار النشط.

## تشغيل خادم Node

استخدم Node.js 24.18 أو أحدث مع npm. يلزم Python 3 عند إعادة بناء ملف ZIP للإضافة. الأرشيف المنشور جاهز للتثبيت.

```sh
npm ci
npm run setup
npm start
```

افتح `http://localhost:3100` وسجّل الدخول بقيمة `ADMIN_PASSWORD` من ملف `.env`. أبقِ الملف خاصاً. لعملاء الويب، أتح الخدمة عبر HTTPS واضبط `PUBLIC_URL` على أصلها العام.

ثبّت `dist/ideapress-bridge-1.0.0.zip` من لوحة ووردبريس. في **مواقعي**، أدخل عنوان HTTPS العام ومستوى الوصول. افتح الرابط ووافق على الاتصال في ووردبريس. يمكنك أيضاً البدء من **أدوات ← IdeaPress**. كلمة مرور التطبيق خيار متقدم. احفظ كلمة مرور ووردبريس الأساسية بسرية. الإصدار يدعم تثبيتات الموقع الواحد بعناوين HTTPS عامة.

## ربط ChatGPT وCodex

بعد إتاحة الخادم عبر HTTPS، نزّل الحزمة من صفحة الاتصالات أو أنشئها مع التحقق من الخادم عبر الإنترنت.

```sh
npm run package:chatgpt
```

يحتوي `dist/ideapress-chatgpt-codex-1.0.0.zip` على `plugin.json` و`mcp.json` ودليل مشترك. تستخدم الحزمة عنوان الخادم العام ولا تتضمّن بيانات اعتماد. ثبّتها في حساب العميل بعد نشر الخدمة. [إعداد OAuth والعميل وCLI (بالفارسية)](../CHATGPT-CODEX.fa.md)

## الإمكانات والموافقات

يتضمّن الفهرس 112 أداة للمواقع والمحتوى والوسائط والتعليقات والتصنيفات والوسوم والمراجعات والإعدادات والقوالب والملفات والمعاينة والنشر والتراجع. ويدعم عمليات Elementor والتحديثات المجمّعة المتاحة.

تبدأ الاتصالات بالوضع الصارم. ويتيح الوضع المتوازن للمالك السماح المسبق للعمليات منخفضة المخاطر لكل موقع واتصال. اعتمد التغييرات الحساسة من اللوحة أو بطاقة موافقة متوافقة. قد يشمل إذن العنصر نفسه 20 تعديلاً خلال 30 دقيقة. يتطلب تفعيل الشيفرة وتغيير حالة النشر موافقة مستقلة. تنتهي المقترحات بعد 30 دقيقة. تتطلب كتابة الملفات بصمة النسخة المقروءة. لا تُعاد العمليات الفاشلة تلقائياً.

يتطلّب نشر القالب معاينة مُراجَعة ونسخة احتياطية حديثة من الملفات وقاعدة البيانات. يُستخدم PHP CLI لفحص PHP في ملفات القالب، وتستخدم المقتطفات الأصلية محلل PHP. يعمل اتصال MCP دون `OPENAI_API_KEY`.

## الاختبارات والاستضافة

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

لاختبارات المتصفح، شغّل `npx playwright install chromium` ثم `npm run test:browser`. تحتاج المقارنات البصرية إلى موقع اختباري ومرجع مُراجَع. خصّص قرصاً دائماً لـ SQLite وانسخ `.env` احتياطياً مع البيانات. صُمّم Node لمثيل واحد. في Cloudflare، احفظ D1 ومفتاح التشفير الخاص في Worker Secrets. يخدم الخياران مالكاً واحداً.

[النشر](../DEPLOYMENT.md) · [الأدوات](../TOOLS.md) · [البنية والأمان](../ARCHITECTURE.md) · [التحقق](../VALIDATION.md) · [اللوحة (بالفارسية)](../WORKSPACE-0.10.fa.md) · [بيئة الاختبار (بالفارسية)](../STAGING.fa.md) · [سجل التغييرات](../../CHANGELOG.md)

IdeaPress مشروع مستقل بترخيص GPL-2.0-or-later. [مقارنة WPVibe (بالفارسية)](../WPVIBE-REVIEW.fa.md) · [ملاحظات 0.9.0 (بالفارسية)](../REVIEW-0.9.fa.md) · [إصلاح 0.9.1 (بالفارسية)](../HOTFIX-0.9.1.fa.md)

</div>
