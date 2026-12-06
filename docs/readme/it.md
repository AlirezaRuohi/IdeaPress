# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · **Italiano** · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

[Installa WordPress Bridge 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [Codice sorgente 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [Note di rilascio](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

Gestisci WordPress da **ChatGPT e Codex**. IdeaPress esegue gli strumenti WordPress via MCP e restituisce il risultato nella stessa conversazione. La connessione funziona senza una chat separata o una chiave API del modello.

## Componenti

- **WordPress Bridge 1.0.0** gestisce file dei temi, anteprime, pubblicazione, ripristino e importazione di media.
- **Server MCP 1.0.0** usa Streamable HTTP e OAuth/PKCE e protegge le credenziali.
- **Pacchetto ChatGPT/Codex** generato dall’URL pubblico del server, con manifesto, connessione OAuth, icona e istruzioni.
- **Pannello delle connessioni** per aggiungere siti, autorizzare i client e verificare le modifiche, con menu accessibili da tastiera e guida in persiano consultabile in `/#help` anche dalla schermata di accesso.

Un proprietario può collegare più siti e client OAuth condividendo la quota di risorse. Il trasferimento nativo funziona con Worker 1.0.0 e Bridge 0.8.0 o successivo. [Trasferimento file e immagini in evidenza (persiano)](../NATIVE-MEDIA.fa.md)

## Distribuzione su Cloudflare

La versione include Worker, archiviazione D1 persistente, OAuth, migrazioni e configurazione Wrangler. [Configurazione del piano gratuito (persiano)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

Per l’aggiornamento, copia `cloudflare/wrangler.jsonc` e `cloudflare/.secrets.json` negli stessi percorsi. Conserva il nome del Worker, l’ID di D1 e `ENCRYPTION_KEY`. Se mancano i binding Browser o Queue, esegui `npm run cf:upgrade`. Quindi esegui `npm ci`, `npm run cf:build` e `npm run cf:deploy`. Usa `npm.cmd` in Windows CMD. Controlla la versione attiva su `/health`.

## Server Node

Usa Node.js 24.18 o successivo e npm. Python 3 serve per ricreare lo ZIP di WordPress. Lo ZIP pubblicato è pronto per l’installazione.

```sh
npm ci
npm run setup
npm start
```

Apri `http://localhost:3100` e accedi con `ADMIN_PASSWORD` da `.env`. Mantieni privato il file. Per i client web, esponi il servizio via HTTPS e imposta `PUBLIC_URL` sull’origine pubblica. Gli utenti si collegano dal proprio client.

Installa `dist/ideapress-bridge-1.0.0.zip` in WordPress. In **I miei siti** inserisci l’URL HTTPS pubblico e il livello d’accesso. Apri il link e conferma in WordPress. Puoi iniziare anche da **Strumenti → IdeaPress**. La password dell’applicazione è un’alternativa avanzata. Tieni riservata la password principale di WordPress. Sono supportate installazioni a sito singolo con HTTPS pubblico.

## Collega ChatGPT e Codex

Rendi il server disponibile via HTTPS, quindi scarica il pacchetto dalla pagina delle connessioni o generalo con la verifica online.

```sh
npm run package:chatgpt
```

Il file `dist/ideapress-chatgpt-codex-1.0.0.zip` include `plugin.json`, `mcp.json` e una guida comune. Usa l’endpoint pubblico e non contiene credenziali. Dopo aver distribuito il servizio, installalo nell’account del client. [OAuth, client e CLI (persiano)](../CHATGPT-CODEX.fa.md)

## Funzionalità e approvazioni

Il catalogo registra 112 strumenti per siti, contenuti, media, commenti, categorie, tag, revisioni, impostazioni, temi, file, anteprime, pubblicazione e ripristino. Include le operazioni Elementor e gli aggiornamenti in blocco supportati.

Le connessioni partono in modalità rigorosa. La modalità bilanciata permette al proprietario di preautorizzare operazioni a basso rischio per sito e connessione. Approva le modifiche sensibili nel pannello o in una scheda compatibile. Un permesso può coprire fino a 20 modifiche dello stesso elemento in 30 minuti. Attivazione di codice e cambio di stato di pubblicazione richiedono approvazioni distinte. Le proposte scadono dopo 30 minuti. Le scritture richiedono l’hash della versione letta. Le operazioni fallite non vengono ritentate automaticamente.

Prima di pubblicare un tema controlla l’anteprima e procurati un backup recente di file e database. Il codice PHP nei temi viene verificato con PHP CLI. Gli snippet nativi usano il parser PHP. La connessione MCP funziona senza `OPENAI_API_KEY`.

## Test e hosting

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

Per i test del browser esegui `npx playwright install chromium` e `npm run test:browser`. Per confronti visivi usa un sito di staging e un riferimento verificato. Usa un disco persistente per SQLite ed esegui il backup di `.env` insieme ai dati. Node è previsto in una sola istanza. Su Cloudflare proteggi D1 e la chiave privata di cifratura in Worker Secrets. Entrambe le modalità sono destinate a un proprietario.

[Distribuzione](../DEPLOYMENT.md) · [Strumenti](../TOOLS.md) · [Architettura e sicurezza](../ARCHITECTURE.md) · [Validazione](../VALIDATION.md) · [Pannello (persiano)](../WORKSPACE-0.10.fa.md) · [Staging (persiano)](../STAGING.fa.md) · [Cronologia](../../CHANGELOG.md)

IdeaPress è sviluppato in modo indipendente sotto licenza GPL-2.0-or-later. [Confronto con WPVibe (persiano)](../WPVIBE-REVIEW.fa.md) · [Note 0.9.0 (persiano)](../REVIEW-0.9.fa.md) · [Correzione 0.9.1 (persiano)](../HOTFIX-0.9.1.fa.md)
