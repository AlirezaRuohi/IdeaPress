# IdeaPress

[فارسی](../../README.md) · [English](en.md) · [العربية](ar.md) · [Español](es.md) · [Français](fr.md) · [Deutsch](de.md) · [Português (Brasil)](pt-BR.md) · [Italiano](it.md) · [Türkçe](tr.md) · [Русский](ru.md) · [Українська](uk.md) · [简体中文](zh-Hans.md) · [繁體中文](zh-Hant.md) · [日本語](ja.md) · **한국어** · [हिन्दी](hi.md) · [اردو](ur.md) · [বাংলা](bn.md) · [Bahasa Indonesia](id.md) · [Nederlands](nl.md) · [Polski](pl.md)

[WordPress Bridge 1.0.0 다운로드](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-bridge-1.0.0.zip) · [소스 코드 1.0.0](https://github.com/AlirezaRuohi/IdeaPress/releases/download/v1.0.0/ideapress-source-1.0.0.zip) · [릴리스 노트](https://github.com/AlirezaRuohi/IdeaPress/releases/tag/v1.0.0)

**ChatGPT와 Codex**에서 WordPress를 관리하세요. IdeaPress는 MCP로 WordPress 도구를 실행하고 같은 대화로 결과를 돌려줍니다. 별도의 채팅 화면이나 모델 API 키 없이 연결할 수 있습니다.

## 구성 요소

- **WordPress Bridge 1.0.0**은 테마 파일, 미리보기, 발행, 되돌리기, 미디어 가져오기를 지원합니다.
- **MCP 서버 1.0.0**은 Streamable HTTP와 OAuth/PKCE를 사용하며 연결 자격 증명을 보호합니다.
- **ChatGPT/Codex 패키지**는 공개 서버 URL을 바탕으로 만들며 매니페스트, OAuth 연결, 아이콘, 안내서를 포함합니다.
- **연결 대시보드**에서 사이트를 추가하고 클라이언트를 승인하며 변경을 검토할 수 있습니다. 키보드 메뉴와 검색 가능한 페르시아어 도움말을 제공합니다. 도움말은 로그인 화면이나 `/#help`에서 열 수 있습니다.

소유자 한 명이 여러 사이트와 OAuth 연결을 관리하며 리소스 한도를 공유합니다. 기본 파일 전송은 Worker 1.0.0 및 Bridge 0.8.0 이상에서 지원됩니다. [파일 전송 및 대표 이미지(페르시아어)](../NATIVE-MEDIA.fa.md)

## Cloudflare 배포

Worker, 영구 D1 스토리지, OAuth, 마이그레이션 및 Wrangler 설정이 포함됩니다. [무료 플랜 설정(페르시아어)](../CLOUDFLARE.fa.md)

```sh
npm ci
npm run cf:init
```

업그레이드할 때 `cloudflare/wrangler.jsonc`와 `cloudflare/.secrets.json`을 같은 경로에 복사합니다. Worker 이름, D1 ID, `ENCRYPTION_KEY`를 유지합니다. Browser 또는 Queue 바인딩이 없다면 `npm run cf:upgrade`를 먼저 실행합니다. 그다음 `npm ci`, `npm run cf:build`, `npm run cf:deploy`를 실행합니다. Windows CMD에서는 `npm.cmd`를 사용합니다. `/health`에서 배포 버전을 확인할 수 있습니다.

## Node 서버 실행

Node.js 24.18 이상과 npm을 사용합니다. WordPress ZIP을 다시 빌드하려면 Python 3가 필요합니다. 공개된 ZIP은 바로 설치할 수 있습니다.

```sh
npm ci
npm run setup
npm start
```

`http://localhost:3100`에서 `.env`에 저장된 `ADMIN_PASSWORD`로 로그인합니다. 이 파일은 비공개로 유지하세요. 웹 클라이언트는 공개 HTTPS 서버에 연결합니다. `PUBLIC_URL`을 해당 서버의 공개 오리진으로 설정하세요.

WordPress에 `dist/ideapress-bridge-1.0.0.zip`을 설치합니다. **내 사이트**에서 공개 HTTPS 주소와 액세스 수준을 입력하고 링크를 연 다음 WordPress에서 연결을 승인합니다. WordPress의 **도구 → IdeaPress**에서도 시작할 수 있습니다. 애플리케이션 비밀번호는 고급 설정입니다. 기본 WordPress 비밀번호를 보호하세요. 공개 HTTPS가 제공되는 단일 사이트 설치를 지원합니다.

## ChatGPT와 Codex 연결

HTTPS로 서버를 공개한 뒤 연결 페이지에서 패키지를 받거나 온라인 점검과 함께 생성합니다.

```sh
npm run package:chatgpt
```

`dist/ideapress-chatgpt-codex-1.0.0.zip`에는 `plugin.json`, `mcp.json`, 공통 안내서가 들어 있습니다. 공개 엔드포인트를 사용하며 자격 증명은 포함하지 않습니다. 서비스 배포 후 클라이언트 계정에 설치하세요. [OAuth, 클라이언트 및 CLI 설정(페르시아어)](../CHATGPT-CODEX.fa.md)

## 기능 및 승인

카탈로그에 사이트, 글, 페이지, 미디어, 댓글, 카테고리, 태그, 리비전, 설정, 테마, 파일, 미리보기, 발행, 되돌리기용 도구 112개가 있습니다. 지원되는 Elementor 작업과 일괄 업데이트도 포함됩니다.

연결은 엄격 모드로 시작합니다. 소유자가 사이트와 연결별로 균형 모드를 켜면 위험이 낮은 작업을 미리 허용할 수 있습니다. 민감한 변경은 대시보드나 호환 승인 카드에서 확인합니다. 한 항목의 수정은 30분 동안 최대 20회 승인할 수 있습니다. 코드 활성화 및 발행 상태 변경은 별도 승인이 필요합니다. 제안은 30분 후 만료됩니다. 파일을 쓰려면 읽은 버전의 해시가 필요합니다. 실패한 작업은 자동 재시도하지 않습니다.

테마를 발행하려면 미리보기를 검토하고 파일 및 데이터베이스의 최신 백업을 준비해야 합니다. 테마 파일의 PHP는 PHP CLI로 검사합니다. 내장 스니펫은 PHP 파서를 사용합니다. MCP 연결에 `OPENAI_API_KEY`는 필요하지 않습니다.

## 테스트 및 호스팅

```sh
npm run check
npm test
npm run cf:test
npm run cf:build
npm run test:wordpress
npm run package:plugin
```

브라우저 테스트는 `npx playwright install chromium`과 `npm run test:browser`로 실행합니다. 시각 비교에는 스테이징 사이트와 검토된 기준이 필요합니다. SQLite에는 영구 디스크를 사용하고 `.env`와 데이터를 함께 백업합니다. Node는 단일 인스턴스로 실행합니다. Cloudflare에서는 D1과 Worker Secrets의 비공개 암호화 키를 보호하세요. 두 배포 방식 모두 소유자 한 명을 대상으로 합니다.

[배포](../DEPLOYMENT.md) · [도구](../TOOLS.md) · [아키텍처와 보안](../ARCHITECTURE.md) · [검증](../VALIDATION.md) · [대시보드(페르시아어)](../WORKSPACE-0.10.fa.md) · [스테이징(페르시아어)](../STAGING.fa.md) · [변경 이력](../../CHANGELOG.md)

IdeaPress는 GPL-2.0-or-later 라이선스에 따라 독립적으로 개발됩니다. [WPVibe 비교(페르시아어)](../WPVIBE-REVIEW.fa.md) · [0.9.0 설명(페르시아어)](../REVIEW-0.9.fa.md) · [0.9.1 수정(페르시아어)](../HOTFIX-0.9.1.fa.md)
