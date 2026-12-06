# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · **Polski**

[Zainstaluj WordPress Bridge 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [Kod źródłowy 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [Informacje o wydaniu](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

Zarządzaj WordPressem z poziomu **ChatGPT i Codexa**. IdeaPress uruchamia narzędzia przez MCP i zwraca wyniki w tej samej rozmowie. Połączenie działa bez odrębnego czatu i klucza API modelu.

## Elementy

- **WordPress Bridge 1.0.0** obsługuje pliki motywów, podgląd, publikowanie, wycofywanie zmian i import multimediów.
- **Serwer MCP 1.0.0** korzysta ze Streamable HTTP i OAuth/PKCE oraz chroni dane połączenia.
- **Pakiet ChatGPT/Codex** powstaje na podstawie publicznego adresu serwera. Zawiera manifest, połączenie OAuth, ikonę i instrukcje.
- **Panel połączeń** służy do dodawania witryn, autoryzowania klientów i przeglądania zmian. Menu obsługuje klawiaturę. Pomoc po persku z wyszukiwarką jest dostępna pod `/#help` także ze strony logowania.

Jeden właściciel może zarządzać wieloma witrynami i połączeniami OAuth ze wspólnym limitem zasobów. Bezpośrednie przesyłanie działa z Workerem 1.0.0 i Bridge 0.8.0 lub nowszym. [Przesyłanie plików i obrazki wyróżniające (perski)](../NATIVE-MEDIA.fa.md)

## Wdrożenie na Cloudflare

Wydanie obejmuje Worker, trwały magazyn D1, OAuth, migracje i konfigurację Wrangler. [Konfiguracja bezpłatnego planu (perski)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

Przy aktualizacji skopiuj `cloudflare/wrangler.jsonc` i `cloudflare/.secrets.json` w te same miejsca. Zachowaj nazwę Workera, ID D1 i `ENCRYPTION_KEY`. Jeśli nie skonfigurowano powiązań Browser lub Queue, uruchom `npm run cf:upgrade`. Następnie wykonaj `npm ci`, `npm run cf:build` i `npm run cf:deploy`. W Windows CMD używaj `npm.cmd`. Bieżącą wersję sprawdzisz przez `/health`.

## Serwer Node

Użyj Node.js 24.18+ i npm. Ponowne utworzenie ZIP dla WordPressa wymaga Pythona 3. Opublikowane archiwum można zainstalować bezpośrednio.

```sh
npm ci
npm run setup
npm start
```

Otwórz `http://localhost:3100` i zaloguj się, używając `ADMIN_PASSWORD` z `.env`. Zachowaj ten plik prywatny. Dla klientów internetowych udostępnij usługę przez HTTPS i ustaw jej publiczne źródło w `PUBLIC_URL`.

Zainstaluj `dist/ideapress-bridge-1.0.0.zip` w WordPressie. W sekcji **Moje witryny** podaj publiczny adres HTTPS i poziom dostępu. Otwórz link i zatwierdź dostęp w WordPressie. Możesz też zacząć od **Narzędzia → IdeaPress**. Hasło aplikacji to opcja zaawansowana. Chroń główne hasło WordPressa. Obsługiwane są pojedyncze witryny z publicznym HTTPS.

## Połączenie z ChatGPT i Codexem

Po udostępnieniu serwera przez HTTPS pobierz pakiet ze strony połączeń lub utwórz go z weryfikacją online.

```sh
npm run package:chatgpt
```

`dist/ideapress-chatgpt-codex-1.0.0.zip` zawiera `plugin.json`, `mcp.json` i wspólną instrukcję. Używa publicznego adresu i nie zawiera danych logowania. Po wdrożeniu usługi zainstaluj go na koncie klienta. [OAuth, konfiguracja klienta i CLI (perski)](../CHATGPT-CODEX.fa.md)

## Funkcje i zatwierdzanie

Katalog ma 112 narzędzi do witryn, treści, multimediów, komentarzy, kategorii, tagów, wersji, ustawień, motywów, plików, podglądu, publikacji i wycofywania zmian. Obejmuje obsługiwane działania Elementor i aktualizacje zbiorcze.

Połączenia zaczynają w trybie rygorystycznym. Tryb zrównoważony pozwala z góry zezwalać na działania o niskim ryzyku dla danej witryny i połączenia. Wrażliwe zmiany zatwierdza się w panelu lub w zgodnej karcie. Zgoda może objąć do 20 edycji tego samego elementu w ciągu 30 minut. Aktywacja kodu i zmiana statusu publikacji wymagają osobnej zgody. Propozycje wygasają po 30 minutach. Zapis pliku wymaga skrótu odczytanej wersji. Niepowodzenia nie są automatycznie ponawiane.

Publikacja motywu wymaga sprawdzenia podglądu oraz świeżej kopii plików i bazy. Kod PHP w motywach sprawdza PHP CLI. Wbudowane fragmenty korzystają z parsera PHP. Połączenie MCP działa bez `OPENAI_API_KEY`.

## Testy i hosting

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

Do testów przeglądarki użyj `npx playwright install chromium` i `npm run test:browser`. Porównania wizualne wymagają witryny testowej i sprawdzonej wersji odniesienia. Używaj trwałego dysku dla SQLite, twórz kopię `.env` wraz z danymi i uruchamiaj jedną instancję Node. W Cloudflare zachowaj dane D1 i prywatny klucz w Worker Secrets. Obie opcje obsługują jednego właściciela.

[Wdrożenie](../DEPLOYMENT.md) · [Narzędzia](../TOOLS.md) · [Architektura i bezpieczeństwo](../ARCHITECTURE.md) · [Weryfikacja](../VALIDATION.md) · [Panel (perski)](../WORKSPACE-0.10.fa.md) · [Środowisko testowe (perski)](../STAGING.fa.md) · [Historia zmian](../../CHANGELOG.md)

IdeaPress jest rozwijany niezależnie na licencji GPL-2.0-or-later. [Porównanie z WPVibe (perski)](../WPVIBE-REVIEW.fa.md) · [Wydanie 0.9.0 (perski)](../REVIEW-0.9.fa.md) · [Poprawka 0.9.1 (perski)](../HOTFIX-0.9.1.fa.md)
