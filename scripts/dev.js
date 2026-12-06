import { parseArgs } from 'node:util';
const {values}=parseArgs({options:{host:{type:'string'},port:{type:'string'},strictPort:{type:'boolean'}}});
if(values.host)process.env.HOST=values.host;
if(values.port){process.env.PORT=values.port;process.env.PUBLIC_URL=`http://${values.host || 'localhost'}:${values.port}`;}
await import('../server/index.js');
