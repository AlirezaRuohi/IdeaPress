import {runCLI} from '@wp-playground/cli';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const runtime=await runCLI({command:'server',wp:'6.9',php:'8.1',port:9405,verbosity:'quiet',workers:1,mount:[{hostPath:resolve('plugin/ideapress'),vfsPath:'/wordpress/wp-content/plugins/ideapress'}]});
let assertions=0;
function check(ok,label){assert(ok,label);assertions++;console.log('PASS: '+label);}
const literal=value=>`json_decode(base64_decode('${Buffer.from(JSON.stringify(value)).toString('base64')}'),true)`;
const run=async code=>{const r=await runtime.playground.run({code:readFileSync('test/wordpress-smoke-setup.php','utf8')+'\n'+code});assert.equal(r.exitCode,0,r.errors||r.text);return JSON.parse(r.text);};
const activate=async spec=>run(`foreach(get_posts(array('post_type'=>IdeaPress_Snippets::TYPE,'post_status'=>'publish','posts_per_page'=>100)) as $p)wp_update_post(array('ID'=>$p->ID,'post_status'=>'draft'));$s=smoke_rest('POST','/ideapress/v1/snippets',${literal(spec)})['snippet'];smoke_rest('POST','/ideapress/v1/snippets/'.$s['id'].'/status',array('base_hash'=>$s['hash'],'active'=>true,'backup_confirmed'=>true));echo wp_json_encode($s);`);
const grant=async s=>run(`$s=${literal(s)};$target=$s['id'].'-'.hash('sha256',$s['code']);$nonce=time().'.'.bin2hex(random_bytes(16));echo wp_json_encode(array('target'=>$target,'signed'=>$nonce.'.'.hash_hmac('sha256',$nonce.'|'.$target,wp_salt('nonce'))));`);
const request=async(p,path='/')=>{const r=await runtime.playground.request({url:path,headers:{'X-IdeaPress-Probe':p.signed,'X-IdeaPress-Target':p.target}});return {response:{code:r.httpStatusCode},headers:Object.fromEntries(Object.entries(r.headers).map(([k,v])=>[k,v[0]])),body:r.text};};
const evaluate=async(response,p,contains)=>{await runtime.playground.writeFile('/tmp/ideapress-probe-response.json',JSON.stringify({response,p,contains}));return run(`require_once WP_PLUGIN_DIR.'/ideapress/includes/class-ideapress-publish.php';$a=json_decode(file_get_contents('/tmp/ideapress-probe-response.json'),true);$method=new ReflectionMethod('IdeaPress_Publish','evaluate_probe');$method->setAccessible(true);echo wp_json_encode($method->invoke(null,array('health_contains'=>$a['contains']),$a['response'],$a['p']['signed'],$a['p']['target']));`);};
try{
 await runtime.playground.mkdir('/wordpress/wp-content/themes/ideapress-smoke');
 await runtime.playground.writeFile('/wordpress/wp-content/themes/ideapress-smoke/style.css','/* Theme Name: IdeaPress Smoke Fixture */');
 await runtime.playground.writeFile('/wordpress/wp-content/themes/ideapress-smoke/index.php','<!doctype html><html><head><?php wp_head(); ?></head><body><main>SMOKE FIXTURE</main><?php if(isset($_GET["stream"]))echo str_repeat("stream ",5000);if(!isset($_GET["skip_footer"]))wp_footer(); ?></body></html>');
 await runtime.playground.mkdir('/wordpress/wp-content/mu-plugins');
 await runtime.playground.writeFile('/wordpress/wp-content/mu-plugins/ideapress-smoke-optimizer.php',`<?php add_action('template_redirect',function(){ob_start(function($body){return preg_replace('/<!--.*?-->/s','',$body);});});`);
 let last;
 for(const spec of [
  {title:'HTML invisible',code_type:'html',location:'frontend_footer',code:'<span id="ideapress-invisible-regression" hidden aria-hidden="true"></span>'},
  {title:'JavaScript footer',code_type:'js',location:'frontend_footer',code:'window.ideapressSmokeFixture=true;'},
  {title:'CSS head',code_type:'css',location:'frontend_head',code:'body{--ideapress-smoke-fixture:1}'},
  {title:'PHP enqueue',code_type:'php',location:'frontend_init',code:'add_action("wp_enqueue_scripts",function(){wp_register_style("ideapress-smoke-enqueue",false);wp_enqueue_style("ideapress-smoke-enqueue");wp_add_inline_style("ideapress-smoke-enqueue","body{--ideapress-enqueued-fixture:1}");});'},
  {title:'PHP early hook',code_type:'php',location:'php_hook',hook:'init',contexts:['frontend'],accepted_args:0,code:'add_action("wp_footer",function(){echo "<span hidden id=ideapress-hook-fixture></span>";});'}
 ]){
  const s=await activate(spec),p=await grant(s),r=await request(p),contains=spec.code_type==='php'?(spec.location==='php_hook'?'ideapress-hook-fixture':'--ideapress-enqueued-fixture'):spec.code;
  const smoke=await evaluate(r,p,contains);check(r.response.code===200&&smoke.ok&&smoke.execution_receipt_verified&&smoke.native_insertion_observed&&smoke.assertion==='matched','Real '+spec.title+' executes and passes authenticated smoke after comment optimization (PHP 8.1)');
  check(!r.body.includes('<!--ideapress-native-')&&r.body.includes('id="ideapress-probe-receipt"'),'Success uses a signed receipt rather than an HTML comment: '+spec.title);last={s,p,r};
 }
 const {s,p,r}=last,other=await grant(s);
 const stale=await evaluate(r,other,'SMOKE FIXTURE');check(!stale.ok&&!stale.execution_receipt_verified,'Cached response from a previous challenge is rejected even when the assertion matches');
 const changedTarget={...p,target:p.target.replace(/.$/,p.target.endsWith('a')?'b':'a')},tampered=await request(changedTarget);check(!tampered.headers['x-ideapress-probe']&&!tampered.body.includes('id="ideapress-probe-receipt"'),'Changing the signed target cannot enable the probe envelope');
 const normal=await runtime.playground.request({url:'/'});check(!normal.text.includes('ideapress-probe-receipt')&&!normal.headers['x-ideapress-execution'],'Ordinary visitors receive no probe receipt or execution trace');
 const streamed=await request(p,'/?stream=1'),streamSmoke=await evaluate(streamed,p,'SMOKE FIXTURE');check(streamSmoke.ok&&streamed.body.length>16384&&streamed.body.includes('id="ideapress-probe-receipt"'),'Streaming output uses the final body receipt when response headers have already been sent');
 const receipt=r.body.match(/<script type="application\/json" id="ideapress-probe-receipt">([^<]*)<\/script>/)[1];const headerOnly={...r,headers:{...r.headers,'x-ideapress-execution':Buffer.from(receipt).toString('base64')},body:r.body.replace(/<script type="application\/json" id="ideapress-probe-receipt">[^<]*<\/script>/g,'')};check((await evaluate(headerOnly,p,'SMOKE FIXTURE')).ok,'Verifier also accepts the actual signed receipt transported in a header without relying on late header availability');
 const corrupt={...r,headers:{...r.headers,'x-ideapress-execution':'invalid'},body:r.body.replace(/"signature":"[a-f0-9]+"/g,'"signature":"bad"')};const invalid=await evaluate(corrupt,p,'SMOKE FIXTURE');check(!invalid.ok&&invalid.failure_reasons.includes('execution_receipt_missing_or_invalid'),'Forged or damaged execution receipts fail closed');
 const metadataOnly=await evaluate(r,p,'"signature"');check(!metadataOnly.ok&&metadataOnly.assertion==='missing','Internal receipt metadata never satisfies the requested content assertion');
 const oversized={...r,body:r.body+'x'.repeat(1048576)};check((await evaluate(oversized,p,'SMOKE FIXTURE')).failure_reasons.includes('response_limit_reached'),'Response size limit is diagnosed rather than accepted as a complete smoke');
 const footer=await activate({title:'Footer absent',code_type:'html',location:'frontend_footer',code:'<span id="missing-footer-target"></span>'}),fp=await grant(footer),noFooter=await evaluate(await request(fp,'/?skip_footer=1'),fp,'SMOKE FIXTURE');check(!noFooter.ok&&noFooter.assertion==='matched'&&noFooter.execution_receipt_verified&&!noFooter.native_insertion_observed&&noFooter.execution_trace.wp_footer===false&&noFooter.failure_reasons.includes('target_not_executed'),'Matched page text with an uncalled footer is an explained failure, not a false pass');
 const never=await activate({title:'Uncalled hook',code_type:'php',location:'php_hook',hook:'ideapress_never_called',contexts:['frontend'],accepted_args:0,code:'echo "not executed";'}),np=await grant(never),notRun=await evaluate(await request(np),np,'SMOKE FIXTURE');check(!notRun.ok&&notRun.execution_trace.target_registered&&!notRun.native_insertion_observed,'An uncalled action is registered but not falsely attested as executed');
 const failure=await activate({title:'Throwing PHP',code_type:'php',location:'frontend_init',code:'throw new RuntimeException("controlled smoke fixture");'}),ep=await grant(failure),failed=await evaluate(await request(ep),ep,'SMOKE FIXTURE');check(!failed.ok&&failed.execution_trace.target_failed&&!failed.native_insertion_observed,'PHP failure has a signed failed trace and remains a failed smoke');
 check((await run(`echo wp_json_encode(get_post_status(${failure.id}));`))==='draft','Failed PHP is actually disabled before the next request');
 const backdate={...p,signed:p.signed.replace(/^\d+/,String(Math.floor(Date.now()/1000)-120))},expired=await request(backdate);check(!expired.headers['x-ideapress-probe'],'Expired or tampered challenge is not acknowledged');
 console.log('WORDPRESS_SMOKE_PASSED: '+assertions+' assertions; real frontend requests, comment optimizer, signed proof, PHP 8.1 and negative controls.');
}finally{await runtime[Symbol.asyncDispose]();}
