import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { createStore } from '../server/store.js';
import { createTools } from '../server/tools.js';
import { createApp } from '../server/app.js';
import {createQuota} from '../server/quota.js';
import {createJobRunner} from '../server/jobs.js';

const dir=mkdtempSync(tmpdir()+'/ideapress-ui-');const store=createStore(dir,'e'.repeat(64));let app;const server=createServer((req,res)=>app(req,res));await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
const site=store.addSite({name:'سایت آزمایشی',url:'https://example.com',username:'owner',password:'application-password'});const writes=[];
const post={id:1,title:{raw:'نوشته تست'},content:{raw:'محتوای تست '.repeat(4000)},excerpt:{raw:'خلاصه'},status:'pending',slug:'sample'};
const wp=async(_site,route,method='GET',body)=>{
 if(method!=='GET'){writes.push({route,method,body});return {ok:true,id:42,url:'https://example.com/media.png'};}
 if(route==='/ideapress/v1/snippet-locations')return {locations:{php:['frontend_init','php_hook'],css:['frontend_head']},cache_actions:['object']};
 if(route.startsWith('/ideapress/v1/snippets?'))return {items:[],next_page:null};
 if(route==='/ideapress/v1/connect/info')return {protocol:1,site_url:_site.url,application_passwords_available:true};
 if(route.startsWith('/wp/v2/posts/'))return post;
 if(route.startsWith('/wp/v2/posts?'))return [post];
 if(route.startsWith('/wp/v2/categories/'))return {id:2,name:'دسته تست',slug:'category',description:'توضیح',parent:0};
 if(route.startsWith('/wp/v2/categories?'))return [{id:2,name:'دسته تست',slug:'category'}];
 if(route==='/wp/v2/settings')return {title:'سایت تست',description:'توضیح سایت',language:'fa_IR'};
 if(route==='/ideapress/v1/inventory')return {wordpress:'6.9',plugins:['one','two'].map(name=>({id:name+'/main.php',version:'1.0',active:true,update_version:'2.0'})),themes:[],core_updates:[]};
 if(route==='/ideapress/v1/draft')return {exists:true,slug:'draft',source:'active',fingerprint:'abc',preview_url:'https://example.com/?preview=1'};
 if(route==='/ideapress/v1/files')return [{path:'style.css',bytes:40}];
 if(route.startsWith('/ideapress/v1/file?'))return {path:'style.css',content:'body{color:red}',hash:'a'.repeat(64)};
 if(route.startsWith('/ideapress/v1/search?'))return {matches:[{path:'style.css',line:1,text:'body{color:red}'}],truncated:false};
 if(route.startsWith('/wp/v2/'))return [];
 return {bridge:'0.2.0',name:'سایت تست'};
};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=','base64');
const quota=createQuota(store),engine=createTools(store,wp,url,{}, {quota,jobs:true,fetchChatImage:async()=>new Response(png)}),jobs=createJobRunner({store,engine,quota,background:fn=>setImmediate(()=>fn().catch(console.error))});const historyLengths=[];
app=createApp({config:{publicUrl:url,adminPassword:'test-owner-passphrase',mcpToken:'x'.repeat(40),allowedHosts:[],openaiKey:'test'},store,engine,wp,jobs,chat:async(message,_site,_engine,_config,history)=>{historyLengths.push(history.length);return {text:'پاسخ دستیار آزمایشی',operations:[],messages:[...history,{role:'user',content:message},{role:'assistant',content:'پاسخ دستیار آزمایشی'}]};}});
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
const screens=process.env.IDEAPRESS_QA_SCREEN_DIR;
const capture=async name=>{if(screens){await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:screens+'/'+name+'.png',animations:'disabled'});}};
async function choose(selector,label){
 const trigger=page.locator(selector+' + .choice [role=combobox]');
 await trigger.click();
 const listId=await trigger.getAttribute('aria-controls');
 await page.locator('#'+listId).getByRole('option',{name:label,exact:true}).click();
}
async function nav(view,selector){await page.locator('[data-view="'+view+'"].nav').click();await page.locator(selector).first().waitFor();}
try{
 await page.goto(url);
 await page.locator('#login').waitFor();
 await capture('01-login');
 const loginLanguage=page.locator('#login [data-language-picker]');
 assert.equal(await loginLanguage.locator('option').count(),21);
 await loginLanguage.selectOption('es');
 await page.getByRole('heading',{name:'Iniciar sesión en IdeaPress'}).waitFor();
 assert.equal(await page.locator('html').getAttribute('dir'),'ltr');
 await page.reload();
 assert.equal(await page.locator('html').getAttribute('lang'),'es');
 await loginLanguage.selectOption('ar');
 await page.getByRole('heading',{name:'تسجيل الدخول إلى IdeaPress'}).waitFor();
 assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
 await loginLanguage.selectOption('fa');
 await page.getByRole('heading',{name:'ورود به IdeaPress'}).waitFor();
 await page.locator('.login-guide').click();
 await page.locator('#public-guide .guide-search').fill('سهمیه');
 assert.ok(await page.locator('#public-guide [data-chapter=usage]').isVisible(),'Guide is readable without signing in');
 await page.getByRole('link',{name:'بازگشت به ورود'}).click();
 await page.locator('#password').fill('test-owner-passphrase');await page.locator('#login-form button').click();await page.locator('#workspace').waitFor({state:'visible'});await page.getByRole('heading',{name:'نشانی اتصال مشترک'}).waitFor();
 await capture('02-connection');
 const siteChoice=page.locator('#site-select + .choice [role=combobox]');
 await siteChoice.focus();
 await page.keyboard.press('ArrowDown');
 await page.locator('.choice-menu:visible').waitFor();
 await capture('03-dropdown');
 await page.keyboard.press('Home');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 assert.equal(await page.locator('#site-select').inputValue(),site);
 await siteChoice.click();await page.keyboard.press('Escape');assert.equal(await siteChoice.getAttribute('aria-expanded'),'false');

 await nav('sites','[data-action=add-site]');await page.locator('[data-action=add-site]').first().click();await page.locator('#connection-form').waitFor();assert.equal(await page.locator('#connection-form input[type=password]').count(),0);await page.locator('#connection-form [name=site_url]').fill('https://example.org');const accessMenu=page.locator('#connection-form [name=access] + .choice [role=combobox]');await accessMenu.click();await page.keyboard.press('Escape');assert.ok(await page.locator('#modal').isVisible());assert.equal(await accessMenu.getAttribute('aria-expanded'),'false');await choose('#connection-form [name=access]','فقط خواندن');assert.equal(await page.locator('#connection-form [name=access]').inputValue(),'read');await page.locator('#connection-form button.primary').click();await page.locator('#connection-check').waitFor();const authLink=page.getByRole('link',{name:'اجازهٔ اتصال در وردپرس'});assert((await authLink.getAttribute('href')).startsWith('https://example.org/wp-admin/tools.php?'));assert(!(await authLink.getAttribute('href')).includes('password'));await page.locator('#connection-cancel').click();await page.getByRole('heading',{name:'لغوشده'}).waitFor();await page.locator('#close-modal').click();
 await nav('content','#resource + .choice');await page.locator('[data-action="edit-item"]').click();await page.locator('#edit-form').waitFor();assert.equal(await page.locator('#edit-form [name=status]').inputValue(),'pending');await page.locator('#edit-form [name=title]').fill('عنوان ویرایش‌شده');await page.locator('#edit-form button[type=submit]').click();await page.locator('#modal').waitFor({state:'hidden'});assert.equal(writes.length,0);
 await nav('approvals','[data-action="review-op"]');await capture('04-requests');await page.locator('[data-action="review-op"]').click();await page.locator('#modal-body').getByText('نسخهٔ فعلی هنگام پیشنهاد').waitFor();await page.locator('[data-action="approve-op"]').click();await page.locator('#modal').waitFor({state:'hidden'});assert.equal(writes.length,1);assert.equal(writes[0].body.status,undefined);assert.equal(writes[0].body.content,post.content.raw,'Owner editor preserves a body longer than the default MCP text window');
 const attachment=await engine.call('upload_chat_image',{site_id:site,file:{file_id:'file_fixture',download_url:'https://files.oaiusercontent.com/chat.png',file_name:'browser-fixture.png'},alt_text:'تصویر آزمایشی'},'mcp/test');
 await page.locator('#refresh').click();
 const search=page.locator('#operation-query');
 await search.fill('browser-fixture');await page.getByText('browser-fixture.png',{exact:true}).waitFor();
 await page.locator('[data-id="'+attachment.operation_id+'"][data-action=review-op]').click();
 await page.getByRole('button',{name:'ارسال به رسانهٔ وردپرس'}).click();await page.locator('#modal').waitFor({state:'hidden'});
 await page.locator('[data-request-tab=finished]').click();
 await page.locator('[data-id="'+attachment.operation_id+'"][data-action=review-op]').click();
 await page.getByRole('link',{name:'مشاهدهٔ تصویر'}).waitFor();
 await page.locator('#close-modal').click();
 for(const width of [390,768,1440]){await page.setViewportSize({width,height:850});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Request inbox must fit '+width+'px');}
 const fleet=await engine.call('fleet_updates',{targets:['one','two'].map(name=>({site_id:site,kind:'plugin',item:name+'/main.php',target_version:'2.0'}))});await nav('jobs','[data-action=review-fleet]');await page.locator('[data-action=review-fleet]').click();await page.locator('[data-action=approve-fleet]').click();assert.equal(writes.length,2,'No bulk write without backup confirmation');await page.locator('#fleet-backup').check();await page.locator('[data-action=approve-fleet]').click();await page.locator('#modal').waitFor({state:'hidden'});await page.waitForFunction(async id=>(await(await fetch('/api/fleets/'+id)).json()).state==='completed',fleet.job_id);assert.equal((await engine.call('job_status',{job_id:fleet.job_id})).progress.succeeded,2);
 await nav('content','#resource + .choice');await choose('#resource','دسته‌ها');await page.locator('[data-action="edit-item"][data-type=categories]').waitFor();await page.locator('[data-action="edit-item"][data-type=categories]').click();await page.locator('#term-form [name=name]').fill('دسته ویرایش‌شده');await page.locator('#term-form button.primary').click();await page.locator('#modal').waitFor({state:'hidden'});
 await page.locator('[data-action=new-content]').click();await page.locator('#term-form [name=name]').fill('دسته جدید');await page.locator('#term-form button.primary').click();await page.locator('#modal').waitFor({state:'hidden'});
 await nav('settings','#settings-form');await page.locator('#settings-form [name=title]').fill('عنوان سایت جدید');await page.locator('#settings-form button').click();
 await nav('theme','#theme-status [data-action=load-files]');await page.locator('[data-action=load-files]').click();await page.locator('#file-search input').fill('color');await page.locator('#file-search button').click();await page.locator('#file-matches button').waitFor();await page.locator('#file-matches button').click();assert.equal(await page.locator('#file-form textarea').inputValue(),'body{color:red}');await page.locator('#close-modal').click();
 await nav('skills','[data-action=add-skill]');await page.locator('[data-action=add-skill]').click();await page.locator('#skill-form [name=name]').fill('راهنمای تست');await page.locator('#skill-form [name=content]').fill('متن راهنما');await page.locator('#skill-form button').click();await page.locator('[data-action=edit-skill]').waitFor();await page.locator('[data-action=edit-skill]').click();await page.locator('#update-skill [name=content]').fill('متن جدید');await page.locator('#update-skill button').click();await page.locator('#modal').waitFor({state:'hidden'});assert.equal(store.skills()[0].content,'متن جدید');
 await nav('quota','progress');await page.getByText('سقف مرجع Cloudflare:').first().waitFor();
 await nav('updates','#updates-form');await page.locator('#updates-form button').click();await page.locator('.update-choice').first().waitFor();assert.equal(await page.locator('.update-choice').count(),2);
 await nav('snippets','#native-form');await choose('#native-form [name=code_type]','php');await choose('#native-form [name=location]','php_hook');await page.getByText('تنظیم PHP action hook',{exact:true}).click();await page.locator('#native-form [name=title]').fill('Hook UI fixture');await page.locator('#native-form [name=hook]').fill('init');await page.locator('#native-form [name=contexts]').fill('frontend,rest');await page.locator('#native-form [name=accepted_args]').fill('2');await page.locator('#native-form [name=code]').fill('$args;');await page.locator('#native-form button.primary').click();await page.getByText('پیشنهاد ثبت شد؛ از بخش درخواست‌ها تأیید کنید.').waitFor();const hookOp=store.operations().find(x=>x.tool==='save_snippet');assert.deepEqual(hookOp.args.contexts,['frontend','rest']);assert.equal(hookOp.args.accepted_args,2);
 await nav('uploads','[data-action=request-local-upload]');await page.locator('[data-action=request-local-upload]').click();await page.locator('#upload-form').waitFor();await page.locator('#local-image').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=','base64')});await page.locator('#upload-preview').waitFor({state:'visible'});await page.locator('#upload-form button').click();await page.getByText(/تصویر در وردپرس ثبت شد/).waitFor();assert(!new URL(page.url()).searchParams.has('token'));
 await nav('connect','#main .card');await page.getByRole('heading',{name:'برنامه‌های متصل'}).waitFor();
 await page.goto(url+'/#assistant');await page.locator('#chat-form').waitFor();await page.locator('#chat-input').fill('سوال اول');await page.locator('#chat-form button').click();await page.locator('[data-action=open-chat]').waitFor();await page.locator('#chat-input').fill('ادامه سوال');await page.locator('#chat-form button').click();await page.waitForFunction(()=>document.querySelectorAll('#messages .message').length===4);assert.deepEqual(historyLengths,[0,2]);
 await page.reload();await page.waitForFunction(()=>document.querySelectorAll('#messages .message').length===4);
 
 await nav('help','.guide-search');
 await capture('05-guide');
 await page.locator('.guide-search').fill('ارسال تصویر');
 await page.locator('[data-guide=media]').click();
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.chapter),'media');
 await page.locator('.guide-search').fill('unmatchedzz');
 assert.ok(await page.getByRole('heading',{name:'موضوعی پیدا نشد'}).isVisible());
 await page.goto(url+'/#assistant');
 await page.setViewportSize({width:390,height:844});await page.reload();await page.locator('#chat-form').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Mobile page width');
 await page.locator('#nav-toggle').click();
 await page.locator('#sidebar [data-view=help]').click();
 await page.locator('.guide-search').waitFor();
 assert.equal(await page.locator('#nav-toggle').getAttribute('aria-expanded'),'false');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile guide is contained in the viewport');
 await capture('06-guide-mobile');
 await page.locator('#site-select + .choice [role=combobox]').click();
 const box=await page.locator('.choice-menu:visible').boundingBox();
 assert.ok(box.x>=0&&box.x+box.width<=390&&box.y>=0&&box.y+box.height<=844);
 await capture('07-dropdown-mobile');
 assert.deepEqual(errors,[]);console.log('BROWSER_QA_PASSED: login, content, pending status, approval, categories, settings, theme search/editor, skills, OAuth list, persistent multi-turn chat, desktop and mobile.');
}catch(e){await capture('failure').catch(()=>{});throw e;}
finally{await browser.close();await new Promise(r=>server.close(r));store.close();rmSync(dir,{recursive:true,force:true});}
