import {z} from 'zod';
import {digest} from './crypto.js';
export const policyInput=z.object({actor:z.string().min(1).max(300).refine(s=>s==='owner'||s==='mcp/static-token'||/^mcp\/[^/\s]+$/.test(s)),mode:z.enum(['strict','balanced']),inline_enabled:z.boolean()}).strict();
const executableText=value=>typeof value==='string'&&/<(?:script|iframe|object|embed)\b|javascript\s*:|\bon[a-z]+\s*=|\[[a-z_][\w-]*(?:\s|\])/i.test(value);
function executableTree(value){if(typeof value==='string')return executableText(value);if(Array.isArray(value))return value.some(executableTree);if(value&&typeof value==='object')return ['html','shortcode'].includes(value.widgetType)||Object.entries(value).some(([key,v])=>/(?:^|_)(?:html|shortcode|custom_js|code)(?:$|_)/i.test(key)&&typeof v==='string'||executableTree(v));return false;}
function scopedContentSafe(n,a,before){
 if(n==='save_content'){for(const [key,value] of Object.entries(a.fields))if(['title','content','excerpt'].includes(key)&&(executableText(value)||executableText(before?.[key]?.raw??before?.[key])))return false;return true;}
 if(n==='patch_content'){const next={title:before?.title??'',content:before?.content??'',excerpt:before?.excerpt??''};for(const e of a.edits){const prior=next[e.field];if(executableText(prior))return false;next[e.field]=prior.replace(e.old_text,e.new_text);if(executableText(next[e.field]))return false;}return true;}return true;
}

export function approvalClass(tool,a,before){
 if(tool.requiresBackup||tool.name==='publish_theme')return {low:false,scope:null};
 const n=tool.name;
 const draft=s=>['draft','pending'].includes(s);
 const low=['create_draft','create_classic_theme','write_file','edit_file'].includes(n)?true:n==='save_content'?(a.id?draft(before?.status)&&draft(a.fields.status??before.status):draft(a.fields.status??'draft')):
 n==='patch_content'?draft(before?.status):
 n==='restore_snippet'?before?.active===false:
 n==='save_snippet'?(!a.id||before?.active===false):
 n==='deactivate_snippet'?true:n==='deactivate_wpcode'?before?.created_by_ideapress===true:
 n==='save_wpcode'?(!a.id||before?.active===false&&before?.created_by_ideapress===true&&before?.code_type===a.type):
 n==='update_media'||n==='moderate_comment'&&['hold','approved'].includes(a.status)||n==='save_term'&&!a.id;
 // Session permission cannot publish, change status, execute code, modify files,
 // generic REST/CLI, settings, installations, deletions or unknown abilities.
 let scope=null;
 if(n==='patch_content'&&a.id&&before?.status&&scopedContentSafe(n,a,before))scope=digest(JSON.stringify([n,a.id,before.status]));
 if(n==='save_content'&&a.id&&before?.status&&scopedContentSafe(n,a,before)&&(a.fields.status??before.status)===before.status)scope=digest(JSON.stringify([n,a.type,a.id,before.status]));
 if(n==='patch_elementor'&&a.id&&!executableTree(a.operations)&&!executableTree(before?.elements))scope=digest(JSON.stringify([n,a.id]));
 return {low:!!low,scope};
}
export const operationDigest=op=>digest(JSON.stringify([op.id,op.site_id,op.tool,op.args,op.before_hash]));
