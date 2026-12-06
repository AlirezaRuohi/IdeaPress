import {digest} from './crypto.js';
export function boundedDiff(before,after,maxLines=80){
 const left=String(before??''),right=String(after??''),a=left.split('\n'),b=right.split('\n');let prefix=0,suffix=0;
 while(prefix<Math.min(a.length,b.length)&&a[prefix]===b[prefix])prefix++;
 while(suffix<Math.min(a.length-prefix,b.length-prefix)&&a[a.length-1-suffix]===b[b.length-1-suffix])suffix++;
 if(left===right)return {changed:false,before_sha256:digest(left),after_sha256:digest(right),lines:[],truncated:false};
 const removed=a.slice(prefix,a.length-suffix),added=b.slice(prefix,b.length-suffix),limit=Math.floor(maxLines/2);
 return {changed:true,before_sha256:digest(left),after_sha256:digest(right),start_line:prefix+1,removed_lines:removed.length,added_lines:added.length,lines:[...a.slice(Math.max(0,prefix-2),prefix).map(s=>' '+s),...removed.slice(0,limit).map(s=>'-'+s),...added.slice(0,limit).map(s=>'+'+s),...a.slice(a.length-suffix,a.length-suffix+2).map(s=>' '+s)].map(s=>s.slice(0,3000)),truncated:removed.length>limit||added.length>limit||[...removed,...added].some(s=>s.length>3000)};
}
export function reviewSummary(op,before){
 const a=op.args,code=['deploy_snippet','activate_snippet','activate_wpcode','wp_cli','wp_api_write','write_rest_api','run_ability'].includes(op.tool),destructive=/^(delete_|trash_|disconnect_)/.test(op.tool),publish=op.tool==='publish_theme'||a.fields?.status==='publish';
 let left=before?.code??before?.file?.content??before?.content?.raw??before?.content??JSON.stringify(before,null,2),right=a.code??a.content??a.fields?.content??JSON.stringify(a,null,2),kind='proposed_arguments';
 if(a.code!==undefined||a.content!==undefined||a.fields?.content!==undefined)kind='exact_text';
 if(op.tool==='patch_content'&&before){const fields={title:before.title,content:before.content,excerpt:before.excerpt},next={...fields};let valid=true;for(const e of a.edits){const text=next[e.field],parts=typeof text==='string'?text.split(e.old_text):[];if(parts.length!==2){valid=false;break;}next[e.field]=parts[0]+e.new_text+parts[1];}if(valid){left=JSON.stringify(fields,null,2);right=JSON.stringify(next,null,2);kind='exact_text';}}
 return {risk:code||publish?'critical':destructive?'high':'moderate',risk_reason:code?'Executable code or privileged API changes':publish?'Publishes or changes live presentation':destructive?'Removes or disconnects a resource':'Bounded content/staged change; inspect the exact target',target:{site_id:op.site_id,...(a.id?{id:a.id}:{}),...(a.path?{path:a.path}:{}),...(a.type?{type:a.type}:{}),...(a.operation?{operation:a.operation}:{})},payload_sha256:digest(JSON.stringify([op.id,op.site_id,op.tool,op.args,op.before_hash])),before_hash:op.before_hash,review_hash:a.review_hash??null,request_id:a.request_id??null,continuation:op.tool==='deploy_snippet'?{cache_actions:a.cache_actions,health_path:a.health_path,health_contains:a.health_contains,rollback_on_failure:true}:null,backup_kind:'Owner attestation of current full backup; operation snapshots are not a full-site backup',diff_kind:kind,diff:boundedDiff(left,right)};
}
