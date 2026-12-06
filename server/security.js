import { lookup } from 'node:dns/promises';
import { Agent, request } from 'undici';
import { normalizeSite, publicIP } from './urls.js';
export { normalizeSite, publicIP } from './urls.js';
export { token, digest, equal, vault } from './crypto.js';

// Pin the validated DNS address for the TLS connection. No redirects, no rebinding.
export async function safeRequest(url, { method = 'GET', headers = {}, body } = {}) {
  const u = new URL(url);
  normalizeSite(u.origin);
  const addresses = await lookup(u.hostname, { all: true });
  if (!addresses.length || addresses.some(x => !publicIP(x.address))) throw new Error('Private or reserved network destination refused');
  const address = addresses[0];
  const dispatcher = new Agent({ connect: { lookup: (_hostname, _options, callback) => callback(null, address.address, address.family) } });
  try {
    const result = await request(u, { method, headers, body, dispatcher, maxRedirections: 0, headersTimeout: 20000, bodyTimeout: 20000, signal: AbortSignal.timeout(30000) });
    const chunks = []; let size = 0;
    for await (const chunk of result.body) { size += chunk.length; if (size > 4 * 1024 * 1024) { result.body.destroy(); throw new Error('Remote response exceeds 4MB'); } chunks.push(chunk); }
    if(result.statusCode>=300&&result.statusCode<400)throw Object.assign(Error('WordPress redirect refused; use the canonical HTTPS URL'),{upstreamStatus:result.statusCode});
    const text = Buffer.concat(chunks).toString('utf8');
    let data; try { data = JSON.parse(text); } catch { throw new Error('WordPress returned a non-JSON response; check REST API and firewall settings'); }
    if (result.statusCode < 200 || result.statusCode >= 300) throw Object.assign(new Error(`WordPress HTTP ${result.statusCode}: ${String(data.message || data.code || 'Request failed').slice(0, 300)}`),{upstreamStatus:result.statusCode});
    return data;
  } finally { await dispatcher.close(); }
}
