import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const config='cloudflare/wrangler.jsonc';
if(!existsSync(config))throw new Error('Run npm run cf:init first.');
const parsed=JSON.parse(readFileSync(config,'utf8'));
const db=parsed.d1_databases?.find(x=>x.binding==='DB');
if(!db?.database_id||db.database_id.includes('REPLACE_'))throw new Error('Set the real D1 database_id in cloudflare/wrangler.jsonc first.');
if(!parsed.vars?.WP_ALLOWED_HOSTS?.trim())throw new Error('Set WP_ALLOWED_HOSTS to your WordPress hostnames first.');
// Invoked only by the owner's explicit cf:deploy command. No plan changes.
const deploy=['deploy','--config',config];
if(existsSync('cloudflare/.secrets.json'))deploy.push('--secrets-file','cloudflare/.secrets.json');
for(const producer of parsed.queues?.producers||[]){if(producer.binding!=='JOBS')continue;const run=args=>spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js',...args],{stdio:'inherit'});const info=run(['queues','info',producer.queue,'--config',config]);if(info.status!==0){const created=run(['queues','create',producer.queue,'--config',config]);if(created.status!==0)process.exit(created.status||1);}}
for(const args of [['d1','migrations','apply','DB','--remote','--config',config],deploy]){
 const result=spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js',...args],{stdio:'inherit'});
 if(result.error)throw result.error;if(result.status!==0)process.exit(result.status||1);
}
