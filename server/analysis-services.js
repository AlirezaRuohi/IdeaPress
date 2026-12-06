import {layoutProbe} from './layout-probe.js';
import {digest} from './crypto.js';
import { normalizeSite } from './urls.js';
const unavailable=message=>Object.assign(new Error(message),{status:503});
async function limited(response,limit=12*1024*1024){
 const reader=response.body?.getReader();if(!reader)return '';const parts=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('Analysis response exceeds size limit');}parts.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let i=0;for(const part of parts){bytes.set(part,i);i+=part.length;}return new TextDecoder().decode(bytes);
}
export function analysisUrl(site,path='/'){
 const base=new URL(normalizeSite(site.url));if(!path.startsWith('/')||path.startsWith('//')||path.includes('\\'))throw Error('Use a relative public page path');
 const url=new URL(path,base);if(url.origin!==base.origin||url.username||url.password||url.hash)throw Error('Analysis is restricted to the connected site');
 for(const key of url.searchParams.keys())if(/token|password|nonce|preview|secret|auth/i.test(key))throw Error('Only public page URLs may be sent for external analysis');
 return url.href;
}
export function createAnalysisServices({pagespeedKey='',browserBinding,cloudflareAccountId='',browserToken='',fetcher=fetch,quota}={}){
 return {
  status:()=>({pagespeed:true,pagespeed_key_configured:!!pagespeedKey,pagespeed_readiness:pagespeedKey?'key_configured_not_live_verified':'shared_anonymous_quota_not_guaranteed',pagespeed_setup:'Set PAGESPEED_API_KEY as a private server/Worker secret if Google returns 429/403. Google quota is independent of Cloudflare; no score is available until an audit actually succeeds.',rendered_dom:!!browserBinding?.quickAction||!!(cloudflareAccountId&&browserToken),browser_setup:'Add browser: {binding: "BROWSER"} to Wrangler, or configure BROWSER_ACCOUNT_ID and BROWSER_API_TOKEN for Node.js. Browser usage quotas apply.'}),
  async responsive(site,args){
   const sizes={desktop:{width:1366,height:900},tablet:{width:768,height:1024},mobile:{width:390,height:844}},viewport=sizes[args.viewport];
   if(!viewport)throw Error('Unknown viewport');const target=analysisUrl(site,args.path);
   if(!browserBinding?.quickAction&&(!/^[a-f0-9]{32}$/i.test(cloudflareAccountId)||!browserToken))throw unavailable('Responsive diagnostics require a configured Browser Run provider.');
   const action=args.include_screenshot?'snapshot':'content',body={url:target,viewport,gotoOptions:{waitUntil:'networkidle2',timeout:30000},addScriptTag:[{content:layoutProbe}],waitForSelector:{selector:'#ideapress-layout-report',timeout:5000},rejectResourceTypes:['media'],...(args.include_screenshot?{formats:['content','screenshot'],screenshotOptions:{type:'png',fullPage:false}}:{})};
   const ticket=await quota?.browser();let response;
   if(browserBinding?.quickAction)response=await browserBinding.quickAction(action,body);
   else response=await fetcher('https://api.cloudflare.com/client/v4/accounts/'+cloudflareAccountId+'/browser-run/'+action,{method:'POST',headers:{authorization:'Bearer '+browserToken,'content-type':'application/json'},body:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(60000)});
   let data=response;if(response instanceof Response){const used=response.headers.get('x-browser-ms-used');if(ticket&&used!==null)await quota.settleBrowser(ticket,Number(used));if(!response.ok)throw unavailable('Browser Run returned HTTP '+response.status);const text=await limited(response,8*1024*1024);try{data=JSON.parse(text);}catch{data=text;}}
   if(data?.success===false)throw Error('Browser Run did not complete the responsive probe');const payload=data?.result??data,html=typeof payload==='string'?payload:payload?.content;
   if(typeof html!=='string')throw Error('Responsive probe returned no HTML');const match=html.match(/<script\b[^>]*id=["']ideapress-layout-report["'][^>]*>([\s\S]*?)<\/script>/i);if(!match)throw Error('Browser did not execute the responsive probe; no metrics were fabricated');const diagnostics=JSON.parse(match[1]);
   if(typeof diagnostics.horizontal_overflow!=='boolean'||!diagnostics.viewport||diagnostics.viewport.width!==viewport.width||diagnostics.viewport.height!==viewport.height)throw Error('Invalid or wrong-viewport responsive diagnostics');
   const screenshot=args.include_screenshot&&typeof payload.screenshot==='string'?payload.screenshot:null;
   if(screenshot&&(!/^iVBOR[A-Za-z0-9+/=\r\n]+$/.test(screenshot)||screenshot.length>4*1024*1024))throw Error('Screenshot is invalid or too large');
   if(args.include_screenshot&&!screenshot)throw Error('Browser Run did not return the requested screenshot');
   if(screenshot){const image=Buffer.from(screenshot,'base64');if(image.length<33||!image.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||image.toString('ascii',12,16)!=='IHDR'||image.readUInt32BE(16)!==viewport.width||image.readUInt32BE(20)!==viewport.height)throw Error('Screenshot header or viewport dimensions are invalid');}
   return {provider:'Cloudflare Browser Run',url:target,viewport:args.viewport,diagnostics,screenshot_sha256:screenshot?digest(Buffer.from(screenshot,'base64')):null,screenshot,visual_regression:'A screenshot alone is not a baseline comparison; no automatic publish decision is made.'};
  },
  async audit(site,args){
   const target=analysisUrl(site,args.path),u=new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');u.searchParams.set('url',target);u.searchParams.set('strategy',args.strategy);for(const category of args.categories)u.searchParams.append('category',category);if(pagespeedKey)u.searchParams.set('key',pagespeedKey);
   const r=await fetcher(u,{headers:{accept:'application/json','user-agent':'IdeaPress/0.5'},redirect:'manual',signal:AbortSignal.timeout(90000)});
   if(!r.ok)throw unavailable('PageSpeed provider returned HTTP '+r.status+'. '+(pagespeedKey?'Check the configured Google project API key, API enablement and provider quota.':'Configure a private PAGESPEED_API_KEY; anonymous/shared Google quota may be exhausted. This is independent of the Cloudflare budget.'));
   const data=JSON.parse(await limited(r)),lhr=data.lighthouseResult;if(!lhr||lhr.runtimeError)throw Error('Lighthouse did not complete: '+(lhr?.runtimeError?.code||'missing result'));
   const categories=Object.fromEntries(Object.entries(lhr.categories||{}).map(([k,v])=>[k,{title:v.title,score:v.score===null?null:Math.round(v.score*100)}]));
   const audits=Object.values(lhr.audits||{}),metrics={};for(const key of ['first-contentful-paint','largest-contentful-paint','total-blocking-time','cumulative-layout-shift','speed-index','interactive'])if(lhr.audits?.[key])metrics[key]={value:lhr.audits[key].numericValue,unit:lhr.audits[key].numericUnit,display:lhr.audits[key].displayValue};
   return {provider:'Google PageSpeed Insights / Lighthouse',requested_url:target,final_url:lhr.finalDisplayedUrl||lhr.finalUrl,fetch_time:lhr.fetchTime,strategy:args.strategy,categories,metrics,field_data:data.loadingExperience||null,warnings:lhr.runWarnings||[],issues:audits.filter(a=>typeof a.score==='number'&&a.score<1).sort((a,b)=>a.score-b.score).slice(0,40).map(a=>({id:a.id,title:a.title,description:a.description,score:a.score,display:a.displayValue,details:a.details?JSON.stringify(a.details).slice(0,5000):undefined}))};
  },
  async render(site,args){
   const target=analysisUrl(site,args.path),action=args.selector?'scrape':'content',body={url:target,gotoOptions:{waitUntil:'networkidle2',timeout:30000},viewport:{width:args.width,height:args.height},rejectResourceTypes:['media'],...(args.selector?{elements:[{selector:args.selector}]}:{})};let result;
   if(!browserBinding?.quickAction&&(!/^[a-f0-9]{32}$/i.test(cloudflareAccountId)||!browserToken))throw unavailable('Rendered DOM needs a Cloudflare BROWSER binding or BROWSER_ACCOUNT_ID and BROWSER_API_TOKEN.');
   const ticket=await quota?.browser();
   const settle=async r=>{const used=r.headers.get('x-browser-ms-used');if(ticket&&used!==null)await quota.settleBrowser(ticket,Number(used));};
   if(browserBinding?.quickAction){
    const r=await browserBinding.quickAction(action,body);if(r instanceof Response){await settle(r);if(!r.ok)throw unavailable('Browser Run returned HTTP '+r.status);const text=await limited(r,4*1024*1024);try{result=JSON.parse(text);}catch{result=text;}}else result=r;
   }else{
    if(!/^[a-f0-9]{32}$/i.test(cloudflareAccountId)||!browserToken)throw unavailable('Rendered DOM needs a Cloudflare BROWSER binding or BROWSER_ACCOUNT_ID and BROWSER_API_TOKEN.');
    const r=await fetcher('https://api.cloudflare.com/client/v4/accounts/'+cloudflareAccountId+'/browser-run/'+action,{method:'POST',headers:{authorization:'Bearer '+browserToken,'content-type':'application/json'},body:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(60000)});
    await settle(r);if(!r.ok)throw unavailable('Browser Run returned HTTP '+r.status+'. Check provider access and quota.');result=JSON.parse(await limited(r,4*1024*1024));
   }
   if(args.selector){if(result?.success===false)throw Error('Browser Run scrape failed');const groups=Array.isArray(result)?result:result?.result;if(!Array.isArray(groups))throw Error('Browser Run returned no selector results');let remaining=args.max_characters;const matches=(groups.find(g=>g.selector===args.selector)?.results||[]).slice(0,50).map(m=>{const html=String(m.html||'').slice(0,remaining);remaining-=html.length;const text=String(m.text||'').slice(0,remaining);remaining-=text.length;return {html,text,attributes:m.attributes,bounds:{x:m.left,y:m.top,width:m.width,height:m.height}};});return {provider:'Cloudflare Browser Run',url:target,selector:args.selector,javascript_executed:true,matches,truncated:remaining===0||(groups[0]?.results?.length||0)>50};}
   if(result?.success===false)throw Error('Browser Run could not render the public page');const html=typeof result==='string'?result:result?.result;if(typeof html!=='string')throw Error('Browser Run returned no rendered HTML');
   return {provider:'Cloudflare Browser Run',url:target,viewport:{width:args.width,height:args.height},javascript_executed:true,html:html.slice(0,args.max_characters),truncated:html.length>args.max_characters,characters:html.length};
  }
 };
}
