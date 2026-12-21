# Current production validation — 2026-12-21

This section supersedes the historical 2026-11-13 validation snapshot below for the current main branch. The exact deployed commit is `4a3be17bc335fa30696a57fb9306e8f5377d8cd9`.

- GitHub Actions **Verify and package** completed successfully on the current main commit: [run 50702574158](https://github.com/AlirezaRuohi/IdeaPress/actions/runs/50702574158).
- GitHub Actions **Verify release contracts** completed successfully on the current main commit: [run 50702574174](https://github.com/AlirezaRuohi/IdeaPress/actions/runs/50702574174). This workflow includes Node checks/tests, personal and SaaS Worker builds/runtime tests, browser/approval tests and WordPress integration checks.
- The independent SaaS Worker deployment completed successfully for this commit: [run 50702844801](https://github.com/AlirezaRuohi/IdeaPress/actions/runs/50702844801). The personal Worker deployment was intentionally skipped for this SaaS-only commit.
- Cloudflare read-only inspection confirmed both Workers, their separate D1 databases and queues, and the expected applied migration histories. No production D1 data was modified during this audit.
- **Outstanding live configuration issue:** the deployed `ideapress-saas` Worker currently has `ENCRYPTION_KEY` but does not have the required `SAAS_ADMIN_PASSWORD` secret. The SaaS code requires this secret to be at least 20 characters for `/admin/api/login`; administrator login therefore cannot succeed until it is configured. The account registration path is separate. The deployment workflow has been hardened to check required secret names before applying remote migrations.
- **Outstanding UI/localization acceptance gap:** the SaaS account/admin interface is currently hard-coded Persian (`lang=fa`, `dir=rtl`) and does not expose the 21-language selector used by the personal workspace. Its admin status filter still uses a native `<select>` rather than the shared custom-choice initializer. The full design-system review of dropdown open states, hover text contrast, focus/disabled states, and RTL/LTR visual parity is therefore not complete; this needs a dedicated UI implementation and browser screenshot pass before calling the SaaS UI production-polished.
- This audit did not submit a real WordPress write, perform an actual ChatGPT/Codex OAuth installation, or claim full visual certification across all browsers/languages. Passing CI is not a substitute for those external acceptance checks.

---

# Validation record — 2026-11-13, IdeaPress 0.4.0

- JavaScript/ES-module syntax checks and PHP 8.1 grammar parsing: passed for application, dashboard, scripts and test sources.
- Node test runner: 23 tests passed. Includes an actual official MCP SDK client connecting over HTTP, approval isolation, replay/expiry and concurrent-edit checks, saved encrypted conversations, provider-failure history, term/revision proposals, owner APIs, OAuth/PKCE/rotation and removal of a client's tokens, codes and pending consents.
- WordPress integration: 51 assertions passed on WordPress 6.9 / PHP 8.3 in official WordPress Playground. Uses real WordPress core APIs and the real plugin. Covers cloned/classic draft themes, preserving an existing draft, file hashes, stale writes/deletes, literal search, exact editing, unsafe paths, JSON/PHP validation, theme activation and rollback, plus actual REST routes for permissions, categories, published content, revisions and settings.
- Production dependency audit: zero known vulnerabilities. This is a point-in-time package audit, not a security certification.
- Installable plugin ZIP: produced with a single `ideapress/` top-level directory.
- Browser QA: `npm run test:browser` and GitHub Actions steps are supplied, exercising login, editing without changing pending status, approval, terms, settings, file search/editor, guidance, connections, saved conversation history and mobile width. **This browser test has not passed in this session.** Local Chromium could not start under the execution environment; the connected browser was unavailable and the cloud browser could not reach the local test server. The earlier 0.1 login-only observation is not a validation of the current authenticated UI.

Not verified: a real external WordPress connection using user-provided credentials; live OpenAI responses (no provider key configured); public HTTPS hosting; OAuth connection from actual ChatGPT/Claude; a PHP host with working CLI lint; live remote-image import; Docker build/runtime; authenticated desktop/mobile browser layout. Browser CI will require an available GitHub Actions runner and quota after repository upload.

Node operation tests use controlled WordPress transports for races and uncertain network results. The assistant tests use simulated provider responses and verify retained tool outcomes and history; they do not assert actual model quality. These checks do not replace a staging test on the intended hosting environment.

This release is a self-hosted single-owner application with multiple WordPress sites, not a complete commercial SaaS clone. Arbitrary WP-CLI/SQL, structural page-builder editing, billing, fleet updates and direct chat attachment uploads are not implemented or represented as tested.

## ChatGPT/Codex bridge update

- A full HTTP OAuth test now registers two independent public clients, performs S256 authorization and owner consent, exchanges codes, rotates refresh tokens, rejects PKCE failures and refresh replay, then connects two actual SDK MCP clients. They see the same tools and operation results; revoking one client leaves the other working. No AI provider key is configured in that fixture.
- This test found and fixed a real 0.2.0 integration defect: the SDK checked PKCE and omitted the verifier before the provider checked PKCE again. The provider now declares that it performs its own PKCE validation; HTTP tests confirm invalid verifiers remain rejected. Earlier direct-provider tests had missed the HTTP integration bug.
- Portable plugin manifests, the CHAT/CODEX skill policy, OAuth DCR configuration, ZIP contents and HTTPS-origin guards are checked. An authenticated reverse-proxy fixture verifies the actual download route and confirms owner/MCP secrets are excluded.
- The default page is now connection setup. These checks establish protocol behavior and packaging, not a successful installation in the actual ChatGPT or Codex interfaces. No public deployment, account plugin creation, public-directory submission or per-user SaaS rollout is claimed.

## Cloudflare validation (0.4.0)

- Shared Node regression/security tests plus Workers outbound-policy and setup tests: 23 passed. This includes one-time private secret generation, preserving existing keys, and refusing deployment before a real database ID is configured.
- `npm run cf:test`: 47 assertions passed in real local Miniflare/workerd with a persistent D1 binding. The same 28 tools are exposed through the official SDK Web Standard transport. Two independently registered OAuth clients completed consent, code exchange and refresh rotation; invalid PKCE, code reuse, refresh reuse and revoked access were rejected. Parallel approval produced one successful execution, exported plugin archives contained no owner/bearer secrets, and sessions/operations survived Worker restart.
- The Workers integration uses a controlled WordPress transport and a local asset service binding. It does not contact a real WordPress site or simulate the actual ChatGPT/Codex user interfaces. Production outbound checks are tested separately with synthetic DNS/HTTP responses.
- `npm run cf:build`: Wrangler's real deploy dry-run succeeded with the Worker bundle, D1 and static asset bindings. No authenticated Cloudflare API mutation or public deployment was performed. The template database ID is intentionally a placeholder and must be replaced before deployment.
- WordPress Bridge remains unchanged at 0.2.0; its earlier 51 WordPress 6.9/PHP 8.3 integration assertions remain applicable. Syntax checks still parse its actual PHP sources.
- No production Free-plan CPU timing, real Cloudflare D1 billing, domain routing, public OAuth installation or real hosting response has been verified. Local success does not guarantee all requests fit the Free plan's 10ms CPU limit. Usage limits and billing remain account-specific.

## Cloudflare DNS redirect hotfix (0.4.1)

- Reproduced the exact invalid redirect TypeError using native workerd fetch with a controlled outbound service; the new regression fails with the original code.
- DNS requests now use manual redirect handling. Redirect responses are rejected before any authenticated WordPress request.
- The real workerd regression verifies both A/AAAA lookups, successful credentialed WordPress transport, refusal of DNS redirects, and absence of credential forwarding to DNS or redirect destinations. No live WordPress credentials were used.
- Hotfix validation: syntax/PHP grammar checks passed; all 24 Node tests passed (including native workerd network regression); Wrangler production-bundle dry-run passed. This hotfix has not yet been deployed to the user's Cloudflare account.

## IdeaPress 0.5.0 / Bridge 0.3.0

- 53 shared MCP tools, including 25 new management/analysis tools. Node suites: 27 tests pass. Real workerd/D1 OAuth and owner API integration: 54 assertions pass, including atomic fleet rollback, child approval/backup requirements and persistence after restart.
- Original WordPress integration passes. Advanced integration: 52 assertions pass on WordPress 6.9.x / PHP 8.3 with the actual official Elementor 3.31.2 package. Exercises native document save and frontend rendering, responsive metadata, backups/restore, insert/move, stale/duplicate-ID/cyclic move rejection, REST permission and namespace policy, registered Abilities execution/permission/schema, and real plugin/theme install/upgrade/activation/deactivation/deletion with controlled local fixture packages.
- Native WordPress upgrade cache invalidation is handled: each approved update validates the exact target at execution and refreshes missing offers. Volatile update-cache contents are not treated as installed-state conflicts.
- WP-CLI process execution and Core_Upgrader integration are implemented, but an actual host WP-CLI command and full core upgrade were not executed. Elementor Pro itself was not installed in the fixture; widget discovery uses whichever core/Pro/add-on widgets are actually registered.
- Analysis provider transport uses controlled responses in tests. A live, unauthenticated PageSpeed request returned 429 (shared provider quota). No real Lighthouse score is claimed. Cloudflare Browser Run needs the account's BROWSER binding or provider token and has not been invoked in the user's account.
- Browser UI coverage includes a new fleet/backup test but did not run: Playwright's headless binary was missing; downloading it returned an invalid/truncated archive. No desktop/mobile layout pass is claimed. API session/CSRF/approval protections and durable batch behavior were tested separately.
- No new runtime dependencies. No public-visitor scripts/polling added. New PHP modules load on REST initialization. No A/B server-overhead measurements or production CPU-budget measurements were performed.
- Upgrade script test confirms the existing D1 ID, PUBLIC_URL and secret-file bytes are preserved while configuring the requested hostnames and BROWSER binding.
- This release has not been deployed to the user's Cloudflare or WordPress account. Existing production connection remains on the prior release until the supplied upgrade steps are performed.
- Final Wrangler dry-run succeeded with DB, ASSETS and BROWSER bindings (about 1.54 MiB bundle / 273 KiB gzip). Syntax/PHP grammar checks and the final 27 Node / 54 workerd assertions pass.
- Bridge release headers/readme are synchronized at 0.3.0; `Update URI: false` prevents a same-slug WordPress.org package from replacing this privately distributed bridge. The header is verified in real WordPress.


## Approval policies and native snippets (server 0.7.0 / Bridge 0.5.0, 14 November 2026)

- Node: 52 tests passed, including strict defaults, balanced per-site/per-client authorization, hidden hashed one-use tickets, actor binding, expiry, payload tampering, revocation, concurrent decisions, resource/status-bounded 20-use permissions, encrypted draft file recovery and all-target batch consent.
- Real workerd/D1/Queue: 87 assertions passed with two OAuth MCP clients. Covers legacy grants remaining strict, human policy opt-in, private result metadata, app-only visibility, resources/read, single execution, batch queue start, restart persistence and revocation at budget exhaustion. The iframe script is executed in a protocol harness after keepNames bundling: this caught and removed an outer-helper dependency that a plain source-only test would miss.
- Real WordPress 6.9.x / PHP 8.3: 50 base and 130 advanced/native assertions passed. Official Elementor 3.31.2 and WPCode 2.3.9 integrations remain tested. Native tests deactivate WPCode and exercise exact code persistence, hashes, prior-version ownership, inactive edits/restores, activation backup, unsaved admin edits, capability/host policy checks, locks, PHP syntax/exit checks, escaped text shortcodes, real PHP execution, Throwable/fatal shutdown deactivation and recovery-screen availability. Fatal execution is isolated to a separate PHP request and checked on the next request as an anonymous visitor, preserving source bytes.
- Syntax/PHP 8.1 grammar and Wrangler deploy dry-run passed. Bundle approximately 1.6 MiB / 295 KiB gzip. No new production dependency. Resource limits remain conservative reservations and not account-wide measurements; no production 10ms CPU guarantee or overhead percentage is claimed.
- The existing private IdeaPress Web account plugin's instruction release was updated to 1.0.1 while preserving App binding, name, presentation, null prompts and audience. This does not deploy the separate Worker or WordPress Bridge.
- No live WordPress mutations or Cloudflare deployment were performed. No actual ChatGPT/Codex iframe rendering or desktop/mobile visual pass is claimed; UI behavior is verified by protocol/DOM harness and actual MCP resource transport, not by host screenshots. Server and Bridge ZIPs are the upgrade deliverables; existing private configuration/keys must be retained.


## Developer review corrections (0.8.0 / Bridge 0.6.0)

59 Node tests, 88 real workerd/D1/Queue assertions, 50 base and 177 advanced WordPress assertions passed. The WordPress fixture uses actual Elementor 3.31.2, WPCode 2.3.9 and WooCommerce 10.3.8 on WordPress 6.9/PHP 8.3. New cases cover full schema/release hash determinism and visibility, emulation and sensitive option refusal, exact edits, one-reviewed snippet release, real revisions and state rollback, controlled HTTP error/timeout/unsigned/no-marker probes, update replay and superseded receipts, inactive migration/priority/conditional-rule gates, duplicate source activation refusal, and native WooCommerce scalar preservation. Production lifecycle probes were not run.

Wrangler dry-run and syntax/PHP 8.1 checks passed. The local browser binary was found but Chromium startup failed on socket permissions; no visual host or screenshot baseline pass is claimed. Responsive tooling was exercised with controlled provider responses, not a production three-viewport visual certification. Report and upgrade details: REVIEW-0.8.fa.md.

A real installation blocker was also fixed: the old lock referenced nonexistent @octokit/plugin-rest-endpoint-methods 10.5.0. Official registry metadata supplies compatible 10.4.1 and its real integrity; npm ci succeeded. No new production dependency was added. The private account plugin guidance was advanced to 1.0.2 without changing its App binding/audience. Deployment of the separate Worker/Bridge remains an owner step.

## Continuation fixes (0.8.1 / Bridge 0.6.1)

- 65 Node tests and 88 real Cloudflare runtime assertions passed. Card replacement/attestation reset, old timer isolation, click-time expiry, accurate outcomes, response height and missing/wrong-size screenshots have explicit regression cases.
- 182 fresh real WordPress/PHP assertions passed, including changed-version and manual-stop races during health checks. See REVIEW-0.8.1.fa.md.
- Staging config validation and Playwright discovery of desktop/tablet/mobile projects passed. Visual fixture/browser execution failed at Chromium launch with the environment socket restriction; no visual pass is claimed. A browser CI job is supplied but was not executed on an external repository.
- Staging comparison is an operator-run test with explicit reference updates, not an automatic MCP publishing gate. Production deployment and active WPCode migration were not performed.


## Connection audit release (0.9.0 / Bridge 0.7.0)

- 78 Node tests passed, including connection binding, replay, cancellation, expiry, atomic commit races, reconciliation and real read-scope policy enforcement.
- 99 local workerd/D1 assertions passed. WordPress transport is controlled in this suite.
- Real isolated WordPress 6.9/PHP 8.3: 50 core and 242 advanced assertions passed. Official Elementor 3.31.2, WPCode 2.3.9 and WooCommerce 10.3.8 fixtures were used. The focused 33-assertion connection suite overlaps the advanced suite and is not counted twice.
- Six explicit hook contexts (frontend/admin/AJAX/REST/cron/XML-RPC), early hook fatal recovery, legacy fatal recovery, source drift and duplicate native copy prevention were exercised. Real WP-CLI bootstrap context remains unverified.
- JavaScript syntax, PHP 8.1 grammar, catalog contract and Wrangler dry-run passed. Grammar is not actual PHP 8.1 runtime certification.
- Final full local browser run could not launch: the bundled binary is absent and system Chromium fails on environment socket/ptrace permissions. Earlier card and visual fixture passes do not certify the full dashboard or a live site consent loop. No hosted browser account is used for continuing verification.
- No production Cloudflare deploy, user-site mutation, live TLS consent flow, active production migration, actual full-backup restore or production CPU certification was performed. See REVIEW-0.9.fa.md for remaining roadmap work.


## Snippet evidence hotfix (0.9.1 / Bridge 0.7.1)

- Reproduced the reported legacy pattern with a real WordPress/PHP 8.1 page and an HTML-comment optimizer: HTTP 200, valid WordPress echo and matching invisible HTML, but no comment marker.
- 23 new PHP 8.1 assertions use actual frontend requests with an optimizer, then feed those responses into the same smoke evaluator. HTML/JS/CSS/PHP enqueue/early-hook success, streamed output, stale/forged/wrong-target proofs, missing footer/hook, assertion isolation and caught PHP failure were exercised. The supplementary header verifier case rehosts the real signed body receipt in a header; it does not assume late headers are available on every PHP host.
- 80 Node tests, 99 workerd/D1 checks and 50 core WordPress checks passed. The advanced WordPress suite passed 249 assertions, including unchanged preview-candidate round-trip and hash binding of continuation fields. Core and advanced suites use PHP 8.3; the new frontend suite uses PHP 8.1.
- Actual MCP client-to-server approval failure preserves cause/phase/rollback receipt; the widget VM test reports the failed phase and refuses replay. Full browser-host verification remains unavailable.
- Syntax/PHP 8.1 grammar, catalog contract and Wrangler dry-run passed. No live-site write, Cloudflare deployment, Hello Elementor/LiteSpeed production reproduction, JavaScript/AJAX certification or full real public loopback deployment was performed. Details and upgrade: HOTFIX-0.9.1.fa.md.
