import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerWordPress, validateWorkerSite, readBounded } from '../cloudflare/wordpress.js';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { resolve } from 'node:path';

test('Workers require a configured hostname allowlist and refuse private/local destinations',()=>{
 assert.throws(()=>validateWorkerSite('https://example.com',[]),/WP_ALLOWED_HOSTS/);
 assert.throws(()=>validateWorkerSite('https://other.example',['example.com']));
 for(const url of ['https://127.0.0.1','https://10.0.0.1','https://192.168.1.1','https://[fc00::1]','https://[::1]','https://[::ffff:127.0.0.1]','https://app.local','http://example.com','https://name:secret@example.com'])assert.throws(()=>validateWorkerSite(url,[new URL(url).hostname]));
 assert.equal(validateWorkerSite('https://example.com/blog/',['example.com']),'https://example.com/blog');
});
test('Workers validate A and AAAA results before adding WordPress credentials; redirects are not followed',async()=>{
 let outbound=0;const privateDNS=async()=>Response.json({Status:0,Answer:[{type:1,data:'127.0.0.1'}]});
 const site={url:'https://example.com',username:'owner',password:'application-pass'};
 const refused=createWorkerWordPress(['example.com'],async(url,options)=>{if(new URL(url).hostname==='cloudflare-dns.com')return privateDNS();outbound++;return Response.json({});});
 await assert.rejects(()=>refused(site,'/wp/v2/settings'),/Private or reserved/);assert.equal(outbound,0);
 const requests=[];const wp=createWorkerWordPress(['example.com'],async(url,options)=>{if(new URL(url).hostname==='cloudflare-dns.com')return Response.json({Status:0,Answer:[{type:1,data:'8.8.8.8'}]});requests.push(options);return new Response(null,{status:302,headers:{location:'http://127.0.0.1'}});});
 await assert.rejects(()=>wp(site,'/wp/v2/settings'),/redirects are refused/);assert.equal(requests.length,1);assert.equal(requests[0].redirect,'manual');assert.match(requests[0].headers.authorization,/^Basic /);
});
test('Workers bound both announced and streamed response bodies',async()=>{
 await assert.rejects(()=>readBounded(new Response('abc',{headers:{'content-length':'100'}}),4),/size limit/);
 await assert.rejects(()=>readBounded(new Response('abcdef'),4),/size limit/);
 assert.equal(await readBounded(new Response('سلام')), 'سلام');
});

test('real Workers fetch accepts DNS requests and refuses DNS redirects before WordPress credentials',async()=>{
 const fixture=`import {createWorkerWordPress} from ${JSON.stringify(resolve('cloudflare/wordpress.js'))};
 export default {async fetch(){try {
  const wp=createWorkerWordPress(['example.com']);
  return Response.json(await wp({url:'https://example.com',username:'owner',password:'fixture-password'},'/wp/v2/users/me'));
 } catch(e) {return Response.json({error:e.message},{status:502});}}};`;
 const bundled=await build({stdin:{contents:fixture,resolveDir:process.cwd(),sourcefile:'network-fixture.js'},bundle:true,format:'esm',platform:'browser',external:['node:*'],write:false});
 let dnsRedirect=false;const calls=[];
 const mf=new Miniflare({modules:true,script:bundled.outputFiles[0].text,compatibilityDate:'2026-07-01',compatibilityFlags:['nodejs_compat'],outboundService:async request=>{
  const url=new URL(request.url);calls.push({hostname:url.hostname,path:url.pathname,type:url.searchParams.get('type'),authorization:request.headers.get('authorization')});
  if(url.hostname==='cloudflare-dns.com')return dnsRedirect?new Response(null,{status:302,headers:{location:'https://redirect.example/dns'}}):Response.json({Status:0,Answer:url.searchParams.get('type')==='A'?[{type:1,data:'8.8.8.8'}]:[]});
  if(url.hostname==='example.com')return Response.json({id:1});
  throw new Error('Unexpected outbound destination');
 }});
 try{
  const ok=await mf.dispatchFetch('https://worker.example');assert.equal(ok.status,200,await ok.clone().text());assert.deepEqual(await ok.json(),{id:1});
  assert.deepEqual(calls.filter(c=>c.hostname==='cloudflare-dns.com').map(c=>c.type).sort(),['A','AAAA']);
  assert(calls.filter(c=>c.hostname==='cloudflare-dns.com').every(c=>c.authorization===null));
  assert.match(calls.find(c=>c.hostname==='example.com').authorization,/^Basic /);
  calls.length=0;dnsRedirect=true;
  const rejected=await mf.dispatchFetch('https://worker.example');assert.equal(rejected.status,502);assert.match((await rejected.json()).error,/DNS validation redirects are refused/);
  assert(calls.length>0);assert(calls.every(c=>c.hostname==='cloudflare-dns.com'&&c.authorization===null));
 }finally{await mf.dispose();}
});
