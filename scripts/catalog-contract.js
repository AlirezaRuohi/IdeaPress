import {z} from 'zod';
import {readFileSync,writeFileSync} from 'node:fs';
import {createTools} from '../server/tools.js';
import {canonical,hashContract,metadataFingerprint,release} from '../server/catalog.js';
import {mcpToolConfig} from '../server/mcp.js';
export function buildContract(tools){
 const all=[...tools.values()].map(t=>{const {inputSchema,...rest}=mcpToolConfig(t);return {name:t.name,...rest,inputSchema:z.toJSONSchema(t.schema,{target:'draft-7'})};}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
 const visible=all.filter(t=>!tools.get(t.name).appOnly);
 return canonical({release,metadata_fingerprint:metadataFingerprint(tools),all_hash:hashContract({release,tools:all}),model_hash:hashContract({release,tools:visible}),tool_counts:{all:all.length,model:visible.length,app_only:all.length-visible.length}});
}
if(process.argv[1]&&new URL(import.meta.url).pathname===process.argv[1]){
 const output=JSON.stringify(buildContract(createTools({},()=>{},'').tools),null,2)+'\n',path=new URL('../server/catalog-contract.json',import.meta.url);
 if(process.argv.includes('--check')){if(readFileSync(path,'utf8')!==output)throw Error('Catalog schema/release contract is stale. Run npm run catalog:update and commit the updated contract.');console.log('Full schema/visibility catalog contract verified.');}else {writeFileSync(path,output);console.log('Catalog contract generated.');}
}
