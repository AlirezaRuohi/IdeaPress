import contract from './catalog-contract.json' with {type:'json'};
import {digest} from './crypto.js';
import {pluginVersion} from './plugin-content.js';
export const release=pluginVersion;
export function canonical(value){if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));return value;}
export const hashContract=value=>digest(JSON.stringify(canonical(value)));
export const metadataFingerprint=tools=>hashContract([...tools.values()].map(t=>({name:t.name,description:t.description,readOnly:t.readOnly,appOnly:!!t.appOnly,fileParams:t.fileParams??null,input_fields:Object.keys(t.schema.shape)})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0));
export function catalogStatus(tools,a={}){
 const total=tools.size,hidden=[...tools.values()].filter(t=>t.appOnly).length,model=total-hidden;
 const audience=a.client_audience||(a.client_tool_count===total&&total!==model?'all':'model'),expected=audience==='all'?total:model;
 const valid=contract.release===release&&contract.metadata_fingerprint===metadataFingerprint(tools),hash=valid?contract[audience+'_hash']:null;
 const matches=a.client_catalog_hash===undefined?null:hash!==null&&a.client_catalog_hash===hash;
 return {server_version:release,tool_count:total,model_tool_count:model,app_only_tool_count:hidden,client_audience:audience,expected_client_tool_count:expected,catalog_hash:hash,catalog_hash_scope:'Full canonical tool schemas, descriptions, annotations and UI metadata for selected visibility; generated and checked before build/deploy',catalog_contract_valid:valid,native_media:{tool:'upload_media_file',bridge_min:'0.8.0',max_bytes:2097152,chunk_bytes:262144,inline_bytes:524288,featured_assignment:true},client_tool_count:a.client_tool_count,metadata_matches:matches,refresh_required:!valid||a.client_tool_count!==undefined&&a.client_tool_count!==expected||matches===false,notice:'App-only tools are intentionally hidden from the model. Compare the matching visibility count/hash; total count alone cannot validate cached schemas.'};
}
