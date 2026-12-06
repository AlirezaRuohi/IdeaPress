import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

test('Cloudflare setup generates private secrets once and deployment refuses an unconfigured database',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ideapress-setup-'));
 try{
  mkdirSync(join(dir,'cloudflare'));copyFileSync('cloudflare/wrangler.example.jsonc',join(dir,'cloudflare/wrangler.example.jsonc'));
  const script=resolve('scripts/cloudflare-setup.js');execFileSync(process.execPath,[script],{cwd:dir});
  const path=join(dir,'cloudflare/.secrets.json'),before=readFileSync(path,'utf8'),secret=JSON.parse(before);assert.equal(secret.ENCRYPTION_KEY.length,64);assert(secret.ADMIN_PASSWORD.length>=32);if(process.platform!=='win32')assert.equal(statSync(path).mode&0o777,0o600);
  execFileSync(process.execPath,[script],{cwd:dir});assert.equal(readFileSync(path,'utf8'),before);
  const deploy=spawnSync(process.execPath,[resolve('scripts/cloudflare-deploy.js')],{cwd:dir,encoding:'utf8'});assert.notEqual(deploy.status,0);assert.match(deploy.stderr,/real D1 database_id/);
  const configPath=join(dir,'cloudflare/wrangler.jsonc'),config=JSON.parse(readFileSync(configPath));config.d1_databases[0].database_id='00000000-0000-4000-8000-000000000001';config.vars={WP_ALLOWED_HOSTS:'old.example',PUBLIC_URL:'https://owner.example'};delete config.browser;writeFileSync(configPath,JSON.stringify(config));
  execFileSync(process.execPath,[resolve('scripts/cloudflare-upgrade.js'),'--hosts','site.example,www.site.example'],{cwd:dir});
  const updated=JSON.parse(readFileSync(configPath));assert.equal(updated.d1_databases[0].database_id,config.d1_databases[0].database_id);assert.equal(updated.vars.PUBLIC_URL,config.vars.PUBLIC_URL);assert.equal(updated.vars.WP_ALLOWED_HOSTS,'site.example,www.site.example');assert.equal(updated.browser.binding,'BROWSER');assert.equal(readFileSync(path,'utf8'),before);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
