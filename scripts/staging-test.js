import {spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadStagingPlan,stagingViewports} from './staging-plan.js';

const args=process.argv.slice(2);let file,baseline=false,list=false;
for(let i=0;i<args.length;i++){
 if(args[i]==='--config'&&args[i+1])file=args[++i];
 else if(args[i]==='--baseline')baseline=true;
 else if(args[i]==='--list')list=true;
 else throw Error('Usage: npm run test:staging -- --config staging.json [--list | --baseline]');
}
if(!file||baseline&&list)throw Error('Provide a staging config and select at most one mode.');
const plan=loadStagingPlan(resolve(file));
if(list){console.log(JSON.stringify({status:'plan_only_not_tested',plan,viewports:stagingViewports},null,2));}
else{
 const root=fileURLToPath(new URL('../',import.meta.url)),output=resolve(process.env.IDEAPRESS_STAGING_OUTPUT||resolve(root,'dist/staging'));mkdirSync(output,{recursive:true});
 const started=new Date().toISOString();let child;
 try{
  child=spawnSync(process.execPath,[fileURLToPath(new URL('../node_modules/playwright/cli.js',import.meta.url)),'test','--config',resolve(root,'playwright.staging.config.js')],{cwd:root,stdio:'inherit',env:{...process.env,IDEAPRESS_STAGING_CONFIG:resolve(file),IDEAPRESS_STAGING_BASELINE:baseline?'1':'0'}});
  if(child.error)throw child.error;
 }finally{
  const report={status:child?.status===0?(baseline?'baseline_generated_requires_owner_review':'passed'):'failed',started,finished:new Date().toISOString(),plan_sha256:plan.sha256,staging_origin:plan.staging_origin,production_origin:plan.production_origin,mode:baseline?'baseline':'compare',declared_production_origin_blocked:true,coverage:'Configured public paths and viewports only. No production publish gate, full accessibility verdict or CPU/RAM benchmark is implied.'};
  writeFileSync(resolve(output,'run.json'),JSON.stringify(report,null,2)+'\n');
 }
 process.exitCode=child?.status===0?0:1;
}
