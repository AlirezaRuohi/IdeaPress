import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import Parser from 'php-parser';
const parser=new Parser({parser:{phpVersion:'8.1',suppressErrors:false}});
function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(`${dir}/${x.name}`):[`${dir}/${x.name}`]);}
for(const path of ['playwright.staging.config.js',...walk('server'),...walk('public'),...walk('scripts'),...walk('plugin'),...walk('test'),...walk('cloudflare')]){
 if((path.endsWith('.js')||path.endsWith('.mjs')))execFileSync(process.execPath,['--check',path],{stdio:'inherit'});
 if(path.endsWith('.php')){parser.parseCode(readFileSync(path,'utf8'),path);console.log('PHP parsed:',path);}
}
console.log('JavaScript syntax and PHP 8.1 grammar checks passed.');
