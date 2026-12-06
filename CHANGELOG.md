# Changelog

## 1.0.0 — First stable GitHub release

- WordPress Bridge, Cloudflare Worker and MCP server share version 1.0.0.
- The release includes an installable WordPress plugin ZIP and the full source ZIP.
- IdeaPress connects WordPress to ChatGPT and Codex over MCP. The owner can approve writes, including native media uploads and featured-image assignment, from compatible client interfaces.
- Includes the signed ChatGPT file-reference support shipped in 0.12.1. Existing sites using Bridge 0.8.0 can upgrade the Worker separately.

## 0.12.1 — Worker/Node attachment ingress hotfix

- Accepts authorized ChatGPT CDN references and scoped, signed object downloads from known attachment storage families.
- Checks every CDN handoff, rejects storage redirects, bounds the download, and reports safe diagnostics without signed URLs.
- Uses the raster bytes for MIME detection when the host reports generic binary metadata. Preserves SHA-256 verification and the one-approval featured-image workflow.

## 0.12.0 — WordPress Bridge 0.8.0

- Added host-authorized file references, resumable binary media transfer, and an MCP adapter that reads files directly from the execution environment.
- Added private approval previews, image validation, and verified Media Library receipts with Persian alt text and generated image sizes.
- Added optional human-approved featured image assignment with conflict detection and rollback of the operation's own change.
- Added encrypted temporary storage on SQLite/D1, request-scoped replay protection and expiry cleanup.
- Added native-media staging, unit and workerd/D1 coverage. Existing URL and device uploads keep their prior tool contracts.
