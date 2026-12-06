import {chromium} from 'playwright';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import {approvalHtml} from '../server/approval-ui.js';
const result={structuredContent:{operation_id:'00000000-0000-4000-8000-000000000001',tool:'activate_snippet',site:{name:'سایت آزمایشی',url:'https://'+('longhostname'.repeat(8))+'.example.com/path'},args:{code:'<script>untrusted text only</script>'},before:null,status:'pending',requires_backup:true,can_remember:false,approval_url:'https://idea.example/#approvals'},_meta:{approval:{ticket:'private-browser-fixture-ticket',expires:Date.now()+600000}}};
const server=createServer((req,res)=>{
 res.setHeader('Content-Type','text/html; charset=utf-8');
 if(req.url==='/card'){res.end(approvalHtml);return;}
 res.end('<!doctype html><html><body style="margin:0"><iframe title="Approval" src="/card" style="border:0;width:100%;height:1100px"></iframe><script>window.calls=[];addEventListener("message",e=>{const m=e.data;if(m.method==="ui/initialize"){e.source.postMessage({jsonrpc:"2.0",id:m.id,result:{}},location.origin);setTimeout(()=>e.source.postMessage({jsonrpc:"2.0",method:"ui/notifications/tool-result",params:'+JSON.stringify(result).replace(/</g,'\\u003c')+'},location.origin),0);}if(m.method==="tools/call"){calls.push(m);e.source.postMessage({jsonrpc:"2.0",id:m.id,result:{structuredContent:{status:"succeeded",operation_id:"fixture"}}},location.origin);}if(m.method==="ui/message")e.source.postMessage({jsonrpc:"2.0",id:m.id,result:{}},location.origin);});</script></body></html>');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 for(const width of [1366,768,390]){
  const page=await browser.newPage({viewport:{width,height:900}});await page.goto('http://127.0.0.1:'+server.address().port);const card=page.frameLocator('iframe');await card.locator('#site').waitFor({state:'visible'});
  assert((await card.locator('#after').textContent()).includes('<script>'));
  assert.equal(await card.locator('body').evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Approval card must fit viewport '+width);
  await card.locator('#approve').click();assert.equal(await page.evaluate(()=>calls.length),0,'Backup is required in rendered card');
  await card.locator('#backup').focus();await page.keyboard.press('Space');await card.locator('#approve').click();await card.locator('#notice').filter({hasText:'موفقیت'}).waitFor();
  assert.equal(await page.evaluate(()=>calls.length),1);assert.equal(await page.evaluate(()=>calls[0].params.arguments.backup_confirmed),true);assert.equal(await card.locator('#approve').isDisabled(),true);await page.close();
 }
 console.log('APPROVAL_BROWSER_PASSED: three viewports, keyboard backup acknowledgement, one private decision and no overflow.');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
