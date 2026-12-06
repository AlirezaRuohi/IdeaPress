# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · **اردو** · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

<div dir="rtl" lang="ur">

[WordPress Bridge 1.0.0 ڈاؤن لوڈ کریں](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [سورس کوڈ 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [ریلیز نوٹس](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

**ChatGPT اور Codex** سے WordPress کا انتظام کریں۔ IdeaPress، MCP کے ذریعے WordPress کے ٹول چلاتا اور نتائج اسی گفتگو میں واپس دیتا ہے۔ کنکشن کے لیے الگ چیٹ انٹرفیس یا ماڈل کی API کلید درکار نہیں۔

## اجزا

- **WordPress Bridge 1.0.0** تھیم فائلوں، پیش نظارے، اشاعت، تبدیلی واپس لینے اور میڈیا درآمد کرنے کی سہولت دیتا ہے۔
- **MCP سرور 1.0.0**، Streamable HTTP اور OAuth/PKCE استعمال کرتا اور کنکشن کی حساس معلومات محفوظ رکھتا ہے۔
- **ChatGPT/Codex پیکج** سرور کے عوامی URL سے تیار ہوتا ہے۔ اس میں مینی فیسٹ، OAuth کنکشن، آئیکن اور ہدایات شامل ہیں۔
- **کنکشن ڈیش بورڈ** سے سائٹیں شامل کریں، کلائنٹس کو اجازت دیں اور تبدیلیوں کا جائزہ لیں۔ مینو کی بورڈ سے استعمال ہو سکتے ہیں۔ تلاش کی سہولت والی فارسی مدد لاگ اِن صفحے اور `/#help` پر دستیاب ہے۔

ایک مالک مشترک وسائل کی حد کے ساتھ کئی سائٹوں اور OAuth کنکشنز کا انتظام کر سکتا ہے۔ براہِ راست فائل منتقلی کے لیے Worker 1.0.0 اور Bridge 0.8.0 یا اس سے نیا ورژن استعمال کریں۔ [فائل منتقلی اور نمایاں تصاویر (فارسی)](../NATIVE-MEDIA.fa.md)

## Cloudflare پر تعیناتی

اس ریلیز میں Worker، مستقل D1 اسٹوریج، OAuth، ڈیٹابیس کی منتقلیاں اور Wrangler کی ترتیبات شامل ہیں۔ [مفت پلان کی ترتیب (فارسی)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

اپ گریڈ کے دوران `cloudflare/wrangler.jsonc` اور `cloudflare/.secrets.json` انہی راستوں پر نقل کریں۔ Worker کا نام، D1 کی شناخت اور `ENCRYPTION_KEY` برقرار رکھیں۔ Browser یا Queue بائنڈنگ موجود نہ ہو تو `npm run cf:upgrade` چلائیں۔ پھر `npm ci`، `npm run cf:build` اور `npm run cf:deploy` چلائیں۔ Windows CMD میں `npm.cmd` استعمال کریں۔ فعال ورژن `/health` پر دیکھیں۔

## Node سرور چلائیں

Node.js 24.18 یا بعد کا ورژن اور npm استعمال کریں۔ WordPress کا ZIP دوبارہ بنانے کے لیے Python 3 درکار ہے۔ جاری شدہ ZIP براہِ راست نصب ہو سکتا ہے۔

```sh
npm ci
npm run setup
npm start
```

`http://localhost:3100` کھولیں اور `.env` میں موجود `ADMIN_PASSWORD` سے لاگ اِن کریں۔ یہ فائل نجی رکھیں۔ ویب کلائنٹس کے لیے سرور کو HTTPS پر دستیاب کریں اور `PUBLIC_URL` میں اس کا عوامی اوریجن درج کریں۔

WordPress میں `dist/ideapress-bridge-1.0.0.zip` نصب کریں۔ **میری سائٹیں** میں عوامی HTTPS URL اور رسائی کی سطح درج کریں، لنک کھولیں اور WordPress میں کنکشن کی اجازت دیں۔ **Tools → IdeaPress** سے بھی آغاز کر سکتے ہیں۔ ایپلیکیشن پاس ورڈ ایک اضافی اختیار ہے۔ اپنا اصل WordPress پاس ورڈ نجی رکھیں۔ عوامی HTTPS سے قابل رسائی ایک سائٹ والی تنصیبات کی سہولت دستیاب ہے۔

## ChatGPT اور Codex سے کنکشن

سرور HTTPS پر دستیاب ہونے کے بعد کنکشن صفحے سے پیکج ڈاؤن لوڈ کریں یا آن لائن جانچ کے ساتھ تیار کریں۔

```sh
npm run package:chatgpt
```

`dist/ideapress-chatgpt-codex-1.0.0.zip` میں `plugin.json`، `mcp.json` اور مشترکہ رہنما شامل ہیں۔ پیکج عوامی اینڈ پوائنٹ استعمال کرتا ہے اور اس میں خفیہ اسناد نہیں ہوتیں۔ سروس کی تعیناتی کے بعد اسے کلائنٹ اکاؤنٹ میں نصب کریں۔ [OAuth، کلائنٹ اور CLI کی ترتیب (فارسی)](../CHATGPT-CODEX.fa.md)

## سہولیات اور منظوری

کیٹلاگ میں سائٹ، مواد، میڈیا، تبصرے، زمرے، ٹیگ، سابقہ ورژن، ترتیبات، تھیمز، فائلیں، پیش نظارہ، اشاعت اور تبدیلی واپس لینے کے 112 ٹول ہیں۔ Elementor کی دستیاب کارروائیاں اور اجتماعی اپ ڈیٹ بھی شامل ہیں۔

کنکشن سخت موڈ سے شروع ہوتے ہیں۔ متوازن موڈ میں مالک ہر سائٹ اور کنکشن کے لیے کم خطرے والی کارروائیوں کی پیشگی اجازت دے سکتا ہے۔ حساس تبدیلیوں کو ڈیش بورڈ یا ہم آہنگ منظوری کارڈ سے منظور کریں۔ ایک اجازت اسی آئٹم میں 30 منٹ کے دوران زیادہ سے زیادہ 20 تبدیلیوں کا احاطہ کر سکتی ہے۔ کوڈ فعال کرنے اور اشاعت کی حالت بدلنے کے لیے الگ منظوری درکار ہے۔ تجاویز 30 منٹ میں ختم ہو جاتی ہیں۔ فائل میں لکھنے کے لیے پڑھے گئے ورژن کا ہیش درکار ہے۔ ناکام کارروائیاں خودکار طور پر دوبارہ نہیں چلائی جاتیں۔

تھیم شائع کرنے سے پہلے پیش نظارے کا جائزہ اور فائلوں و ڈیٹابیس کا تازہ بیک اپ ضروری ہے۔ تھیم فائلوں کے PHP کی جانچ PHP CLI سے ہوتی ہے۔ اندرونی اسنیپٹس PHP پارسر استعمال کرتے ہیں۔ MCP کنکشن کے لیے `OPENAI_API_KEY` درکار نہیں۔

## ٹیسٹ اور ہوسٹنگ

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

براؤزر ٹیسٹ کے لیے `npx playwright install chromium` اور `npm run test:browser` چلائیں۔ بصری موازنے کے لیے آزمائشی سائٹ اور جائزہ شدہ حوالہ درکار ہیں۔ SQLite کو مستقل ڈسک دیں اور `.env` اور ڈیٹا کا ایک ساتھ بیک اپ لیں۔ Node ایک ہی انسٹینس کے لیے ہے۔ Cloudflare پر D1 اور Worker Secrets میں موجود نجی انکرپشن کلید محفوظ رکھیں۔ دونوں طریقے ایک مالک کے لیے ہیں۔

[تعیناتی](../DEPLOYMENT.md) · [ٹولز](../TOOLS.md) · [ساخت اور تحفظ](../ARCHITECTURE.md) · [توثیق](../VALIDATION.md) · [ڈیش بورڈ (فارسی)](../WORKSPACE-0.10.fa.md) · [آزمائشی ماحول (فارسی)](../STAGING.fa.md) · [تبدیلیوں کی تاریخ](../../CHANGELOG.md)

IdeaPress آزادانہ طور پر تیار کیا جاتا ہے اور GPL-2.0-or-later کے تحت دستیاب ہے۔ [WPVibe سے موازنہ (فارسی)](../WPVIBE-REVIEW.fa.md) · [0.9.0 کے نوٹس (فارسی)](../REVIEW-0.9.fa.md) · [0.9.1 کی اصلاح (فارسی)](../HOTFIX-0.9.1.fa.md)

</div>
