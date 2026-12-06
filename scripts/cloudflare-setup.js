import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const destination='cloudflare/wrangler.jsonc';
if(!existsSync(destination))writeFileSync(destination,readFileSync('cloudflare/wrangler.example.jsonc'),{flag:'wx'});
const secretsPath='cloudflare/.secrets.json',devPath='cloudflare/.dev.vars';
let secrets;
if(existsSync(secretsPath))secrets=JSON.parse(readFileSync(secretsPath,'utf8'));
else{
 if(existsSync(devPath))throw new Error('Existing .dev.vars preserved. Create .secrets.json from those same values privately; setup will not replace them.');
 secrets={ADMIN_PASSWORD:randomBytes(32).toString('base64url'),ENCRYPTION_KEY:randomBytes(32).toString('hex'),MCP_TOKEN:randomBytes(32).toString('base64url')};
 writeFileSync(secretsPath,JSON.stringify(secrets,null,2)+'\n',{flag:'wx',mode:0o600});
}
if(!existsSync(devPath))writeFileSync(devPath,Object.entries(secrets).map(([k,v])=>`${k}=${v}`).join('\n')+'\n',{flag:'wx',mode:0o600});
console.log('Cloudflare config is ready. Set its real D1 database_id and WP_ALLOWED_HOSTS. Private secrets are in cloudflare/.secrets.json; they were not printed. Existing files were preserved.');
