# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · **Türkçe** · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

[WordPress Bridge 1.0.0'ı indir](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [Kaynak kodu 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [Sürüm notları](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

WordPress'i **ChatGPT ve Codex** üzerinden yönetin. IdeaPress, WordPress araçlarını MCP aracılığıyla çalıştırır ve sonuçları aynı konuşmada gösterir. Bağlantı için ayrı bir sohbet arayüzü veya model API anahtarı gerekmez.

## Bileşenler

- **WordPress Bridge 1.0.0** tema dosyalarını, önizlemeyi, yayımlamayı, geri almayı ve medya aktarmayı destekler.
- **MCP sunucusu 1.0.0** Streamable HTTP ve OAuth/PKCE kullanır, bağlantı bilgilerini korur.
- **ChatGPT/Codex paketi** genel sunucu adresinden üretilir. Manifest, OAuth bağlantısı, simge ve kullanım kılavuzu içerir.
- **Bağlantı paneli** site eklemek, istemcilere izin vermek ve değişiklikleri incelemek içindir. Klavyeyle kullanılabilen menüler ve `/#help` adresinde aranabilir Farsça yardım sunar.

Bir site sahibi birden çok site ve OAuth bağlantısını ortak kaynak kotasıyla yönetebilir. Doğrudan dosya aktarımı Worker 1.0.0 ile Bridge 0.8.0 ve sonrasında çalışır. [Dosya aktarımı ve öne çıkan görsel (Farsça)](../NATIVE-MEDIA.fa.md)

## Cloudflare'a dağıtım

Bu sürüm Worker, kalıcı D1 depolaması, OAuth, geçişler ve Wrangler yapılandırmasını içerir. [Ücretsiz plan kurulumu (Farsça)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

Güncellemede `cloudflare/wrangler.jsonc` ile `cloudflare/.secrets.json` dosyalarını aynı yollara kopyalayın. Worker adını, D1 kimliğini ve `ENCRYPTION_KEY` değerini koruyun. Browser veya Queue bağları yoksa `npm run cf:upgrade` komutunu çalıştırın. Ardından `npm ci`, `npm run cf:build` ve `npm run cf:deploy` komutlarını çalıştırın. Windows CMD'de `npm.cmd` kullanın. Etkin sürümü `/health` üzerinden kontrol edin.

## Node sunucusu

Node.js 24.18+ ve npm kullanın. WordPress ZIP dosyasını yeniden oluşturmak Python 3 gerektirir. Yayımlanan ZIP doğrudan kurulabilir.

```sh
npm ci
npm run setup
npm start
```

`http://localhost:3100` adresinde `.env` içindeki `ADMIN_PASSWORD` ile oturum açın. Bu dosyayı gizli tutun. Web istemcileri için sunucuyu HTTPS ile erişime açın ve `PUBLIC_URL` değerini genel kök adrese ayarlayın.

WordPress'e `dist/ideapress-bridge-1.0.0.zip` dosyasını kurun. **Sitelerim** bölümünde genel HTTPS adresini ve erişim düzeyini seçin. Bağlantıyı açıp WordPress'te yetkilendirin. **Araçlar → IdeaPress** bölümünden de başlayabilirsiniz. Uygulama parolası gelişmiş bir seçenektir. Ana WordPress parolanızı gizli tutun. Genel HTTPS adresli tek site kurulumları desteklenir.

## ChatGPT ve Codex bağlantısı

Sunucu HTTPS üzerinden erişilebilir olduğunda paketi bağlantı sayfasından indirin veya çevrimiçi kontrolle oluşturun.

```sh
npm run package:chatgpt
```

`dist/ideapress-chatgpt-codex-1.0.0.zip` içinde `plugin.json`, `mcp.json` ve ortak kılavuz vardır. Paket genel uç noktayı kullanır ve gizli bilgi içermez. Sunucuyu dağıttıktan sonra paketi istemci hesabında kurun. [OAuth ve CLI kurulumu (Farsça)](../CHATGPT-CODEX.fa.md)

## Araçlar ve onaylar

Katalogda içerik, medya, yorumlar, kategoriler, etiketler, revizyonlar, ayarlar, temalar, dosyalar, önizleme, yayımlama ve geri alma için 112 araç bulunur. Desteklenen Elementor ve toplu güncelleme işlemleri de yer alır.

Bağlantılar Katı modda başlar. Dengeli mod, düşük riskli işlemlere site ve bağlantı bazında önceden izin verir. Hassas işlemler panelden veya uyumlu bir onay kartından onaylanır. Aynı öğe için 30 dakikada en fazla 20 düzenleme yetkilendirilebilir. Kod etkinleştirme ve yayın durumu değişiklikleri ayrı onay gerektirir. Teklifler 30 dakika sonra sona erer. Dosya yazımı okunan sürümün hash değerini gerektirir. Hatalı işlemler otomatik tekrarlanmaz.

Tema yayımlamadan önce önizlemeyi inceleyin ve dosyaların ve veritabanının güncel yedeğini alın. Tema PHP dosyalarını doğrulamak için PHP CLI kullanılır. Yerel kod parçaları PHP ayrıştırıcısını kullanır. MCP bağlantısı için `OPENAI_API_KEY` gerekmez.

## Testler ve barındırma

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

Tarayıcı testleri için `npx playwright install chromium` ve `npm run test:browser` çalıştırın. Görsel karşılaştırmalar için hazırlık ortamı ve incelenmiş referans gerekir. SQLite kalıcı disk gerektirir. `.env` dosyasını verilerle birlikte yedekleyin. Node tek örnek için tasarlanmıştır. Cloudflare'da D1'i ve Worker Secrets içindeki şifreleme anahtarını koruyun. Her iki kurulum tek sahip içindir.

[Dağıtım](../DEPLOYMENT.md) · [Araçlar](../TOOLS.md) · [Mimari ve güvenlik](../ARCHITECTURE.md) · [Doğrulama](../VALIDATION.md) · [Panel (Farsça)](../WORKSPACE-0.10.fa.md) · [Hazırlık ortamı (Farsça)](../STAGING.fa.md) · [Sürüm geçmişi](../../CHANGELOG.md)

IdeaPress bağımsız geliştirilir ve GPL-2.0-or-later lisansına sahiptir. [WPVibe karşılaştırması (Farsça)](../WPVIBE-REVIEW.fa.md) · [0.9.0 notları (Farsça)](../REVIEW-0.9.fa.md) · [0.9.1 düzeltmesi (Farsça)](../HOTFIX-0.9.1.fa.md)
