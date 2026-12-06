import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {zipSync} from 'fflate';
const root=resolve('plugin/ideapress'),files={};
function visit(directory,prefix='ideapress'){for(const item of readdirSync(directory,{withFileTypes:true})){const path=resolve(directory,item.name),key=prefix+'/'+item.name;if(item.isSymbolicLink())throw Error('Bridge assets cannot contain symlinks');if(item.isDirectory())visit(path,key);else if(item.isFile())files[key]=new Uint8Array(readFileSync(path));}}
visit(root);writeFileSync('public/ideapress-bridge.zip',zipSync(files));console.log('Installable Bridge asset prepared.');
