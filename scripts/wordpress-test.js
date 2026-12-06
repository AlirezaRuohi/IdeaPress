import { runCLI } from '@wp-playground/cli';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const runtime=await runCLI({command:'server',wp:'6.9',php:'8.3',port:9401,verbosity:'quiet',workers:1,mount:[{hostPath:resolve('plugin/ideapress'),vfsPath:'/wordpress/wp-content/plugins/ideapress'}]});
try {
 const result=await runtime.playground.run({code:readFileSync(resolve('test/wordpress.php'),'utf8')});
 console.log(result.text);
 if(result.errors)console.error(result.errors);
 assert.equal(result.exitCode,0,'PHP process exit');
 assert.match(result.text,/WORDPRESS_INTEGRATION_PASSED/);
} finally {await runtime[Symbol.asyncDispose]();}
