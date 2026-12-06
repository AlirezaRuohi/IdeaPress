import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {z} from 'zod';

const selector=z.string().min(1).max(300);
const schema=z.object({
 staging_origin:z.string().url(),production_origin:z.string().url(),
 pages:z.array(z.object({name:z.string().regex(/^[a-z0-9-]{1,40}$/),path:z.string().min(1).max(1000),ready_selector:selector.default('body'),hover_selector:selector.optional(),focus_selector:selector.optional(),alignments:z.array(z.object({first:selector,second:selector,edge:z.enum(['left','right','top','bottom']),tolerance:z.number().min(0).max(8).default(2)}).strict()).max(5).default([])}).strict()).min(1).max(10),
 max_diff_pixel_ratio:z.number().min(0).max(0.05).default(0.001),max_cls:z.number().min(0).max(0.25).default(0.1)
}).strict();
export const stagingViewports={desktop:{width:1366,height:900},tablet:{width:768,height:1024},mobile:{width:390,height:844}};
function origin(value){const u=new URL(value);if(u.username||u.password||u.pathname!=='/'||u.search||u.hash||!(u.protocol==='https:'||u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname)))throw Error('Use an HTTPS origin without credentials or a path; HTTP is only for loopback fixtures.');return u.origin;}
export function stagingPageUrl(base,path){
 if(!path.startsWith('/')||path.startsWith('//')||path.includes('\\'))throw Error('Use a public relative staging path');const u=new URL(path,base),decoded=decodeURIComponent(u.pathname);
 if(u.origin!==base||u.hash||/[\x00-\x20]/.test(path)||/wp-admin|wp-login|wp-json|xmlrpc|\.\./i.test(decoded))throw Error('Only public staging pages can be tested');
 for(const key of u.searchParams.keys())if(/token|password|nonce|preview|secret|auth|action|add.to.cart|remove.item/i.test(key))throw Error('Do not put credentials or state-changing actions in test URLs');return u.href;
}
export function parseStagingPlan(input){
 const plan=schema.parse(input);plan.staging_origin=origin(plan.staging_origin);plan.production_origin=origin(plan.production_origin);
 if(plan.staging_origin===plan.production_origin)throw Error('Staging and production origins must be different.');
 if(new Set(plan.pages.map(p=>p.name)).size!==plan.pages.length)throw Error('Page names must be unique.');
 plan.pages=plan.pages.map(p=>({...p,url:stagingPageUrl(plan.staging_origin,p.path)}));
 return {...plan,sha256:createHash('sha256').update(JSON.stringify(plan)).digest('hex')};
}
export const loadStagingPlan=path=>parseStagingPlan(JSON.parse(readFileSync(path,'utf8')));
