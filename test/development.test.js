import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createStore} from '../server/store.js';
import {createTools} from '../server/tools.js';
import {buildContract} from '../scripts/catalog-contract.js';
import {boundedDiff,reviewSummary} from '../server/review-summary.js';
import {createAnalysisServices} from '../server/analysis-services.js';
import {z} from 'zod';
import {approvalClass} from '../server/approval-policy.js';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcp} from '../server/mcp.js';
function fixture(t){const dir=mkdtempSync(tmpdir()+'/idea-dev-'),store=createStore(dir,'a'.repeat(64));t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});const site=store.addSite({name:'Fixture',url:'https://example.com',username:'owner',password:'fixture-secret'}),writes=[];let deployed={deployment_status:'active',request_id:'fixture',engine:'emulated'};const wp=async(_site,path,method='GET',body)=>{if(method==='GET')return {id:1,active:false,hash:'a'.repeat(64),code:'old',health:{at:Date.now()}};writes.push({path,body});return deployed;};const engine=createTools(store,wp,'https://idea.example');return {store,site,engine,writes,setResult:r=>{deployed=r;}};}
test('catalog compares model/all visibility correctly and full schemas have deterministic release hashes',async()=>{
 const e=createTools({},()=>{},''),total=e.tools.size,model=total-1;
 for(const count of [total,model]){const r=await e.call('connection_status',{client_tool_count:count});assert.equal(r.refresh_required,false);assert.equal(r.model_tool_count,model);assert.equal(r.app_only_tool_count,1);assert(r.catalog_hash);}
 const modelStatus=await e.call('connection_status',{client_audience:'model'}),all=await e.call('connection_status',{client_audience:'all'});assert.notEqual(modelStatus.catalog_hash,all.catalog_hash);assert.equal((await e.call('connection_status',{client_catalog_hash:modelStatus.catalog_hash})).metadata_matches,true);
 assert.deepEqual(buildContract(e.tools),buildContract(e.tools));const before=buildContract(e.tools);const tool=e.tools.get('list_sites');tool.schema=z.object({new_parameter:z.string().max(17).optional()}).strict();const seventeen=buildContract(e.tools);assert.notEqual(seventeen.model_hash,before.model_hash);tool.schema=z.object({new_parameter:z.string().max(18).optional()}).strict();const changed=buildContract(e.tools);assert.notEqual(changed.model_hash,seventeen.model_hash);
 assert.equal((await e.call('connection_status',{})).catalog_contract_valid,false);
});
test('single snippet release is always human-reviewed and generated UUIDs do not pollute schemas',async t=>{
 const f=fixture(t);await f.store.setApprovalPolicy(f.site,'mcp/client','balanced',true);
 const args={site_id:f.site,title:'New',code_type:'css',location:'frontend_head',code:'body{color:red}',review_hash:'b'.repeat(64)};
 const p=await f.engine.call('deploy_snippet',args,'mcp/client');assert.equal(p.status,'pending_approval');assert.equal(f.writes.length,0);assert.equal((await f.engine.inspectOperation(p.operation_id)).requires_backup,true);assert.match(p.proposed.request_id,/^[a-f0-9-]{36}$/);await assert.rejects(()=>f.engine.approve(p.operation_id),/backup/);
 await f.engine.approve(p.operation_id,true);assert.equal(f.writes.length,1);assert.equal(f.writes[0].body.backup_confirmed,true);const op=f.store.operation(p.operation_id);assert.equal(op.status,'succeeded');assert.equal(op.execution_engine,'emulated');assert(op.duration_ms>=0);
});
test('health rollback is recorded as failure, not successful activation, and is never replayed automatically',async t=>{
 const f=fixture(t);f.setResult({deployment_status:'rolled_back',smoke:{ok:false},snippet_id:1});const p=await f.engine.call('deploy_snippet',{site_id:f.site,title:'Bad',code:'throw Error()',code_type:'js',location:'frontend_footer',review_hash:'b'.repeat(64)});await assert.rejects(()=>f.engine.approve(p.operation_id,true),/rolled_back/);const op=f.store.operation(p.operation_id);assert.equal(op.status,'failed');assert.equal(JSON.parse(op.result).result.deployment_status,'rolled_back');await assert.rejects(()=>f.engine.approve(p.operation_id,true));assert.equal(f.writes.length,1);
});
test('human-card MCP failure returns release cause, phase and rollback receipt instead of a generic argument error',async t=>{
 const f=fixture(t),actor='mcp/smoke-client';await f.store.setApprovalPolicy(f.site,actor,'balanced',true);
 f.setResult({request_id:'00000000-0000-4000-8000-000000000001',deployment_status:'rolled_back',error:'Release health check failed.',failure_stage:'smoke',smoke:{ok:false,assertion:'matched',native_insertion_observed:false,failure_reasons:['target_not_executed']},rollback_error:null,manual_recovery_required:false});
 const pending=await f.engine.call('deploy_snippet',{site_id:f.site,title:'Smoke fixture',code:'<span hidden></span>',code_type:'html',location:'frontend_footer',review_hash:'b'.repeat(64)},actor),card=await f.engine.call('review_operation',{operation_id:pending.operation_id},actor);
 const server=createMcp(f.engine,actor),client=new Client({name:'smoke-error-test',version:'1.0.0'}),[a,b]=InMemoryTransport.createLinkedPair();
 try{await server.connect(a);await client.connect(b);const result=await client.callTool({name:'decide_operation',arguments:{operation_id:pending.operation_id,ticket:card._meta.approval.ticket,decision:'approve',backup_confirmed:true}});
  assert.equal(result.isError,true);assert.equal(result.structuredContent.error_code,'SNIPPET_RELEASE_FAILED');assert.equal(result.structuredContent.operation_id,pending.operation_id);assert.equal(result.structuredContent.release.failure_stage,'smoke');assert.equal(result.structuredContent.release.rollback_error,null);assert.match(result.content[0].text,/target_not_executed/);assert.match(result.content[0].text,/Release health check failed/);assert.equal(f.store.operation(pending.operation_id).status,'failed');assert.equal(f.writes.length,1);
 }finally{await client.close();await server.close();}
});
test('review diff is bounded, hashed and plain text; published code continuation is explicit',()=>{
 const diff=boundedDiff('a\nb\nc','a\n<script>changed</script>\nc');assert(diff.changed);assert(diff.lines.includes('+<script>changed</script>'));assert.equal(boundedDiff('same','same').changed,false);assert(boundedDiff('a\n'.repeat(200),'b\n'.repeat(200)).truncated);
 const op={id:'id',site_id:'site',tool:'deploy_snippet',args:{id:1,code:'new',review_hash:'a'.repeat(64),cache_actions:['object'],health_path:'/test',health_contains:'hello'},before_hash:'b'.repeat(64)};const r=reviewSummary(op,{code:'old'});assert.equal(r.risk,'critical');assert.equal(r.continuation.rollback_on_failure,true);assert.deepEqual(r.continuation.cache_actions,['object']);assert.equal(r.review_hash,op.args.review_hash);assert.equal(r.diff_kind,'exact_text');
});
test('responsive browser probe uses fixed code, actual viewport results and provider budget; missing execution is not a pass',async()=>{
 let call,ticketUsed=0,settled=0;const data={viewport:{width:390,height:844},horizontal_overflow:true,coverage:{hover:'not exercised'}};
 const services=createAnalysisServices({quota:{browser:async()=>{ticketUsed++;return {};},settleBrowser:async(_t,n)=>{settled=n;}},browserBinding:{quickAction:async(action,body)=>{call={action,body};return new Response('<html><script id="ideapress-layout-report" type="application/json">'+JSON.stringify(data)+'</script></html>',{headers:{'x-browser-ms-used':'1200'}});}}});
 const r=await services.responsive({url:'https://example.com'},{path:'/',viewport:'mobile',include_screenshot:false});assert.equal(r.diagnostics.horizontal_overflow,true);assert.equal(call.action,'content');assert.equal(call.body.viewport.width,390);assert(call.body.addScriptTag[0].content.includes('PerformanceObserver'));assert.equal(ticketUsed,1);assert.equal(settled,1200);
 const missing=createAnalysisServices({browserBinding:{quickAction:async()=>new Response('<html>not executed</html>')}});await assert.rejects(()=>missing.responsive({url:'https://example.com'},{path:'/',viewport:'desktop'}),/did not execute/);
 await assert.rejects(()=>services.responsive({url:'https://example.com'},{path:'https://attacker.example',viewport:'mobile'}),/relative/);
});
test('WooCommerce tool schema refuses collection replacement and all privileged API writes stay proposals',async t=>{
 const f=fixture(t);await assert.rejects(()=>f.engine.call('patch_product',{site_id:f.site,id:1,base_hash:'a'.repeat(64),fields:{images:[]}}));const p=await f.engine.call('wp_api_write',{site_id:f.site,operation:'cache.purge',params:{target:'object'}});assert.equal(p.status,'pending_approval');await assert.rejects(()=>f.engine.approve(p.operation_id),/backup/);assert.equal(f.writes.length,0);
});

test('remembered editing permission cannot insert executable live HTML or replace an entire Elementor document',()=>{
 const before={status:'publish',content:{raw:'Original'}};assert.equal(approvalClass({name:'save_content'},{id:1,type:'posts',fields:{title:'<script>x</script>'}},before).scope,null);assert.equal(approvalClass({name:'save_content'},{id:1,type:'posts',fields:{content:'<script>alert(1)</script>'}},before).scope,null);assert.equal(approvalClass({name:'patch_content'},{id:1,edits:[{field:'content',old_text:'hello',new_text:'<iframe src="https://example.com"></iframe>'}]},{status:'publish',content:'hello'}).scope,null);assert.equal(approvalClass({name:'save_elementor'},{id:1,elements:[]},{elements:[]}).scope,null);assert.equal(approvalClass({name:'patch_elementor'},{id:1,operations:[{action:'insert',element:{widgetType:'html',settings:{html:'x'}}}]},{elements:[]}).scope,null);
});

test('responsive diagnostics refuse wrong heights and missing or wrong-size requested screenshots',async()=>{
 const response=(height,screenshot)=>({quickAction:async()=>({result:{content:'<script id="ideapress-layout-report">'+JSON.stringify({viewport:{width:390,height},horizontal_overflow:false})+'</script>',screenshot}})});
 const args={path:'/',viewport:'mobile',include_screenshot:false},site={url:'https://example.com'};
 await assert.rejects(()=>createAnalysisServices({browserBinding:response(900)}).responsive(site,args),/wrong-viewport/);
 await assert.rejects(()=>createAnalysisServices({browserBinding:response(844)}).responsive(site,{...args,include_screenshot:true}),/requested screenshot/);
 const png=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(png);png.write('IHDR',12);png.writeUInt32BE(1366,16);png.writeUInt32BE(900,20);
 await assert.rejects(()=>createAnalysisServices({browserBinding:response(844,png.toString('base64'))}).responsive(site,{...args,include_screenshot:true}),/viewport dimensions/);
});
