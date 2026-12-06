=== IdeaPress Bridge ===
Contributors: ideapress
Requires at least: 6.5
Tested up to: 6.9
Requires PHP: 8.1
Stable tag: 1.0.0
License: GPLv2 or later

Connect your WordPress site to a self-hosted IdeaPress dashboard and MCP server.
No background service polling is added. Explicit administrator connection consent sends a dedicated
Application Password to the chosen HTTPS IdeaPress server in a server-to-server body.
IdeaPress then sends authenticated requests. Revoke the dedicated password to disconnect.

== Installation ==
Upload ideapress.zip through Plugins > Add New > Upload Plugin and activate it.
See Tools > IdeaPress for connection instructions.

== Supported ==
Single-site WordPress, Elementor document/control editing with backups, generic local REST
access, plugin/theme/core management, WordPress Abilities and optional host-side WP-CLI.
Theme drafts, preview, rollback, diagnostics and media import are included. WP-CLI uses
argument arrays without a shell; sensitive writes require human approval. The owner can enable balanced low-risk operations
and inline MCP Apps approval cards per connection. Native snippets are independent of WPCode.

== Native Snippets ==
Use Tools > IdeaPress Snippets or the IdeaPress server. Save PHP, CSS, JavaScript,
HTML and text inactive. Edits and activations keep previous versions. Activate only
after reviewing saved code and confirming a current full backup. PHP requires edit_plugins
and unfiltered_html; DISALLOW_FILE_MODS and IDEAPRESS_DISABLE_PHP_SNIPPETS disable it.
Recovery: define IDEAPRESS_DISABLE_SNIPPETS as true in wp-config.php to stop all native code.
Caught PHP errors disable the failing snippet; fatal shutdown also disables unfinished code.
This is privileged code, not a PHP sandbox. A fatal error can fail its first request.
No browser polling is added. PHP frontend_init executes on wp before template rendering;
admin_init executes on admin_init. Native snippets never execute in REST/AJAX/cron/CLI.
HTML/text can use [ideapress_snippet id="123"] with location shortcode.
Existing WPCode snippets are not imported, changed, or removed.

== 0.6.0 ==
Single-reviewed native snippet release with exact review hash, backup revision, explicit cache continuation, signed public smoke/insertion marker, idempotent receipt and conditional rollback. Includes bounded WordPress API emulation, exact content/Elementor text edits, inactive source-linked WPCode import and scalar WooCommerce patches. Unsupported migration contexts require staging; no automatic WPCode cutover. Successful runtime samples are opt-in via IDEAPRESS_SNIPPET_TELEMETRY and throttled to five minutes.

== 0.6.1 ==
A successful health response must still match the activated release hash. Concurrent owner edits are preserved, an uncertain release is marked failed and manual recovery is explicitly reported.

== 0.7.0 ==
One-click site-specific consent, read/manage REST scopes, resume/revocation, PHP action-hook contexts,
explicit PHP migration mapping, source drift and duplicate activation guards, bounded dependency inventory.
Normal deactivation revokes owned scoped passwords. Scope enforcement requires the active Bridge.

== 1.0.0 ==
* First stable GitHub release. The WordPress plugin and MCP server share the same release version.

== 0.8.0 ==
* Native resumable raster media transfer, verified media receipts and optional featured-image assignment.
* Existing URL imports, manual uploads and stored connections are supported.

== 0.7.1 ==
Signed per-request native execution receipts survive HTML comment optimization.
Smoke reports missing hooks, execution failures, stale proofs and response limits separately.
Review hashes and rollback protections are retained. Ordinary visitor responses have no probe envelope.
