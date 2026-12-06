import {runCLI} from '@wp-playground/cli';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
const zip=join(tmpdir(),'ideapress-elementor-3.31.2.zip');
const wpcodeZip=join(tmpdir(),'ideapress-wpcode-2.3.9.zip');
if(!existsSync(wpcodeZip)){const r=await fetch('https://downloads.wordpress.org/plugin/insert-headers-and-footers.2.3.9.zip',{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('Official WPCode download failed: '+r.status);writeFileSync(wpcodeZip,new Uint8Array(await r.arrayBuffer()));}
if(!existsSync(zip)){const r=await fetch('https://downloads.wordpress.org/plugin/elementor.3.31.2.zip',{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('Official Elementor download failed: '+r.status);writeFileSync(zip,new Uint8Array(await r.arrayBuffer()));}
const commerceZip=join(tmpdir(),'ideapress-woocommerce-10.3.8.zip');
if(!existsSync(commerceZip)){const r=await fetch('https://downloads.wordpress.org/plugin/woocommerce.10.3.8.zip',{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('Official WooCommerce download failed: '+r.status);writeFileSync(commerceZip,new Uint8Array(await r.arrayBuffer()));}
const runtime=await runCLI({command:'server',wp:'6.9',php:'8.3',port:9402,verbosity:'quiet',workers:1,mount:[{hostPath:resolve('plugin/ideapress'),vfsPath:'/wordpress/wp-content/plugins/ideapress'}]});
try{
 await runtime.playground.writeFile('/tmp/elementor.zip',readFileSync(zip));
 await runtime.playground.writeFile('/tmp/wpcode.zip',readFileSync(wpcodeZip));
 await runtime.playground.writeFile('/tmp/woocommerce.zip',readFileSync(commerceZip));
 for(const version of ['1.0','2.0']){
  await runtime.playground.writeFile('/tmp/ideapress-fixture-plugin-'+version+'.zip',zipSync({'ideapress-fixture/ideapress-fixture.php':strToU8('<?php\n/*\nPlugin Name: IdeaPress Fixture\nVersion: '+version+'\n*/\n')}));
  await runtime.playground.writeFile('/tmp/ideapress-fixture-theme-'+version+'.zip',zipSync({'ideapress-fixture/style.css':strToU8('/*\nTheme Name: IdeaPress Fixture\nVersion: '+version+'\n*/'),'ideapress-fixture/index.php':strToU8('<?php echo "Fixture";')}));
 }
 for(const [file,marker] of [['wordpress-advanced.php','ELEMENTOR_INSTALLED'],['wordpress-advanced-run.php','WORDPRESS_ADVANCED_PASSED'],['wordpress-platform-run.php','WORDPRESS_PLATFORM_PASSED'],['wordpress-snippets-run.php','WORDPRESS_NATIVE_PASSED'],['wordpress-development-setup.php','WORDPRESS_DEVELOPMENT_SETUP'],['wordpress-development-run.php','WORDPRESS_DEVELOPMENT_PASSED'],['wordpress-migration-run.php','WORDPRESS_MIGRATION_PASSED'],['wordpress-connection-run.php','WORDPRESS_CONNECTION_PASSED'],['wordpress-connection-nonrest.php','WORDPRESS_CONNECTION_NONREST_PASSED'],['wordpress-hooks-setup.php','WORDPRESS_HOOKS_SETUP_PASSED']]){
  let result;try{result=await runtime.playground.run({code:readFileSync(resolve('test',file),'utf8')});}catch(error){console.error(error.message.split('=== Stderr ===')[0]);process.exitCode=1;break;}console.log(result.text);if(result.errors)console.error(result.errors);assert.equal(result.exitCode,0);assert(result.text.includes(marker));
 }
 if(!process.exitCode)for(const context of ['frontend','admin','ajax','rest','cron','xmlrpc']){
  const prelude={frontend:'',admin:"define('WP_ADMIN',true);",ajax:"define('DOING_AJAX',true);define('WP_ADMIN',true);",rest:"$_GET['rest_route']='/fixture';$_SERVER['REQUEST_URI']='/index.php/wp-json/fixture';",cron:"define('DOING_CRON',true);",cli:"define('WP_CLI',true);",xmlrpc:"define('XMLRPC_REQUEST',true);"}[context];
  const code='<?php $fixture_context='+JSON.stringify(context)+';'+prelude+'?>'+readFileSync(resolve('test/wordpress-hooks-run.php'),'utf8');const result=await runtime.playground.run({code});console.log(result.text);assert.equal(result.exitCode,0);assert(result.text.includes('WORDPRESS_HOOKS_CONTEXT_PASSED'));
 }
 if(!process.exitCode){
  const setup=await runtime.playground.run({code:readFileSync(resolve('test/wordpress-hook-fatal-setup.php'),'utf8')});assert.equal(setup.exitCode,0);assert(setup.text.includes('WORDPRESS_HOOK_FATAL_SETUP'));
  let observed=false;try{const r=await runtime.playground.run({code:"<?php require '/wordpress/wp-load.php';"});observed=r.exitCode!==0&&r.text.includes('native hook fatal fixture');}catch(e){observed=e.message.includes('native hook fatal fixture');}assert(observed,'Early custom PHP hook fatal must fail its isolated request');
  const recovery=await runtime.playground.run({code:readFileSync(resolve('test/wordpress-hook-fatal-recovery.php'),'utf8')});console.log(recovery.text);assert.equal(recovery.exitCode,0);assert(recovery.text.includes('WORDPRESS_HOOK_FATAL_RECOVERY'));
 }
 if(!process.exitCode){
  let fatalObserved=false;
  try{const r=await runtime.playground.run({code:readFileSync(resolve('test/wordpress-snippets-fatal.php'),'utf8')});fatalObserved=r.exitCode!==0&&r.text.includes('native fatal fixture');}catch(e){fatalObserved=e.message.includes('native fatal fixture');}
  assert(fatalObserved,'Deliberate fatal PHP fixture must fail its isolated request');
  const recovery=await runtime.playground.run({code:readFileSync(resolve('test/wordpress-snippets-recovery.php'),'utf8')});console.log(recovery.text);assert.equal(recovery.exitCode,0);assert(recovery.text.includes('WORDPRESS_NATIVE_RECOVERY_PASSED'));
 }
}finally{await runtime[Symbol.asyncDispose]();}
