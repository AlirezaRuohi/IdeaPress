import {runCLI} from '@wp-playground/cli';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const runtime=await runCLI({command:'server',wp:'6.9',php:'8.3',port:9404,verbosity:'quiet',workers:1,mount:[{hostPath:resolve('plugin/ideapress'),vfsPath:'/wordpress/wp-content/plugins/ideapress'}]});
try{
 const setup=await runtime.playground.run({code:"<?php require '/wordpress/wp-load.php';require_once ABSPATH.'wp-admin/includes/plugin.php';wp_set_current_user(1);$r=activate_plugin('ideapress/ideapress.php');if(is_wp_error($r))throw new Exception('Plugin activation failed');"});assert.equal(setup.exitCode,0);
 for(const [name,marker] of [['wordpress-connection-run.php','WORDPRESS_CONNECTION_PASSED'],['wordpress-connection-nonrest.php','WORDPRESS_CONNECTION_NONREST_PASSED']]){
  const r=await runtime.playground.run({code:readFileSync(resolve('test',name),'utf8')});console.log(r.text);assert.equal(r.exitCode,0);assert(r.text.includes(marker));
 }
}finally{await runtime[Symbol.asyncDispose]();}
