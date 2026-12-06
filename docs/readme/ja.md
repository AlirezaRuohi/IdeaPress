# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · **日本語** · [한국어](ko.md) · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

[WordPress Bridge 1.0.0 をダウンロード](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [ソースコード 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [リリースノート](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

**ChatGPT と Codex** から WordPress を管理できます。IdeaPress は MCP 経由で WordPress のツールを実行し、同じ会話に結果を返します。接続に専用のチャット画面やモデルの API キーは不要です。

## 構成

- **WordPress Bridge 1.0.0** はテーマファイルの編集、プレビュー、公開、ロールバック、メディアの取り込みに対応します。
- **MCP サーバー 1.0.0** は Streamable HTTP と OAuth/PKCE を使い、接続の認証情報を保護します。
- **ChatGPT/Codex パッケージ** は公開サーバー URL から作成され、マニフェスト、OAuth 接続、アイコン、説明書を含みます。
- **接続ダッシュボード** ではサイトの追加、クライアントの認可、変更の確認ができます。キーボード対応のメニューと、ログイン画面や `/#help` から利用できる検索可能なペルシャ語のヘルプがあります。

一人の所有者が複数のサイトと OAuth 接続を管理でき、リソース使用枠は共有されます。ネイティブなファイル転送には Worker 1.0.0 と Bridge 0.8.0 以降を使用できます。 [ファイル転送とアイキャッチ画像（ペルシャ語）](../NATIVE-MEDIA.fa.md)

## Cloudflare にデプロイ

Worker、永続的な D1 ストレージ、OAuth、マイグレーション、Wrangler の設定が含まれます。 [無料プランの設定手順（ペルシャ語）](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

更新時は `cloudflare/wrangler.jsonc` と `cloudflare/.secrets.json` を同じパスにコピーし、Worker 名、D1 の ID、`ENCRYPTION_KEY` を引き継いでください。Browser または Queue バインディングがなければ、まず `npm run cf:upgrade` を実行します。その後、`npm ci`、`npm run cf:build`、`npm run cf:deploy` を実行します。Windows CMD では `npm.cmd` を使用します。配備されたバージョンは `/health` で確認できます。

## Node サーバーを起動

Node.js 24.18 以降と npm を使います。WordPress 用の ZIP を再ビルドする場合は Python 3 が必要です。公開済みの ZIP はそのままインストールできます。

```sh
npm ci
npm run setup
npm start
```

`http://localhost:3100` を開き、`.env` の `ADMIN_PASSWORD` でログインします。このファイルは非公開にしてください。Web クライアントから使うにはサーバーを HTTPS で公開し、`PUBLIC_URL` に公開オリジンを設定します。

WordPress に `dist/ideapress-bridge-1.0.0.zip` をインストールします。ダッシュボードの **自分のサイト** で公開 HTTPS URL とアクセスレベルを指定し、リンクを開いて WordPress で接続を承認します。WordPress の **ツール → IdeaPress** からも開始できます。アプリケーションパスワードは上級者向けの代替手段です。日常の WordPress ログイン用パスワードは公開しないでください。公開 HTTPS が利用できる単一サイト構成をサポートします。

## ChatGPT と Codex を接続

サーバーを HTTPS で公開したら、接続ページからパッケージをダウンロードするか、オンライン確認付きでビルドします。

```sh
npm run package:chatgpt
```

`dist/ideapress-chatgpt-codex-1.0.0.zip` には `plugin.json`、`mcp.json`、共通のガイドが入っています。公開エンドポイントを使い、認証情報は含みません。サービスの公開後にクライアントのアカウントへインストールしてください。 [OAuth、クライアント、CLI の設定（ペルシャ語）](../CHATGPT-CODEX.fa.md)

## 機能と承認

カタログには、サイト、投稿、固定ページ、メディア、コメント、カテゴリー、タグ、リビジョン、設定、テーマ、ファイル、プレビュー、公開、ロールバックを扱う 112 のツールがあります。対応する Elementor 操作や一括更新も利用できます。

接続は厳格モードで始まります。所有者はサイトと接続ごとにバランスモードを選択し、低リスク操作を事前承認できます。慎重な確認が必要な操作はダッシュボードか対応する承認カードで承認します。同じ項目への編集は 30 分以内で最大 20 回まで許可できます。コードの有効化と公開状態の変更は個別の承認が必要です。提案は 30 分で失効します。ファイルの書き込みには読み込んだ版のハッシュが必要です。失敗した操作は自動で再実行されません。

テーマを公開する前にプレビューを確認し、ファイルとデータベースの直近のバックアップを用意します。テーマファイルの PHP は PHP CLI で検証します。内蔵スニペットは PHP のパーサーを使います。MCP 接続に `OPENAI_API_KEY` は不要です。

## テストとホスティング

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

ブラウザーテストには `npx playwright install chromium` と `npm run test:browser` を実行します。見た目の比較にはステージングサイトと確認済みの基準が必要です。SQLite には永続ディスクを使い、`.env` とデータを一緒にバックアップします。Node は単一インスタンスで実行します。Cloudflare では D1 と Worker Secrets の暗号化キーを保護してください。どちらの構成も一人の所有者向けです。

[デプロイ](../DEPLOYMENT.md) · [ツール](../TOOLS.md) · [設計とセキュリティ](../ARCHITECTURE.md) · [検証](../VALIDATION.md) · [ダッシュボード（ペルシャ語）](../WORKSPACE-0.10.fa.md) · [ステージング（ペルシャ語）](../STAGING.fa.md) · [変更履歴](../../CHANGELOG.md)

IdeaPress は GPL-2.0-or-later のもとで独立して開発されています。 [WPVibe との比較（ペルシャ語）](../WPVIBE-REVIEW.fa.md) · [0.9.0 の説明（ペルシャ語）](../REVIEW-0.9.fa.md) · [0.9.1 の修正（ペルシャ語）](../HOTFIX-0.9.1.fa.md)
