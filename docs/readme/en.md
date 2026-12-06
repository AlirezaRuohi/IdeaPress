# IdeaPress

[فارسی](../../README.md) · **English** · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

[Installable WordPress Bridge 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [Source code 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [Release notes](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

Manage WordPress from **ChatGPT and Codex** using IdeaPress, a WordPress plugin and MCP server. Stay in the same conversation while IdeaPress runs your WordPress tools. The MCP connection works without a separate chat interface or a model API key.

## What you install

- **WordPress Bridge 1.0.0** provides theme file operations, previews, publishing, rollback and media import.
- **MCP server 1.0.0** uses Streamable HTTP and OAuth/PKCE and protects connection credentials.
- **ChatGPT/Codex plugin package** bundles the manifest, OAuth connection, icon and instructions for both clients. It is generated from your public server URL.
- **Connection dashboard** adds WordPress sites, authorizes clients and reviews changes. Its responsive interface offers keyboard-friendly menus and searchable Persian help at `/#help`, available from sign-in and the dashboard.

One owner can manage multiple sites and OAuth connections with a shared resource quota. Native media transfer works with Worker 1.0.0 and Bridge 0.8.0 or later. [Native file transfer and featured images (Persian)](../NATIVE-MEDIA.fa.md)

## Deploy on Cloudflare

Version 1.0.0 ships with a Worker, persistent D1 storage, OAuth, migrations and Wrangler configuration. [Free-plan setup, database creation and deployment (Persian)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

To upgrade, copy `cloudflare/wrangler.jsonc` and `cloudflare/.secrets.json` into the same paths in the new installation. Preserve the Worker name, D1 database ID and `ENCRYPTION_KEY`. If the older configuration lacks Browser or Queue bindings, run `npm run cf:upgrade` before deployment. Then run `npm ci`, `npm run cf:build` and `npm run cf:deploy`. Use `npm.cmd` in Windows CMD. Check `/health` for the deployed version.

## Run the Node server

Use Node.js 24.18+ and npm. Rebuilding the WordPress ZIP requires Python 3. You can install the published ZIP directly.

```sh
npm ci
npm run setup
npm start
```

Open `http://localhost:3100` and sign in with `ADMIN_PASSWORD` from `.env`. Keep that file private. For web clients, serve the public endpoint over HTTPS and set `PUBLIC_URL` to its origin. End users can connect from their clients without running Node locally.

Install `dist/ideapress-bridge-1.0.0.zip` from the WordPress dashboard. In **My Sites**, enter the public HTTPS URL and access level, then open the authorization link and approve the connection in WordPress. You can also start in WordPress under **Tools → IdeaPress**. A WordPress Application Password is an advanced alternative. Keep your main WordPress password private. This release supports single-site installations with public HTTPS URLs.

## Connect ChatGPT and Codex

Once the server is available over HTTPS, download the package from the connection page or build it with an online endpoint check.

```sh
npm run package:chatgpt
```

The command writes `dist/ideapress-chatgpt-codex-1.0.0.zip` with `plugin.json`, `mcp.json` and a shared guide. The package uses a public endpoint and contains no credentials. Save and install it in your client account after hosting the server. [OAuth, client setup and CLI configuration (Persian)](../CHATGPT-CODEX.fa.md)

## Capabilities and approvals

The catalog registers 112 tools covering site information, posts, pages, media, comments, categories, tags, revisions, settings, templates, files, previews, publishing and rollback. It also covers supported Elementor and bulk update operations.

Connections start in Strict mode. Owners can enable Balanced mode per site and connection to preauthorize low-risk actions. Approve sensitive changes in the dashboard or a compatible human approval card. A grant for editing the same item can cover up to 20 changes within 30 minutes. Code activation and publish-status changes require separate approval. Proposals expire after 30 minutes, file writes require the hash of the read version, and failed actions are not automatically retried.

Theme publishing requires a reviewed preview and a recent file/database backup. Checking PHP written into theme files requires PHP CLI. Native snippets use the PHP parser. The legacy experimental chat is retained for compatibility outside main navigation. `OPENAI_API_KEY` is optional for ChatGPT/Codex connections.

## Tests and hosting

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

For browser coverage, run `npx playwright install chromium` and `npm run test:browser`. It covers sign-in, menus, help, approvals, media transfer and dashboard navigation. For visual comparisons use a staging site and a reviewed baseline.

Use persistent disk storage for Node SQLite and back up `.env` and data together. On Cloudflare, preserve D1 data and the private encryption key stored through Worker Secrets. Node is intended for a single replica. Both deployment options serve one owner.

[Deployment](../DEPLOYMENT.md) · [Tool catalog](../TOOLS.md) · [Architecture and security](../ARCHITECTURE.md) · [Validation](../VALIDATION.md) · [Dashboard (Persian)](../WORKSPACE-0.10.fa.md) · [Staging (Persian)](../STAGING.fa.md) · [Changelog](../../CHANGELOG.md)

IdeaPress is independently developed under GPL-2.0-or-later. The [WPVibe comparison (Persian)](../WPVIBE-REVIEW.fa.md), [0.9.0 notes (Persian)](../REVIEW-0.9.fa.md) and [0.9.1 smoke-check fix (Persian)](../HOTFIX-0.9.1.fa.md) describe earlier compatibility, migration and publishing changes.
