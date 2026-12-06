import {readFileSync,writeFileSync} from 'node:fs';
const path='cloudflare/wrangler.jsonc',config=JSON.parse(readFileSync(path,'utf8'));
if(!config.d1_databases?.some(db=>db.binding==='DB'&&db.database_id&&!db.database_id.includes('REPLACE_')))throw Error('Configure the existing DB binding first; do not create a replacement database.');
if(!config.browser)config.browser={binding:'BROWSER'};
config.queues??={};config.queues.producers??=[];config.queues.consumers??=[];
if(!config.queues.producers.some(p=>p.binding==='JOBS'))config.queues.producers.push({binding:'JOBS',queue:'ideapress-jobs'});
const queue=config.queues.producers.find(p=>p.binding==='JOBS').queue;
const consumer=config.queues.consumers.find(c=>c.queue===queue);if(consumer)Object.assign(consumer,{max_batch_size:1,max_batch_timeout:1,max_retries:0});else config.queues.consumers.push({queue,max_batch_size:1,max_batch_timeout:1,max_retries:0});
config.vars??={};config.vars.QUOTA_SHARE_PERCENT??='80';
const hostsIndex=process.argv.indexOf('--hosts');
if(hostsIndex!==-1){
 const hosts=(process.argv[hostsIndex+1]||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
 if(!hosts.length||hosts.some(host=>new URL('https://'+host).hostname!==host||/[/:?#@\s]/.test(host)))throw Error('--hosts requires comma-separated WordPress hostnames without protocol/path.');
 config.vars={...config.vars,WP_ALLOWED_HOSTS:hosts.join(',')};
}
writeFileSync(path,JSON.stringify(config,null,2)+'\n');
console.log('Existing DB, allowlist, variables and secrets preserved. Browser and background queue bindings configured with Free-plan resource budgets. cf:deploy provisions the queue, applies migrations and publishes; no plan changes.');
