import {parseArgs} from 'node:util';
import {open} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {basename} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {digest} from '../server/crypto.js';
import {inspectRaster} from '../server/raster.js';
import {MAX_UPLOAD} from '../server/uploads.js';

export async function stageFile(client,{site_id,request_id,bytes,filename,post_id,alt_text='',title='',caption='',description=''}) {
  const image=inspectRaster(bytes);
  const ids={site_id,request_id};
  async function call(name,args) {
    const response=await client.callTool({name,arguments:args});
    const data=response.structuredContent??JSON.parse(response.content.find(c=>c.type==='text').text);
    if(response.isError)throw Error(data.error_message||'The MCP request failed.');
    return data;
  }
  let status=await call('init_media_upload',{
    ...ids,filename,mime_type:image.mime_type,size_bytes:bytes.length,sha256:digest(bytes),
    ...(post_id?{post_id,set_as_featured:true}:{}),alt_text,title,caption,description,
  });
  if(status.phase==='receiving'){
    for(let index=status.next_chunk;index<status.total_chunks;index++){
      const start=index*status.chunk_size;
      await call('upload_media_chunk',{...ids,chunk_index:index,content_base64:bytes.subarray(start,start+status.chunk_size).toString('base64')});
    }
  }
  if(status.phase==='receiving'||status.phase==='sealed')status=await call('finalize_media_upload',ids);
  return status;
}
async function main() {
  const {values:v}=parseArgs({options:{
    endpoint:{type:'string'},site:{type:'string'},file:{type:'string'},'request-id':{type:'string'},
    'post-id':{type:'string'},alt:{type:'string'},title:{type:'string'},caption:{type:'string'},description:{type:'string'},
  }});
  const endpoint=new URL(v.endpoint||process.env.IDEAPRESS_MCP_URL||'http://127.0.0.1:3100/mcp');
  const authorization=process.env.IDEAPRESS_MCP_TOKEN;
  if(endpoint.pathname!=='/mcp'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||
    (endpoint.protocol!=='https:'&&!(endpoint.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname))))
    throw Error('Use your HTTPS MCP endpoint, or a loopback HTTP server.');
  if(!authorization||!v.site||!v.file)throw Error('Set IDEAPRESS_MCP_TOKEN and pass --site and --file.');
  const descriptor=await open(v.file,'r');
  let bytes;
  try{
    const stat=await descriptor.stat();
    if(!stat.isFile()||stat.size<16||stat.size>MAX_UPLOAD)throw Error('Select a regular raster file up to 2 MiB.');
    const buffer=Buffer.alloc(MAX_UPLOAD+1);
    let length=0;
    while(length<buffer.length){
      const {bytesRead}=await descriptor.read(buffer,length,buffer.length-length,length);
      if(!bytesRead)break;
      length+=bytesRead;
    }
    if(length>MAX_UPLOAD)throw Error('The file exceeds 2 MiB.');
    bytes=buffer.subarray(0,length);
  }finally{await descriptor.close();}
  const request_id=v['request-id']??randomUUID();
  const post_id=v['post-id']===undefined?undefined:Number(v['post-id']);
  if(post_id!==undefined&&(!Number.isSafeInteger(post_id)||post_id<1))throw Error('Invalid post ID.');
  console.error('IdeaPress request ID '+request_id+' (reuse --request-id to resume).');
  const client=new Client({name:'IdeaPress binary media adapter',version:'0.12.1'});
  try {
    await client.connect(new StreamableHTTPClientTransport(endpoint,{requestInit:{headers:{authorization:'Bearer '+authorization},redirect:'error'}}));
    const result=await stageFile(client,{site_id:v.site,request_id,bytes,filename:basename(v.file),post_id,
      alt_text:v.alt,title:v.title,caption:v.caption,description:v.description});
    console.log(JSON.stringify(result,null,2));
    if(result.status==='failed')process.exitCode=1;
  } finally { await client.close(); }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
