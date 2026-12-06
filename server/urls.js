import ipaddr from 'ipaddr.js';
export function publicIP(value) {
  try { let ip = ipaddr.parse(value); if (ip.kind() === 'ipv6' && ip.isIPv4MappedAddress()) ip = ip.toIPv4Address(); return ip.range() === 'unicast'; } catch { return false; }
}
export function normalizeSite(value, allowedHosts = []) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || (url.port && url.port !== '443')) throw new Error('Use a public HTTPS WordPress URL without credentials or query');
  if (allowedHosts.length && !allowedHosts.includes(url.hostname)) throw new Error('Site hostname is not in WP_ALLOWED_HOSTS');
  url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString().replace(/\/$/, '');
}
