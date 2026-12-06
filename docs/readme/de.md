# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · **Deutsch** · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

[WordPress Bridge 1.0.0 installieren](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [Quellcode 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [Versionshinweise](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

Verwalte WordPress direkt in **ChatGPT und Codex**. IdeaPress führt die WordPress-Werkzeuge über MCP aus und liefert die Ergebnisse im selben Gespräch zurück. Die Verbindung benötigt keine eigene Chatoberfläche und keinen Modell-API-Schlüssel.

## Komponenten

- **WordPress Bridge 1.0.0** verwaltet Theme-Dateien, Vorschauen, Veröffentlichungen, Wiederherstellungen und Medienimporte.
- **MCP-Server 1.0.0** nutzt Streamable HTTP und OAuth/PKCE und schützt die Zugangsdaten.
- **ChatGPT/Codex-Paket** enthält Manifest, OAuth-Verbindung, Symbol und Anleitung. Es wird aus der öffentlichen Server-URL erzeugt.
- **Verbindungsverwaltung** dient zum Hinzufügen von Websites, Autorisieren von Clients und Prüfen von Änderungen. Menüs sind per Tastatur bedienbar. Die durchsuchbare persische Hilfe unter `/#help` ist auch über die Anmeldung erreichbar.

Ein Inhaber kann mehrere Websites und OAuth-Verbindungen mit einem gemeinsamen Ressourcenlimit verwalten. Die native Dateiübertragung funktioniert mit Worker 1.0.0 und Bridge ab 0.8.0. [Dateiübertragung und Beitragsbilder (Persisch)](../NATIVE-MEDIA.fa.md)

## Bereitstellung auf Cloudflare

Die Version enthält den Worker, persistenten D1-Speicher, OAuth, Migrationen und die Wrangler-Konfiguration. [Einrichtung im kostenlosen Tarif (Persisch)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

Bei einer Aktualisierung kopiere `cloudflare/wrangler.jsonc` und `cloudflare/.secrets.json` an dieselben Pfade. Behalte Worker-Name, D1-ID und `ENCRYPTION_KEY` bei. Fehlen Browser- oder Queue-Bindings, führe `npm run cf:upgrade` aus. Führe dann `npm ci`, `npm run cf:build` und `npm run cf:deploy` aus. Verwende unter Windows CMD `npm.cmd`. `/health` zeigt die bereitgestellte Version.

## Node-Server

Verwende Node.js ab 24.18 und npm. Python 3 ist zum erneuten Erstellen des WordPress-ZIP erforderlich. Das veröffentlichte ZIP lässt sich direkt installieren.

```sh
npm ci
npm run setup
npm start
```

Öffne `http://localhost:3100` und melde dich mit `ADMIN_PASSWORD` aus `.env` an. Halte diese Datei privat. Für Webclients stelle den Dienst über HTTPS bereit und setze `PUBLIC_URL` auf die öffentliche Origin. Die Nutzer verbinden sich über ihren Client.

Installiere `dist/ideapress-bridge-1.0.0.zip` in WordPress. Gib unter **Meine Websites** die öffentliche HTTPS-URL und die Zugriffsstufe an. Öffne den Link und bestätige den Zugriff in WordPress. Alternativ beginne unter **Werkzeuge → IdeaPress**. Ein Anwendungspasswort ist eine erweiterte Alternative. Halte dein WordPress-Hauptpasswort privat. Unterstützt werden Einzelinstallationen mit öffentlicher HTTPS-URL.

## ChatGPT und Codex verbinden

Sobald der Server per HTTPS erreichbar ist, lade das Paket über die Verbindungsseite herunter oder erstelle es mit einer Online-Prüfung.

```sh
npm run package:chatgpt
```

Das ZIP `dist/ideapress-chatgpt-codex-1.0.0.zip` enthält `plugin.json`, `mcp.json` und eine gemeinsame Anleitung. Es verwendet den öffentlichen Endpunkt und enthält keine Zugangsdaten. Installiere es nach der Bereitstellung im Client-Konto. [OAuth, Client und CLI einrichten (Persisch)](../CHATGPT-CODEX.fa.md)

## Funktionen und Freigaben

Der Katalog enthält 112 Werkzeuge für Website-Daten, Beiträge, Seiten, Medien, Kommentare, Kategorien, Schlagwörter, Revisionen, Einstellungen, Themes, Dateien, Vorschauen, Veröffentlichung und Wiederherstellung. Dazu gehören die unterstützten Elementor-Funktionen und Sammelaktualisierungen.

Verbindungen beginnen im strengen Modus. Im ausgewogenen Modus kann der Inhaber risikoarme Aktionen pro Website und Verbindung vorab erlauben. Sensible Änderungen werden im Dashboard oder über eine kompatible Karte freigegeben. Eine Freigabe kann bis zu 20 Änderungen desselben Elements innerhalb von 30 Minuten abdecken. Code-Aktivierung und Veröffentlichungsstatus erfordern eine separate Freigabe. Vorschläge verfallen nach 30 Minuten. Schreibzugriffe erfordern den Hash der gelesenen Version. Fehlgeschlagene Aktionen werden nicht automatisch wiederholt.

Vor der Theme-Veröffentlichung sind Vorschau und ein aktuelles Backup der Dateien und Datenbank erforderlich. PHP in Theme-Dateien wird mit PHP CLI geprüft. Native Snippets nutzen den PHP-Parser. MCP funktioniert ohne `OPENAI_API_KEY`.

## Tests und Hosting

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

Für Browsertests führe `npx playwright install chromium` und `npm run test:browser` aus. Visuelle Vergleiche benötigen eine Staging-Website und eine geprüfte Referenz. Nutze persistenten Speicher für SQLite und sichere `.env` zusammen mit den Daten. Node ist für eine Instanz vorgesehen. Sichere auf Cloudflare D1 und den privaten Schlüssel in Worker Secrets. Beide Varianten dienen einem Inhaber.

[Bereitstellung](../DEPLOYMENT.md) · [Werkzeuge](../TOOLS.md) · [Architektur und Sicherheit](../ARCHITECTURE.md) · [Validierung](../VALIDATION.md) · [Dashboard (Persisch)](../WORKSPACE-0.10.fa.md) · [Staging (Persisch)](../STAGING.fa.md) · [Änderungen](../../CHANGELOG.md)

IdeaPress wird unabhängig unter GPL-2.0-or-later entwickelt. [WPVibe-Vergleich (Persisch)](../WPVIBE-REVIEW.fa.md) · [Hinweise zu 0.9.0 (Persisch)](../REVIEW-0.9.fa.md) · [Korrektur in 0.9.1 (Persisch)](../HOTFIX-0.9.1.fa.md)
