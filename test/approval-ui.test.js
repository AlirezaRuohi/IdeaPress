import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {approvalScript,approvalHtml} from '../server/approval-ui.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function mount(){
 let clock=0;class Clock extends Date{static now(){return Date.now()+clock;}}
 const elements=new Map(),messages=[],timers=[];let listener;
 const parent={postMessage:m=>messages.push(m)},window={parent,addEventListener:(_,fn)=>listener=fn};
 const element=id=>{if(!elements.has(id))elements.set(id,{textContent:'',hidden:false,disabled:false,checked:false,removeAttribute(name){delete this[name];}});return elements.get(id);};
 runInNewContext(approvalScript,{window,document:{getElementById:element},URL,console,setTimeout:(fn,delay)=>{timers.push({fn,delay});return timers.length;},clearTimeout:()=>{},Date:Clock,Error,Map,JSON,Number});
 const deliver=(data,source=parent,origin='https://host.example')=>listener({data:{jsonrpc:'2.0',...data},source,origin});
 return {element,messages,timers,deliver,parent,advance:ms=>clock+=ms};
}
test('inline UI initializes standard bridge, escapes content, requires backup checkbox and never leaks card ticket into follow-up',async()=>{
 const f=mount();assert.equal(f.messages[0].method,'ui/initialize');f.deliver({id:f.messages[0].id,result:{protocolVersion:'2026-01-26',hostCapabilities:{serverTools:{}}}});await tick();assert(f.messages.some(m=>m.method==='ui/notifications/initialized'));
 const data={structuredContent:{operation_id:'operation-id',tool:'activate_snippet',site:{name:'<script>untrusted</script>',url:'https://example.com'},args:{code:'</pre><script>untrusted</script>'},before:null,status:'pending',requires_backup:true,can_remember:false,approval_url:'https://idea.example/#approvals'},_meta:{approval:{ticket:'private-card-secret',expires:Date.now()+600000}}};
 f.deliver({method:'ui/notifications/tool-result',params:data},{},'https://attacker.example');assert(f.element('approve').disabled);
 f.deliver({method:'ui/notifications/tool-result',params:data});assert(!f.element('approve').disabled);assert.equal(f.element('site').textContent,'<script>untrusted</script> — https://example.com');assert(f.element('after').textContent.includes('</pre><script>'));
 await f.element('approve').onclick();assert(!f.messages.some(m=>m.method==='tools/call'));f.element('backup').checked=true;
 const pending=f.element('approve').onclick();await tick();const call=f.messages.find(m=>m.method==='tools/call');assert.equal(call.params.arguments.ticket,'private-card-secret');assert(f.element('approve').disabled);
 f.deliver({id:call.id,result:{content:[{type:'text',text:JSON.stringify({status:'succeeded',operation_id:'operation-id'})}]}});await pending;
 assert(f.element('notice').textContent.includes('موفقیت'));assert(!JSON.stringify(f.messages.filter(m=>m.method==='ui/message')).includes('private-card-secret'));
 const count=f.messages.length;await f.element('approve').onclick();assert.equal(f.messages.length,count);
 assert(approvalHtml.includes('profile=mcp-app')===false); // MIME is on MCP resource, not executable markup.
});
test('UI transport error does not replay uncertain actions; expired cards disable actions',async()=>{
 const f=mount();f.deliver({id:f.messages[0].id,result:{}});await tick();const data={structuredContent:{operation_id:'op',site:{name:'Fixture',url:'https://example.com'},tool:'save_content',args:{},before:null,status:'pending',approval_url:'https://idea.example/#approvals'},_meta:{approval:{ticket:'private',expires:Date.now()+600000}}};f.deliver({method:'ui/notifications/tool-result',params:data});const pending=f.element('decline').onclick();await tick();const call=f.messages.find(m=>m.method==='tools/call');f.deliver({id:call.id,error:{code:-32000,message:'Network outcome unknown'}});await pending;assert(f.element('decline').disabled);assert(f.element('notice').textContent.includes('دوباره ارسال نمی‌شود'));await f.element('decline').onclick();assert.equal(f.messages.filter(m=>m.method==='tools/call').length,1);
 const g=mount();g.deliver({id:g.messages[0].id,result:{}});await tick();data._meta.approval.expires=Date.now()-1;g.deliver({method:'ui/notifications/tool-result',params:data});assert(g.element('approve').disabled);
});

function proposal(id='first',extra={}){return {structuredContent:{operation_id:id,site:{name:'Fixture',url:'https://example.com'},tool:'deploy_snippet',args:{},before:null,status:'pending',requires_backup:true,can_remember:true,approval_url:'https://idea.example/#approvals',...extra},_meta:{approval:{ticket:'ticket-'+id,expires:Date.now()+600000}}};}
test('replacement cards reset attestations and an older expiry callback cannot disable the newer card',async()=>{
 const f=mount();f.deliver({id:f.messages[0].id,result:{}});await tick();f.deliver({method:'ui/notifications/tool-result',params:proposal()});
 f.element('backup').checked=true;f.element('remember').checked=true;const expiry=f.timers.at(-1);
 f.deliver({method:'ui/notifications/tool-result',params:proposal('second')});assert.equal(f.element('backup').checked,false);assert.equal(f.element('remember').checked,false);
 expiry.fn();assert.equal(f.element('approve').disabled,false);await f.element('approve').onclick();assert.equal(f.messages.filter(m=>m.method==='tools/call').length,0);
 const bad=proposal('bad');bad.structuredContent.site=null;f.deliver({method:'ui/notifications/tool-result',params:bad});await f.element('decline').onclick();assert.equal(f.messages.filter(m=>m.method==='tools/call').length,0);
});
test('click verifies current time even before an expiry timer fires and respects proposal expiry',async()=>{
 const f=mount();f.deliver({id:f.messages[0].id,result:{}});await tick();const data=proposal('short',{expires_at:new Date(Date.now()+5000).toISOString()});f.deliver({method:'ui/notifications/tool-result',params:data});assert(f.timers.at(-1).delay<=5000);
 f.element('backup').checked=true;f.advance(6000);await f.element('approve').onclick();assert.equal(f.messages.filter(m=>m.method==='tools/call').length,0);assert.equal(f.element('approve').disabled,true);
});
test('non-successful outcomes are reported accurately instead of being called declined',async()=>{
 const f=mount();f.deliver({id:f.messages[0].id,result:{}});await tick();f.deliver({method:'ui/notifications/tool-result',params:proposal()});f.element('backup').checked=true;const pending=f.element('approve').onclick();await tick();const call=f.messages.find(m=>m.method==='tools/call');f.deliver({id:call.id,result:{structuredContent:{status:'failed',operation_id:'first'}}});await pending;assert(f.element('notice').textContent.includes('failed'));assert(!f.element('notice').textContent.includes('پیشنهاد رد شد'));
});
test('a failed release card explains the phase and rollback and preserves diagnostic details without retry',async()=>{
 const f=mount();f.deliver({id:f.messages[0].id,result:{}});await tick();f.deliver({method:'ui/notifications/tool-result',params:proposal()});f.element('backup').checked=true;
 const pending=f.element('approve').onclick();await tick();const call=f.messages.find(m=>m.method==='tools/call');
 f.deliver({id:call.id,result:{isError:true,structuredContent:{error_code:'SNIPPET_RELEASE_FAILED',release:{deployment_status:'rolled_back',failure_stage:'smoke',error:'Release health check failed.',smoke:{failure_reasons:['target_not_executed'],execution_trace:{wp_footer:false}}}},content:[{type:'text',text:'generic fallback'}]}});await pending;
 assert.match(f.element('notice').textContent,/بررسی سلامت/);assert.match(f.element('notice').textContent,/نسخهٔ قبل برگشت/);assert.match(f.element('notice').textContent,/target_not_executed/);assert.match(f.element('outcome').textContent,/wp_footer/);assert(f.element('approve').disabled);await f.element('approve').onclick();assert.equal(f.messages.filter(m=>m.method==='tools/call').length,1);
});

test('host locale and a manual language switch only change presentation',async()=>{
 const f=mount();
 f.deliver({id:f.messages[0].id,result:{hostContext:{locale:'es-MX'}}});
 await tick();
 const data=proposal();
 data.structuredContent.expires_at=new Date(Date.now()+300000).toISOString();
 f.deliver({method:'ui/notifications/tool-result',params:data});
 assert.equal(f.element('decline').textContent,'Rechazar');
 assert.equal(f.element('backup').checked,false);
 f.element('backup').checked=true;
 f.element('card-language').value='ar';
 f.element('card-language').onchange();
 assert.equal(f.element('decline').textContent,'رفض');
 assert.equal(f.element('backup').checked,true);
 const accepting=f.element('approve').onclick();
 await tick();
 const call=f.messages.find(m=>m.method==='tools/call');
 assert.equal(call.params.arguments.backup_confirmed,true);
 f.element('card-language').value='en';
 f.element('card-language').onchange();
 assert.equal(f.element('approve').disabled,true);
 f.deliver({id:call.id,result:{structuredContent:{status:'succeeded'}}});
 await accepting;
 assert.equal(f.messages.filter(m=>m.method==='tools/call').length,1);
});
