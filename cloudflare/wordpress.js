import { Buffer } from 'node:buffer';
import { normalizeSite, publicIP } from '../server/urls.js';

export function validateWorkerSite(value,allowedHosts,{allowAnyHost=false}={}){
 if(!allowedHosts.length&&!allowAnyHost)throw Object.assign(new Error('Set WP_ALLOWED_HOSTS to your WordPress hostnames first.'),{status:409});
 const normalized=normalizeSite(value,allowedHosts),u=new URL(normalized),host=u.hostname.replace(/^\[|\]$/g,'');
 if(!host.includes('.')&&!host.includes(':')||/(^|\.)(local|localhost|test|internal|invalid)$/i.test(host)||((host.includes(':')||/^[\d.]+$/.test(host))&&!publicIP(host)))throw Object.assign(new Error('Public WordPress hostname required'),{status:400});
 return normalized;
}
export async function readBounded(response,limit=4*1024*1024){
 if(Number(response.headers.get('content-length'))>limit)throw new Error('Remote response exceeds size limit');
 const reader=response.body?.getReader();if(!reader)return '';let size=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new Error('Remote response exceeds size limit');}chunks.push(value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}return new TextDecoder().decode(bytes);
}
async function publicDNS(hostname,fetcher){
 const host=hostname.replace(/^\[|\]$/g,'');if(publicIP(host))return;
 // Workers fetch has no supported generic TLS/DNS pinning API. An explicit
 // owner-configured hostname allowlist is mandatory, in addition to these checks.
 const responses=await Promise.all(['A','AAAA'].map(async type=>{
  const u=new URL('https://cloudflare-dns.com/dns-query');u.searchParams.set('name',host);u.searchParams.set('type',type);
  const r=await fetcher(u,{headers:{accept:'application/dns-json'},redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(r.status>=300&&r.status<400)throw new Error('DNS validation redirects are refused');
  if(!r.ok)throw new Error('DNS validation failed');return JSON.parse(await readBounded(r,65536));
 }));
 if(responses.some(r=>r.Status!==0))throw new Error('DNS validation failed');
 const addresses=responses.flatMap(r=>(r.Answer||[]).filter(a=>a.type===1||a.type===28).map(a=>a.data));
 if(!addresses.length||addresses.some(ip=>!publicIP(ip)))throw new Error('Private or reserved network destination refused');
}
export function createWorkerWordPress(allowedHosts,fetcher=fetch,{allowAnyHost=false}={}){
 return async(site,route,method='GET',body)=>{
  const base=validateWorkerSite(site.url,allowedHosts,{allowAnyHost});
  if(!/^\/(wp\/v2|ideapress\/v1)\/[a-z0-9_/?=&%.,-]+$/i.test(route)||route.includes('..'))throw new Error('Invalid WordPress route');
  await publicDNS(new URL(base).hostname,fetcher);
  const r=await fetcher(base+'/wp-json'+route,{method,headers:{...(!site.publicOnly?{authorization:'Basic '+Buffer.from(site.username+':'+site.password).toString('base64')} : {}),accept:'application/json',...(body===undefined?{}:{'content-type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(30000)});
  if(r.status>=300&&r.status<400)throw Object.assign(new Error('WordPress redirects are refused; use the canonical HTTPS URL'),{upstreamStatus:r.status});
  const text=await readBounded(r);let data;try{data=JSON.parse(text);}catch{throw new Error('WordPress returned a non-JSON response; check the REST API/firewall');}
  if(!r.ok)throw Object.assign(new Error('WordPress HTTP '+r.status+': '+String(data.message||data.code||'Request failed').slice(0,300)),{upstreamStatus:r.status});return data;
 };
}
