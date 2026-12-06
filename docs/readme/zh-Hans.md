# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · **简体中文** · [繁體中文](zh-Hant.md) · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

[下载 WordPress Bridge 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [源代码 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [发行说明](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

在 **ChatGPT 和 Codex** 中管理 WordPress。IdeaPress 通过 MCP 运行 WordPress 工具，并将结果返回同一对话。连接无需独立的聊天界面或模型 API 密钥。

## 组成部分

- **WordPress Bridge 1.0.0** 提供主题文件管理、预览、发布、回滚和媒体导入。
- **MCP 服务器 1.0.0** 使用 Streamable HTTP 和 OAuth/PKCE，并保护连接凭据。
- **ChatGPT/Codex 插件包** 根据服务器的公开网址生成，包含清单、OAuth 连接、图标和使用说明。
- **连接控制台** 用于添加站点、授权客户端和审核变更。菜单可通过键盘操作。从登录页面或 `/#help` 可以打开可搜索的波斯语帮助。

一位站点所有者可以管理多个站点及 OAuth 连接，并共享资源配额。原生文件传输支持 Worker 1.0.0 与 Bridge 0.8.0 或更高版本。 [文件传输和特色图像（波斯语）](../NATIVE-MEDIA.fa.md)

## 部署到 Cloudflare

本版本包含 Worker、持久化 D1 存储、OAuth、数据库迁移和 Wrangler 配置。 [免费套餐设置（波斯语）](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

升级时，把 `cloudflare/wrangler.jsonc` 和 `cloudflare/.secrets.json` 复制到相同路径。保留 Worker 名称、D1 ID 和 `ENCRYPTION_KEY`。如果缺少 Browser 或 Queue 绑定，运行 `npm run cf:upgrade`。然后运行 `npm ci`、`npm run cf:build` 和 `npm run cf:deploy`。在 Windows CMD 中使用 `npm.cmd`。访问 `/health` 可检查已部署的版本。

## 运行 Node 服务器

使用 Node.js 24.18 及以上版本和 npm。重新构建 WordPress ZIP 需要 Python 3。已发布的 ZIP 可以直接安装。

```sh
npm ci
npm run setup
npm start
```

打开 `http://localhost:3100`，使用 `.env` 中的 `ADMIN_PASSWORD` 登录。妥善保管该文件。为 Web 客户端提供 HTTPS 访问，并把 `PUBLIC_URL` 设为公开源地址。

在 WordPress 中安装 `dist/ideapress-bridge-1.0.0.zip`。在**我的站点**输入公开 HTTPS 网址和访问级别，打开链接并在 WordPress 中授权。也可以从 **工具 → IdeaPress** 开始。应用程序密码是高级替代选项。请保护 WordPress 主密码。本版本支持可通过公开 HTTPS 访问的单站点安装。

## 连接 ChatGPT 和 Codex

服务器可通过 HTTPS 访问后，在连接页面下载插件包，或使用在线检查来构建。

```sh
npm run package:chatgpt
```

`dist/ideapress-chatgpt-codex-1.0.0.zip` 包含 `plugin.json`、`mcp.json` 和通用指南。它使用公开端点，不包含凭据。部署服务后，在客户端账户中安装此包。 [OAuth、客户端及 CLI 配置（波斯语）](../CHATGPT-CODEX.fa.md)

## 工具与审批

目录提供 112 种工具，支持站点、内容、媒体、评论、分类、标签、修订、设置、主题、文件、预览、发布与回滚。也包含受支持的 Elementor 操作和批量更新。

连接初始采用严格模式。所有者可针对站点和连接启用均衡模式，预先授权低风险操作。敏感变更通过控制台或兼容的审批卡确认。同一项目可获准在 30 分钟内编辑最多 20 次。启用代码和更改发布状态需要单独审批。操作提议在 30 分钟后过期。写入文件需提供读取版本的哈希值。失败操作不会自动重试。

发布主题前，应审核预览并备有近期文件和数据库备份。主题文件里的 PHP 通过 PHP CLI 检查。原生代码片段使用 PHP 解析器。MCP 连接无需 `OPENAI_API_KEY`。

## 测试与托管

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

运行 `npx playwright install chromium` 和 `npm run test:browser` 执行浏览器测试。视觉对比需要预发布站点和审核过的基准。SQLite 需要持久磁盘。请一起备份 `.env` 和数据，并使用单个 Node 实例。Cloudflare 部署应保护 D1 和 Worker Secrets 中的私有加密密钥。两种部署方式均适用于一位所有者。

[部署](../DEPLOYMENT.md) · [工具](../TOOLS.md) · [架构与安全](../ARCHITECTURE.md) · [验证](../VALIDATION.md) · [控制台（波斯语）](../WORKSPACE-0.10.fa.md) · [预发布环境（波斯语）](../STAGING.fa.md) · [变更日志](../../CHANGELOG.md)

IdeaPress 独立开发，采用 GPL-2.0-or-later 许可。 [WPVibe 对比（波斯语）](../WPVIBE-REVIEW.fa.md) · [0.9.0 说明（波斯语）](../REVIEW-0.9.fa.md) · [0.9.1 修复（波斯语）](../HOTFIX-0.9.1.fa.md)
