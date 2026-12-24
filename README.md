# IdeaPress
### A WordPress MCP bridge for ChatGPT and Codex

IdeaPress connects WordPress sites to AI-assisted development environments through the **Model Context Protocol (MCP)**. It combines a WordPress Bridge plugin with a Node.js MCP service and Cloudflare Worker deployments, so supported clients can inspect and manage WordPress content through controlled tools.

**Latest release:** [v1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)  
**Installable WordPress Bridge:** [Download ZIP](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip)  
**Source package:** [Download ZIP](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip)  
**Languages:** [فارسی](#معرفی-فارسی) · [English](docs/readme/en.md) · [Other translations](docs/readme/)

<p align="center">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs">
  <img alt="WordPress" src="https://img.shields.io/badge/WordPress-Bridge-21759B?logo=wordpress">
  <img alt="MCP" src="https://img.shields.io/badge/Protocol-MCP-6A5ACD">
  <img alt="Cloudflare" src="https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare">
  <img alt="License" src="https://img.shields.io/badge/License-GPL--2.0--or--later-blue">
</p>

## Why it exists

Managing a WordPress site often requires switching between the CMS, hosting tools, and development utilities. IdeaPress exposes a structured set of WordPress operations to MCP-compatible clients while keeping connection credentials and consequential writes under explicit control.

## Product components

| Component | Responsibility |
|---|---|
| **WordPress Bridge plugin** | Provides the WordPress-side integration and executes authorized site operations. |
| **Node.js MCP service** | Self-hosted service for managing connections and exposing MCP tools over supported transports. |
| **Personal Cloudflare Worker** | Remote MCP deployment for one owner managing multiple WordPress sites. |
| **SaaS Cloudflare Worker** | Separate multi-user service with account and workspace isolation. |
| **ChatGPT / Codex package** | Client configuration and manifest generated for a hosted MCP endpoint. |

## Selected capabilities

- Read and manage supported WordPress posts, pages, taxonomies, settings, comments, and media.
- Connect through MCP-compatible ChatGPT and Codex workflows.
- OAuth/PKCE-based connection flows and protected handling of site credentials.
- Approval controls for consequential writes, with previews and scoped permissions.
- WordPress-native media transfer, validation, Media Library receipts, and optional featured-image assignment.
- Content and theme-file workflows with version checks and guarded rollback paths.
- Node.js and Cloudflare deployment paths, with D1-backed persistence for the Worker deployment.
- Persian right-to-left workspace UI and a multilingual documentation set.

The available tools and permissions are defined by the current release and the connected WordPress site's capabilities. The project does not require an OpenAI API key merely to use ChatGPT or Codex as the MCP client.

## Architecture

~~~mermaid
flowchart LR
    Client[ChatGPT or Codex] <-->|MCP| Service[IdeaPress MCP service]
    Service --> Node[Node.js self-hosted runtime]
    Service --> Worker[Cloudflare Worker]
    Node --> Bridge[WordPress Bridge plugin]
    Worker --> Bridge
    Bridge --> WP[WordPress site]
    Node --> SQLite[(SQLite)]
    Worker --> D1[(Cloudflare D1)]
    Admin[Owner or workspace admin] --> Approval[Approval and connection controls]
    Approval --> Service
~~~

## Getting started

### Requirements

- Node.js 24.18 or later
- npm
- Python 3 only when rebuilding the distributable plugin package

### Run the Node.js service

~~~bash
npm ci
npm run setup
npm start
~~~

The local connection workspace is available at http://localhost:3100. Configure the service using **.env.example** and the setup flow. Set a strong **ADMIN_PASSWORD**, a private **ENCRYPTION_KEY**, and the correct **PUBLIC_URL** before exposing the service.

Do not commit **.env**, Cloudflare secrets, WordPress application passwords, OAuth tokens, or generated local database files. Do not expose the management service over plain public HTTP.

### Deploy to Cloudflare

The repository includes separate configurations and deployment workflows for the personal Worker and the SaaS Worker.

~~~bash
npm ci
npm run cf:init
npm run cf:build
~~~

Follow the deployment guides before publishing or upgrading an existing Worker:

- [Cloudflare deployment](docs/CLOUDFLARE.fa.md)
- [SaaS setup and administration](docs/SAAS.fa.md)
- [Node.js deployment](docs/DEPLOYMENT.md)
- [ChatGPT and Codex connection](docs/CHATGPT-CODEX.fa.md)

For an existing installation, preserve its Worker name, D1 database ID, and encryption key. Do not replace production secrets with example values during an upgrade.

## Development and verification

~~~bash
npm ci
npm run check
npm test
npm run cf:build
npm run cf:test
npm run test:wordpress
~~~

Browser verification requires Chromium:

~~~bash
npx playwright install chromium
npm run test:browser
~~~

GitHub Actions runs checks, tests, Cloudflare build/runtime verification, WordPress tests, browser tests, and plugin packaging. A staging WordPress site is required for tests that exercise a real WordPress installation.

## Security and operational boundaries

- Connection secrets are handled by the service; never put WordPress credentials in client-side configuration or generated client packages.
- Consequential changes are governed by approval controls. Review the target site and operation before approving a write.
- Use HTTPS for remotely reachable MCP endpoints.
- Take and verify backups before changing theme files or publishing changes.
- WordPress Multisite and sites reachable only through private networks are outside the currently documented support scope.
- The Node.js and personal Worker deployments are designed for one owner. The separate SaaS Worker provides multi-user workspaces.
- Payment, subscription billing, and paid-plan enforcement are not implemented as part of this release.

## Documentation

- [Architecture and security](docs/ARCHITECTURE.md)
- [Tool catalog](docs/TOOLS.md)
- [Validation and test coverage](docs/VALIDATION.md)
- [Native media workflow](docs/NATIVE-MEDIA.fa.md)
- [Workspace UI and approvals](docs/WORKSPACE-0.10.fa.md)
- [Version history](CHANGELOG.md)

## معرفی فارسی

**IdeaPress** یک پل ارتباطی میان وردپرس و محیط‌های هوش مصنوعی سازگار با پروتکل MCP است. این پروژه از افزونهٔ اختصاصی وردپرس، سرویس MCP مبتنی بر Node.js و نسخه‌های قابل‌استقرار روی Cloudflare Workers تشکیل شده است تا مدیریت محتوا و رسانهٔ وردپرس از طریق ChatGPT و Codex با کنترل دسترسی و تأیید عملیات انجام شود.

قابلیت‌های شاخص شامل اتصال OAuth/PKCE، مدیریت نوشته‌ها و برگه‌ها، انتقال بومی رسانه به کتابخانهٔ وردپرس، پیش‌نمایش و تأیید تغییرات، کنترل مجوزها و مسیر مستقل SaaS با فضای کاری چندکاربره است. استقرار شخصی Node.js و Worker برای یک مالک طراحی شده‌اند؛ نسخهٔ SaaS روی Worker جداگانه اجرا می‌شود.

نسخهٔ پایدار فعلی **1.0.0** است. پیش از هر استقرار، مستندات امنیت، پشتیبان‌گیری و ارتقای Cloudflare را مطالعه کنید. پرداخت و صورتحساب اشتراک در محدودهٔ نسخهٔ فعلی نیست.

## License

IdeaPress is released under **GPL-2.0-or-later**. See [LICENSE](LICENSE).

---

**Project development:** Alireza Ruohi
