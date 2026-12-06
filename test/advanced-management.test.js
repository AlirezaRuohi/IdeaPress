import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStore} from '../server/store.js';
import {createTools} from '../server/tools.js';
import {createAnalysisServices,analysisUrl} from '../server/analysis-services.js';
const fixture=()=>{const dir=mkdtempSync(join(tmpdir(),'ideapress-advanced-')),store=createStore(dir,'f'.repeat(64));const site=store.addSite({name:'Site',url:'https://example.com',username:'owner',password:'private-password'});return {store,site,close(){store.close();rmSync(dir,{recursive:true,force:true});}};};
test('Elementor uses its own tree, refuses stale proposals, and all new mutation routes wait for owner approval',async()=>{
 const f=fixture();let hash='a'.repeat(64);const writes=[];const engine=createTools(f.store,async(_s,route,method='GET',body)=>{if(method==='GET')return {post_id:1,elements:[],settings:{},hash};writes.push({route,body});return {saved:true};},'https://owner.example');
 try{
  const tree=await engine.call('get_elementor',{site_id:f.site,id:1});const edit=await engine.call('patch_elementor',{site_id:f.site,id:1,base_hash:tree.hash,operations:[{action:'settings',id:'hero',settings:{title:'New title',title_mobile:'Mobile title'}}]});assert.equal(writes.length,0);
  hash='b'.repeat(64);await assert.rejects(()=>engine.approve(edit.operation_id),/changed since/);assert.equal(writes.length,0);
  for(const [name,args] of [['patch_elementor',{id:1,base_hash:hash,operations:[{action:'remove',id:'hero'}]}],['write_rest_api',{route:'/wc/v3/products/1',method:'PATCH',params:{name:'New'}}],['maintenance',{action:'clear_elementor_css'}],['run_ability',{name:'demo/write',input:{value:1}}]]){
   const before=writes.length,p=await engine.call(name,{site_id:f.site,...args});assert.equal(writes.length,before);assert.equal(f.store.operation(p.operation_id).status,'pending');await engine.approve(p.operation_id);assert.equal(writes.length,before+1);
  }
  const command=await engine.call('wp_cli',{site_id:f.site,args:['option','get','blogname']});await assert.rejects(()=>engine.approve(command.operation_id),/backup/);assert.equal(f.store.operation(command.operation_id).status,'pending');await engine.approve(command.operation_id,true);assert.equal(writes.at(-1).body.backup_confirmed,true);
  await assert.rejects(()=>engine.call('read_rest_api',{site_id:f.site,route:'https://attacker.example'}));await assert.rejects(()=>engine.call('read_rest_api',{site_id:f.site,route:'/ideapress/v1/rest'}));
 }finally{f.close();}
});
test('fleet plans are atomic, independently executable, durable and report partial failures without replay',async()=>{
 const f=fixture();const other=f.store.addSite({name:'Other',url:'https://other.example',username:'owner',password:'secret'});let failOther=true;const writes=[];
 const wp=async(s,route,method='GET')=>{if(method==='GET')return {wordpress:'6.9',plugins:[{id:'test/test.php',version:'1.0',active:true,update_version:writes.length?null:'2.0'}],themes:[],core_updates:[]};writes.push(s.id);if(s.id===other&&failOther)throw Error('connection reset');return {updated:true};};const engine=createTools(f.store,wp,'https://owner.example');
 try{
  const targets=[f.site,other].map(site_id=>({site_id,kind:'plugin',item:'test/test.php',target_version:'2.0'}));
  await assert.rejects(()=>engine.call('fleet_updates',{targets:[targets[0],targets[0]]}),/Duplicate/);assert.equal(f.store.operations().length,0);
  await assert.rejects(()=>engine.call('fleet_updates',{targets:[targets[0],{...targets[1],site_id:'00000000-0000-4000-8000-000000000000'}]}));assert.equal(f.store.operations().length,0);
  const plan=await engine.call('fleet_updates',{targets});assert.equal(plan.operation_ids.length,2);assert.equal(writes.length,0);
  await assert.rejects(()=>engine.approve(plan.operation_ids[0]),/backup/);await engine.approve(plan.operation_ids[0],true);await assert.rejects(()=>engine.approve(plan.operation_ids[1],true),/connection reset/);
  const result=await engine.call('fleet_status',{job_id:plan.job_id});assert.equal(result.status,'partial_failure');assert.deepEqual(result.operations.map(o=>o.status),['succeeded','failed']);
  failOther=false;await assert.rejects(()=>engine.approve(plan.operation_ids[0],true),/already handled/i);await assert.rejects(()=>engine.approve(plan.operation_ids[1],true),/already handled/i);assert.equal(writes.length,2);assert.equal(f.store.fleets()[0].id,plan.job_id);
  const before=f.store.operations().length;assert.throws(()=>f.store.proposeFleet([{site:'missing-site',tool:'manage_extension',args:{},beforeHash:null,before:null}]));assert.equal(f.store.operations().length,before);assert.equal(f.store.fleets().length,1);
 }finally{f.close();}
});
test('analysis sends only public connected-site URLs, real provider errors surface, and no WordPress password leaves the transport',async()=>{
 const site={url:'https://example.com',username:'owner',password:'never-send-this'};for(const path of ['//private.example','/\\private','/path?token=private','/page?preview=true'])assert.throws(()=>analysisUrl(site,path));
 const requests=[];const services=createAnalysisServices({pagespeedKey:'provider-secret',browserBinding:{quickAction:async(action,body)=>{assert.equal(action,'content');requests.push(body);return new Response('<html><body>Rendered by JavaScript</body></html>',{headers:{'content-type':'text/html'}});}},fetcher:async(url,init)=>{requests.push({url:String(url),init});return Response.json({lighthouseResult:{fetchTime:'2026-11-13',categories:{performance:{title:'Performance',score:0.82}},audits:{'largest-contentful-paint':{id:'largest-contentful-paint',score:0.7,numericValue:2500,numericUnit:'millisecond',title:'LCP'}}}});}});
 const audit=await services.audit(site,{path:'/articles',strategy:'mobile',categories:['performance']});assert.equal(audit.categories.performance.score,82);assert.equal(audit.metrics['largest-contentful-paint'].value,2500);
 const html=await services.render(site,{path:'/',width:390,height:844,max_characters:1000});assert(html.javascript_executed&&html.html.includes('Rendered'));assert(!JSON.stringify(requests).includes(site.password));assert.equal(services.status().rendered_dom,true);
 const broken=createAnalysisServices({fetcher:async()=>new Response('quota',{status:429})});await assert.rejects(()=>broken.audit(site,{path:'/',strategy:'mobile',categories:['performance']}),/HTTP 429/);await assert.rejects(()=>broken.render(site,{path:'/'}),/BROWSER binding/);
});
