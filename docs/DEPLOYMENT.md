# Deployment

Cloudflare Workers/D1 is supported from 0.4.0; follow [the Cloudflare guide](CLOUDFLARE.fa.md). The instructions below describe the retained Node.js/SQLite deployment.

Target: one owner, one Node process, persistent local SQLite, HTTPS reverse proxy.

1. Run `npm ci && npm run setup` on Node 24.18+. Keep `.env` private (0600).
2. Set `PUBLIC_URL=https://your-domain.example` and optionally `WP_ALLOWED_HOSTS` to your WordPress hostnames. Keep `HOST=127.0.0.1` when running Node directly.
3. Start with a service manager or `docker compose up --build -d`. Docker binds only to loopback by default. Persist the named volume.
4. Terminate TLS at your reverse proxy. Preserve Host; do not expose the internal port directly.
5. Configure the proxy's own IP-aware request limits; the application deliberately does not trust arbitrary forwarded IP headers.

Example Nginx location inside your existing HTTPS server block:

```nginx
location / {
    proxy_pass http://127.0.0.1:3100;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_http_version 1.1;
    proxy_buffering off;
    proxy_read_timeout 420s;
    client_max_body_size 1m;
}
```

Your server block must include your actual TLS certificate/key configuration. Renew certificates using your normal hosting workflow. The sample is a location block, not a complete TLS installer.

Back up `.env` and the SQLite database together. Stop writes during a raw database copy or use SQLite's backup API; copy all WAL files if using a filesystem snapshot. Never rotate `ENCRYPTION_KEY` without decrypting and re-encrypting the stored site secrets first.

`ADMIN_PASSWORD` controls the owner dashboard. `MCP_TOKEN` controls machine access to read/propose tools; never reuse them. Revoke OAuth clients from the dashboard’s assistant connections page, or revoke individual grants using the standard `/revoke` endpoint; restart does not clear grants. In an emergency, stop the server and remove affected rows from `oauth_tokens`, or revoke IdeaPress Application Passwords at WordPress. Changing `MCP_TOKEN` only revokes static Bearer access, not existing OAuth grants.

Inspect stuck `executing` operations against WordPress before proposing a replacement. They are deliberately not replayed on restart. A PHP worker that crashes while holding the theme lock leaves `ideapress_theme_lock` in WordPress; inspect the theme state before deleting that option manually.

WordPress must be HTTPS and publicly reachable. Local IPs and private networks are rejected by the server. Remote server requests pin a validated public DNS answer and do not follow redirects. Set the canonical final URL, including a WordPress installation subdirectory where relevant.

ChatGPT/Claude setup depends on the client version and plan. Supply `https://your-domain.example/mcp` in a client that supports remote MCP and OAuth. This repository does not itself register an app in the ChatGPT directory, provision a domain, or publish a public service.
