import {test,expect} from 'playwright/test';
import {loadStagingPlan} from '../../scripts/staging-plan.js';
import {layoutProbe} from '../../server/layout-probe.js';
const plan=loadStagingPlan(process.env.IDEAPRESS_STAGING_CONFIG);
for(const target of plan.pages)test(target.name,async({page,context},info)=>{
 const blocked=[],errors=[];page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',route=>{
  const r=route.request(),u=new URL(r.url());
  if(!['GET','HEAD'].includes(r.method())||u.origin===plan.production_origin||r.isNavigationRequest()&&u.origin!==plan.staging_origin){blocked.push({method:r.method(),origin:u.origin});return route.abort();}
  return route.continue();
 });
 await context.routeWebSocket('**/*',socket=>socket.close());
 const response=await page.goto(target.url,{waitUntil:'domcontentloaded'});expect(response?.status()).toBe(200);
 expect(new URL(page.url()).origin).toBe(plan.staging_origin);await page.locator(target.ready_selector).waitFor({state:'visible'});
 await page.evaluate(()=>document.fonts.ready);await page.evaluate(layoutProbe);await page.locator('#ideapress-layout-report').waitFor({state:'attached'});
 const metrics=await page.locator('#ideapress-layout-report').evaluate(e=>JSON.parse(e.textContent));
 await info.attach('layout',{body:JSON.stringify(metrics,null,2),contentType:'application/json'});
 expect(metrics.scan_truncated,'Bounded layout scan was truncated').toBe(false);expect(metrics.horizontal_overflow,'Horizontal overflow').toBe(false);
 if(metrics.cls_sample!==null)expect(metrics.cls_sample,'Sampled CLS, not full lifecycle').toBeLessThanOrEqual(plan.max_cls);
 for(const rule of target.alignments){const first=await page.locator(rule.first).boundingBox(),second=await page.locator(rule.second).boundingBox();expect(first).not.toBeNull();expect(second).not.toBeNull();const edge=b=>rule.edge==='left'?b.x:rule.edge==='right'?b.x+b.width:rule.edge==='top'?b.y:b.y+b.height;expect(Math.abs(edge(first)-edge(second)),rule.first+' / '+rule.second).toBeLessThanOrEqual(rule.tolerance);}
 await expect(page).toHaveScreenshot(target.name+'.png',{fullPage:false});
 if(target.hover_selector){await page.locator(target.hover_selector).hover();await expect(page).toHaveScreenshot(target.name+'-hover.png',{fullPage:false});}
 if(target.focus_selector){
  const control=page.locator(target.focus_selector);await expect(control).toBeVisible();let reached=false;
  for(let i=0;i<30;i++){await page.keyboard.press('Tab');if(await control.evaluate(e=>document.activeElement===e)){reached=true;break;}}
  expect(reached,'Configured focus target was not reachable in 30 Tab presses').toBe(true);await expect(control).toBeFocused();
  await expect(page).toHaveScreenshot(target.name+'-focus.png',{fullPage:false});
 }
 expect(errors,'Uncaught page JavaScript errors').toEqual([]);
 await info.attach('blocked-requests',{body:JSON.stringify(blocked,null,2),contentType:'application/json'});
});
