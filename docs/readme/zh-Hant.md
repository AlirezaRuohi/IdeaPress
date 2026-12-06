# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · **繁體中文** · [日本語](ja.md) · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

[下載 WordPress Bridge 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [原始碼 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [版本說明](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

在 **ChatGPT 和 Codex** 中管理 WordPress。IdeaPress 透過 MCP 執行 WordPress 工具，並將結果回傳到同一段對話。連線無需獨立的聊天介面或模型 API 金鑰。

## 元件

- **WordPress Bridge 1.0.0** 提供佈景主題檔案管理、預覽、發佈、復原與媒體匯入。
- **MCP 伺服器 1.0.0** 採用 Streamable HTTP 和 OAuth/PKCE，並保護連線憑證。
- **ChatGPT/Codex 外掛套件** 依伺服器的公開網址產生，包含資訊清單、OAuth 連線、圖示與使用說明。
- **連線管理介面** 用於新增網站、授權用戶端和審核變更。選單支援鍵盤操作。可從登入頁面或 `/#help` 開啟可搜尋的波斯文說明。

一位網站擁有者可管理多個網站與 OAuth 連線，並共用資源配額。原生檔案傳輸支援 Worker 1.0.0 與 Bridge 0.8.0 以上版本。 [檔案傳輸與精選圖片（波斯文）](../NATIVE-MEDIA.fa.md)

## 部署到 Cloudflare

本版本包含 Worker、持久化 D1 儲存空間、OAuth、資料庫移轉和 Wrangler 設定。 [免費方案設定（波斯文）](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

升級時，把 `cloudflare/wrangler.jsonc` 和 `cloudflare/.secrets.json` 複製到相同路徑。保留 Worker 名稱、D1 ID 和 `ENCRYPTION_KEY`。若缺少 Browser 或 Queue 繫結，請先執行 `npm run cf:upgrade`。接著執行 `npm ci`、`npm run cf:build` 和 `npm run cf:deploy`。在 Windows CMD 使用 `npm.cmd`。前往 `/health` 可查看已部署版本。

## 執行 Node 伺服器

使用 Node.js 24.18 以上版本和 npm。重新建置 WordPress ZIP 需要 Python 3。已發佈的 ZIP 可直接安裝。

```sh
npm ci
npm run setup
npm start
```

開啟 `http://localhost:3100`，以 `.env` 裡的 `ADMIN_PASSWORD` 登入。請妥善保護這個檔案。供網頁用戶端使用時，以 HTTPS 公開服務，並將 `PUBLIC_URL` 設為公開來源網址。

在 WordPress 中安裝 `dist/ideapress-bridge-1.0.0.zip`。在**我的網站**輸入網站公開的 HTTPS 網址及存取層級，開啟連結並在 WordPress 授權。也可從 **工具 → IdeaPress** 開始。應用程式密碼是進階選項。請妥善保護 WordPress 主要密碼。本版本支援可透過公開 HTTPS 存取的單一網站安裝。

## 連接 ChatGPT 和 Codex

伺服器可透過 HTTPS 存取後，可在連線頁面下載套件，或執行包含線上檢查的建置。

```sh
npm run package:chatgpt
```

`dist/ideapress-chatgpt-codex-1.0.0.zip` 包含 `plugin.json`、`mcp.json` 和共用指南。它使用公開端點且不包含憑證。部署服務後，在用戶端帳戶中安裝套件。 [OAuth、用戶端和 CLI 設定（波斯文）](../CHATGPT-CODEX.fa.md)

## 功能與核准

目錄收錄 112 項工具，支援網站、內容、媒體、留言、分類、標籤、修訂版本、設定、佈景主題、檔案、預覽、發佈及復原。也提供受支援的 Elementor 操作和批次更新。

連線預設採嚴格模式。擁有者可按網站及連線啟用平衡模式，預先允許低風險操作。敏感變更需在管理介面或相容的核准卡片中確認。同一項目可獲准在 30 分鐘內編輯最多 20 次。啟用程式碼及改變發佈狀態需另行核准。提案 30 分鐘後到期。寫入檔案需要已讀版本的雜湊值。失敗的操作不會自動重試。

發佈佈景主題前須審核預覽，並備有近期檔案與資料庫備份。佈景主題檔案的 PHP 由 PHP CLI 檢查。原生程式碼片段使用 PHP 剖析器。MCP 連線無需 `OPENAI_API_KEY`。

## 測試與代管

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

執行 `npx playwright install chromium` 和 `npm run test:browser` 進行瀏覽器測試。視覺比較需有預備環境和審核過的基準。SQLite 需使用持久磁碟。同步備份 `.env` 與資料，並使用單一 Node 執行個體。在 Cloudflare 上須保護 D1 與 Worker Secrets 裡的私有加密金鑰。兩種部署方式均適用於一位擁有者。

[部署](../DEPLOYMENT.md) · [工具](../TOOLS.md) · [架構與安全](../ARCHITECTURE.md) · [驗證](../VALIDATION.md) · [管理介面（波斯文）](../WORKSPACE-0.10.fa.md) · [預備環境（波斯文）](../STAGING.fa.md) · [變更記錄](../../CHANGELOG.md)

IdeaPress 為獨立開發，採 GPL-2.0-or-later 授權。 [WPVibe 比較（波斯文）](../WPVIBE-REVIEW.fa.md) · [0.9.0 說明（波斯文）](../REVIEW-0.9.fa.md) · [0.9.1 修正（波斯文）](../HOTFIX-0.9.1.fa.md)
