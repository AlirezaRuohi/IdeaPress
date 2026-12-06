import {createServer} from 'node:http';
import {mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {loadStagingPlan} from './staging-plan.js';
const root=fileURLToPath(new URL('../',import.meta.url)),dir=resolve(root,'dist/staging-fixture');mkdirSync(dir,{recursive:true});
let regression=false;
const server=createServer((_req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html><head><title>Local staging fixture</title><style>*{box-sizing:border-box}body{margin:24px;font:16px sans-serif;color:#182523;background:${regression?'#ff1515':'#f8faf9'}}main{max-width:800px}button{padding:12px 20px;background:#fff;border:2px solid #333}button:hover{background:#c3f3dc}button:focus-visible{outline:4px solid #185fff;outline-offset:4px}</style></head><body><main><h1>IdeaPress staging fixture</h1><button>Review</button><p>Static public layout for regression testing.</p></main></body></html>`);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const config=resolve(dir,'fixture.json');writeFileSync(config,JSON.stringify({staging_origin:'http://127.0.0.1:'+server.address().port,production_origin:'https://example.invalid',pages:[{name:'local-fixture',path:'/',ready_selector:'main',hover_selector:'button',focus_selector:'button'}]}));
const plan=loadStagingPlan(config),snapshots=resolve(root,'test/staging/baselines',plan.sha256.slice(0,16));
const run=extra=>new Promise((resolveRun,reject)=>{const p=spawn(process.execPath,[resolve(root,'scripts/staging-test.js'),'--config',config,...extra],{cwd:root,stdio:'inherit',env:{...process.env,IDEAPRESS_STAGING_OUTPUT:resolve(dir,'results')}});p.once('error',reject);p.once('close',resolveRun);});
try{
 assert.equal(await run(['--baseline']),0,'Fixture baseline must render, including hover and keyboard focus');
 assert.equal(await run([]),0,'Unchanged fixture must compare successfully');
 regression=true;assert.notEqual(await run([]),0,'Changed pixels must fail comparison without automatically replacing the baseline');
 console.log('STAGING_FIXTURE_PASSED: three viewports, hover/focus snapshots and real regression rejection.');
}finally{await new Promise(r=>server.close(r));rmSync(snapshots,{recursive:true,force:true});}
