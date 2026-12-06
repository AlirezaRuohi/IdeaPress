# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · **Nederlands** · [Polski](pl.md)

[WordPress Bridge 1.0.0 installeren](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [Broncode 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [Versie-informatie](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

Beheer WordPress vanuit **ChatGPT en Codex**. IdeaPress voert WordPress-gereedschappen uit via MCP en geeft de uitkomst terug in hetzelfde gesprek. De verbinding werkt zonder aparte chatinterface of API-sleutel voor het model.

## Onderdelen

- **WordPress Bridge 1.0.0** beheert themabestanden, voorbeelden, publicatie, herstel en media-import.
- **MCP-server 1.0.0** gebruikt Streamable HTTP en OAuth/PKCE en beveiligt inloggegevens.
- **ChatGPT/Codex-pakket** wordt gemaakt op basis van de openbare server-URL, met manifest, OAuth-verbinding, pictogram en handleiding.
- **Dashboard** voor het toevoegen van websites, autoriseren van clients en beoordelen van wijzigingen. De menu's zijn met het toetsenbord te bedienen. De doorzoekbare Perzische hulp op `/#help` is ook vanaf de aanmeldpagina bereikbaar.

Eén eigenaar kan meerdere websites en OAuth-verbindingen met een gedeeld quotum beheren. Directe bestandsoverdracht werkt met Worker 1.0.0 en Bridge 0.8.0 of hoger. [Bestandsoverdracht en uitgelichte afbeeldingen (Perzisch)](../NATIVE-MEDIA.fa.md)

## Uitrollen op Cloudflare

Deze versie bevat een Worker, permanente D1-opslag, OAuth, migraties en Wrangler-configuratie. [Instellen met het gratis abonnement (Perzisch)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

Kopieer bij een upgrade `cloudflare/wrangler.jsonc` en `cloudflare/.secrets.json` naar dezelfde paden. Behoud de Worker-naam, het D1-ID en `ENCRYPTION_KEY`. Voer `npm run cf:upgrade` uit als Browser- of Queue-bindingen ontbreken. Voer daarna `npm ci`, `npm run cf:build` en `npm run cf:deploy` uit. Gebruik `npm.cmd` in Windows CMD. Controleer de actieve versie op `/health`.

## Node-server

Gebruik Node.js 24.18 of hoger en npm. Python 3 is nodig om de WordPress-ZIP opnieuw te bouwen. De gepubliceerde ZIP kan direct worden geïnstalleerd.

```sh
npm ci
npm run setup
npm start
```

Open `http://localhost:3100` en log in met `ADMIN_PASSWORD` uit `.env`. Houd dit bestand privé. Maak voor webclients de server bereikbaar via HTTPS en stel `PUBLIC_URL` in op de openbare origin.

Installeer `dist/ideapress-bridge-1.0.0.zip` via WordPress. Vul onder **Mijn sites** de openbare HTTPS-URL en het toegangsniveau in. Open de link en autoriseer de verbinding in WordPress. Start desgewenst via **Gereedschap → IdeaPress**. Een toepassingswachtwoord is een geavanceerd alternatief. Houd je gewone WordPress-wachtwoord privé. Het project ondersteunt installaties met één site en openbare HTTPS.

## ChatGPT en Codex verbinden

Zodra HTTPS beschikbaar is, download je het pakket van de verbindingspagina of maak je het met een online controle.

```sh
npm run package:chatgpt
```

Het bestand `dist/ideapress-chatgpt-codex-1.0.0.zip` bevat `plugin.json`, `mcp.json` en een gedeelde handleiding. Het gebruikt het openbare endpoint en bevat geen inloggegevens. Installeer het in het clientaccount nadat de dienst online staat. [OAuth, client en CLI (Perzisch)](../CHATGPT-CODEX.fa.md)

## Functies en goedkeuring

De catalogus bevat 112 gereedschappen voor sites, inhoud, media, reacties, categorieën, tags, revisies, instellingen, thema's, bestanden, voorbeelden, publicatie en herstel. Ook ondersteunde Elementor-handelingen en bulkupdates zijn inbegrepen.

Verbindingen starten in de strikte modus. In de gebalanceerde modus kan de eigenaar acties met weinig risico per site en verbinding vooraf toestaan. Gevoelige wijzigingen worden in het dashboard of via een compatibele kaart goedgekeurd. Een toestemming kan maximaal 20 bewerkingen van hetzelfde onderdeel in 30 minuten omvatten. Code activeren of de publicatiestatus wijzigen vereist aparte goedkeuring. Voorstellen verlopen na 30 minuten. Schrijven vereist de hash van de gelezen bestandsversie. Mislukte acties worden niet automatisch herhaald.

Publicatie van een thema vereist een beoordeeld voorbeeld en een recente back-up van bestanden en database. PHP in themabestanden wordt met PHP CLI gecontroleerd. Ingebouwde snippets gebruiken de PHP-parser. De MCP-verbinding werkt zonder `OPENAI_API_KEY`.

## Testen en hosting

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

Gebruik `npx playwright install chromium` en `npm run test:browser` voor browsertests. Visuele vergelijkingen vereisen een testsite en een gecontroleerde referentie. Gebruik permanente opslag voor SQLite en maak samen een back-up van `.env` en gegevens. Gebruik één Node-instantie. Bescherm op Cloudflare D1 en de privésleutel in Worker Secrets. Beide opties zijn bedoeld voor één eigenaar.

[Uitrol](../DEPLOYMENT.md) · [Gereedschappen](../TOOLS.md) · [Architectuur en beveiliging](../ARCHITECTURE.md) · [Validatie](../VALIDATION.md) · [Dashboard (Perzisch)](../WORKSPACE-0.10.fa.md) · [Testomgeving (Perzisch)](../STAGING.fa.md) · [Wijzigingen](../../CHANGELOG.md)

IdeaPress is onafhankelijk ontwikkeld onder GPL-2.0-or-later. [Vergelijking met WPVibe (Perzisch)](../WPVIBE-REVIEW.fa.md) · [Opmerkingen 0.9.0 (Perzisch)](../REVIEW-0.9.fa.md) · [Correctie 0.9.1 (Perzisch)](../HOTFIX-0.9.1.fa.md)
