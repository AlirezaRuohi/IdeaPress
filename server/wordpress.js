import { safeRequest } from './security.js';
export function createWordPress(request = safeRequest) {
  return async (site, route, method = 'GET', body) => {
    if (!/^\/(wp\/v2|ideapress\/v1)\/[a-z0-9_/?=&%.,-]+$/i.test(route) || route.includes('..')) throw new Error('Invalid WordPress route');
    const headers = { ...(!site.publicOnly?{authorization: `Basic ${Buffer.from(`${site.username}:${site.password}`).toString('base64')}`} : {}), accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    return request(`${site.url}/wp-json${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  };
}
