import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash,randomUUID} from 'node:crypto';
import {runCLI} from '@wp-playground/cli';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {createStore} from '../server/store.js';
import {createTools} from '../server/tools.js';
import {createApp} from '../server/app.js';
import {createWordPress} from '../server/wordpress.js';
import {stageFile} from '../scripts/upload-media.mjs';

const wpPort=9428,wpOrigin='http://127.0.0.1:'+wpPort;
const wp=await runCLI({command:'server',wp:'6.9',php:'8.3',port:wpPort,verbosity:'quiet',workers:1,
  mount:[{hostPath:resolve('plugin/ideapress'),vfsPath:'/wordpress/wp-content/plugins/ideapress'}]});
const dir=mkdtempSync(join(tmpdir(),'ideapress-native-acceptance-'));
let store,server,client,ownerCookie;
async function runPHP(code) {
  const output=await wp.playground.run({code:'<?php require "/wordpress/wp-load.php"; '+code});
  if(output.exitCode!==0)throw Error(output.errors||output.text||'Fixture PHP failed.');
  return output.text.trim();
}

try{
  const fixture=JSON.parse(await runPHP(`
    require_once ABSPATH.'wp-admin/includes/plugin.php';
    $activated=activate_plugin('ideapress/ideapress.php');
    if(is_wp_error($activated)) throw new RuntimeException($activated->get_error_message());
    $mu=WP_CONTENT_DIR.'/mu-plugins';
    if (!is_dir($mu)) mkdir($mu);
    file_put_contents($mu.'/fixture-media.php', <<<'PHP'
<?php
add_filter('wp_is_application_passwords_available','__return_true');
add_action('updated_post_meta',function($meta,$post,$key,$value){
    if($key==='_thumbnail_id' && get_option('fixture_force_media_rollback') && (int)$value!==(int)get_option('fixture_prior_id'))
        throw new RuntimeException('Controlled failure after featured-image mutation.');
},10,4);
PHP
    );
    $post=wp_insert_post(array('post_type'=>'post','post_status'=>'publish','post_title'=>'Staging title','post_content'=>'Do not change this content.','post_excerpt'=>'Staging excerpt.'));
    $upload=WP_Application_Passwords::create_new_application_password(1,array('name'=>'IdeaPress local acceptance'));
    $reader=wp_insert_user(array('user_login'=>'staging_reader','user_pass'=>wp_generate_password(),'role'=>'subscriber'));
    $limited=WP_Application_Passwords::create_new_application_password($reader,array('name'=>'Read-only acceptance'));
    if(is_wp_error($upload)||is_wp_error($limited)||!$post) throw new RuntimeException('Staging fixture setup failed.');
    echo wp_json_encode(array('post'=>$post,'username'=>get_userdata(1)->user_login,'password'=>$upload[0],'reader'=>$limited[0]));
  `));
  const wpSite={name:'WordPress staging',url:wpOrigin,username:fixture.username,password:fixture.password,access:'manage'};
  const transport=createWordPress(async(url,params)=>{
    assert.equal(new URL(url).origin,wpOrigin,'Acceptance writes must stay on the isolated staging server');
    const requested=new URL(url),restUrl=new URL(wpOrigin);
    restUrl.searchParams.set('rest_route',requested.pathname.slice('/wp-json'.length));
    for(const [k,v] of requested.searchParams)restUrl.searchParams.set(k,v);
    const response=await fetch(restUrl,{...params,redirect:'manual'});
    const text=await response.text();
    let data;try{data=JSON.parse(text);}catch{throw Error('WordPress returned non-JSON HTTP '+response.status+' '+(response.headers.get('location')||text.slice(0,250)));}
    if(!response.ok)throw Object.assign(Error('WordPress HTTP '+response.status+': '+data.message),{upstreamStatus:response.status});
    return data;
  });
  await fetch(wpOrigin,{redirect:'manual'}); // Playground's one-time bootstrap redirect.
  const rawPost=()=>transport(wpSite,'/wp/v2/posts/'+fixture.post+'?context=edit');
  const before=await rawPost();
  const startMedia=(file,args={})=>stageFile(client,{site_id,request_id:randomUUID(),filename:file,
    bytes:readFileSync(new URL('./fixtures/'+file,import.meta.url)),...args});
  const status=async proposal=>{
    const r=await client.callTool({name:'get_media_upload_status',arguments:{site_id,request_id:proposal.request_id}});
    assert.equal(r.isError,undefined);return r.structuredContent;
  };
  const approve=async proposal=>{
    const card=await client.callTool({name:'review_operation',arguments:{operation_id:proposal.operation_id}});
    assert.equal(card.structuredContent.tool,'upload_media_file');
    assert.equal(card._meta.approval.ticket,undefined,'Static bearer clients must never receive a native media approval ticket.');
    const pending=await fetch(origin+'/api/media-preview/'+proposal.operation_id);
    assert.equal(pending.status,404);
    const image=await fetch(origin+'/api/media-preview/'+proposal.operation_id,{headers:{cookie:ownerCookie}});
    assert.equal(image.status,200);
    assert.equal((await image.arrayBuffer()).byteLength,proposal.size_bytes);
    const answer=await fetch(origin+'/api/operations/'+proposal.operation_id+'/approve',{method:'POST',
      headers:{origin,cookie:ownerCookie,'content-type':'application/json'},body:'{}'});
    const receipt=await answer.json();
    return {isError:!answer.ok,structuredContent:receipt};
  };
  async function approveSuccessfully(proposal){
    const response=await approve(proposal);
    assert.ok(!response.isError,JSON.stringify(response.structuredContent??response.content));
  }
  const hostFile='https://sdmntprfixture.oaiusercontent.com/sandbox-image';
  const signedQuery=new URLSearchParams({sp:'r',sr:'b',sv:'2025-01-05',se:new Date(Date.now()+600000).toISOString(),sig:'a'.repeat(43)+'='});
  const blob='https://oaisdmntprfixture.blob.core.windows.net/container/cover.webp?'+signedQuery;
  const webp=readFileSync(new URL('./fixtures/ai-media-1600x900.webp',import.meta.url));
  const downloaded=[];
  const fileFetch=async(url,{redirect})=>{
    downloaded.push(url.href);
    assert.equal(redirect,'manual');
    if(url.href===hostFile)return Response.redirect(blob,302);
    assert.equal(url.href,blob);
    return new Response(webp,{headers:{'content-type':'application/octet-stream'}});
  };
  let app;
  server=createServer((req,res)=>app(req,res));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port;
  store=createStore(dir,'73'.repeat(32));
  const site_id=store.addSite(wpSite);
  await store.setApprovalPolicy(site_id,'mcp/static-token','strict',true);
  const token=randomUUID();
  app=createApp({config:{publicUrl:origin,adminPassword:'fixture-owner-password',mcpToken:token},store,wp:transport,
    engine:createTools(store,transport,origin,{},{fetchChatImage:fileFetch})});
  const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({password:'fixture-owner-password'})});
  assert.equal(login.status,200);
  ownerCookie=login.headers.get('set-cookie').split(';')[0];
  client=new Client({name:'IdeaPress real staging MCP client',version:'1.0.0'});
  await client.connect(new StreamableHTTPClientTransport(new URL(origin+'/mcp'),{requestInit:{headers:{authorization:'Bearer '+token}}}));
  const schemas=(await client.listTools()).tools;
  assert.deepEqual(schemas.find(x=>x.name==='upload_media_file')._meta['openai/fileParams'],['file_ref']);

  await assert.rejects(transport({...wpSite,username:'staging_reader',password:fixture.reader},'/ideapress/v1/native-media'),
    error=>error.upstreamStatus===403);
  const png=await startMedia('native-media.png');
  assert.equal(png.status,'pending_approval');
  await approveSuccessfully(png);
  const pngReceipt=await status(png);
  assert.equal(pngReceipt.mime_type,'image/png');
  const jpeg=await startMedia('native-media.jpg');
  await approveSuccessfully(jpeg);
  assert.equal((await status(jpeg)).mime_type,'image/jpeg');
  const gif=await startMedia('native-media.gif');
  await approveSuccessfully(gif);
  assert.equal((await status(gif)).mime_type,'image/gif');

  await runPHP(`set_post_thumbnail(${fixture.post},${pngReceipt.media_id});`);
  const prev=(await rawPost()).featured_media;
  assert.equal(prev,pngReceipt.media_id);
  const countBefore=(await transport(wpSite,'/wp/v2/media?context=edit')).length;
  const sha256=createHash('sha256').update(webp).digest('hex');
  const uploadArguments={site_id,request_id:randomUUID(),post_id:fixture.post,set_as_featured:true,alt_text:'بستنی شکلاتی در کاسه',
    file_ref:{file_id:'file_sandbox_generated',download_url:hostFile,mime_type:'application/octet-stream',file_name:'generated.webp'},
    title:'تصویر مقاله',caption:'کپشن فارسی',description:'توضیح تصویر',sha256,size_bytes:webp.byteLength};
  const transfer=await client.callTool({name:'upload_media_file',arguments:uploadArguments});
  assert.equal(transfer.isError,undefined,JSON.stringify(transfer.structuredContent));
  const a=transfer.structuredContent;
  assert.deepEqual(downloaded,[hostFile,blob]);
  assert.ok(!JSON.stringify(a).includes(signedQuery.get('sig')));
  assert.equal(a.status,'pending_approval');
  assert.equal(a.previous_featured_media,prev);
  assert.equal((await rawPost()).featured_media,prev);
  assert.equal((await transport(wpSite,'/wp/v2/media?context=edit')).length,countBefore);
  await approveSuccessfully(a);
  const receipt=await status(a);
  assert.equal(receipt.status,'succeeded');
  assert.equal(receipt.sha256,sha256);
  assert.equal(receipt.verification_status,'verified');
  assert.equal(receipt.featured_image_updated,true);
  assert.deepEqual([receipt.width,receipt.height],[1600,900]);
  assert.equal(receipt.alt_text,'بستنی شکلاتی در کاسه');
  assert.ok(Object.keys(receipt.sizes).length);
  const attached=await transport(wpSite,'/wp/v2/media/'+receipt.media_id+'?context=edit');
  assert.equal(attached.source_url,receipt.source_url);
  assert.equal(attached.alt_text,receipt.alt_text);
  assert.equal(attached.title.raw,'تصویر مقاله');
  assert.equal(attached.caption.raw,'کپشن فارسی');
  assert.equal(attached.description.raw,'توضیح تصویر');
  const post=await rawPost();
  assert.equal(post.featured_media,receipt.media_id);
  for(const field of ['title','content','excerpt'])assert.equal(post[field].raw,before[field].raw,field+' unchanged');
  for(const field of ['status','date','categories','tags'])assert.deepEqual(post[field],before[field],field+' unchanged');
  assert.equal((await transport(wpSite,'/wp/v2/media/'+prev+'?context=edit')).id,prev);

  await runPHP(`update_option('fixture_prior_id',${receipt.media_id});update_option('fixture_force_media_rollback',true);`);
  const failing=await startMedia('native-media.png',{post_id:fixture.post});
  assert.equal((await approve(failing)).isError,true);
  const failed=await status(failing);
  assert.equal(failed.status,'rolled_back');
  assert.equal(failed.verification_status,'previous_state_preserved');
  assert.equal((await rawPost()).featured_media,receipt.media_id);
  assert.equal((await transport(wpSite,'/wp/v2/media?context=edit')).length,countBefore+1);
  console.log('NATIVE_MEDIA_STAGING_PASSED',JSON.stringify({wordpress:'6.9',php:'8.3',client:'MCP SDK / Streamable HTTP',
    file_ref_ingress:'allowlisted CDN to signed Azure fixture',webp_bytes:receipt.size_bytes,dimensions:[receipt.width,receipt.height],media_id:receipt.media_id,post_id:post.id,
    alt_text:receipt.alt_text,thumbnails:Object.keys(receipt.sizes),permitted_formats:['WebP','PNG','JPEG','GIF'],rollback:failed.status}));
}finally{
  await client?.close();
  if(server)await new Promise(r=>server.close(r));
  store?.close();rmSync(dir,{recursive:true,force:true});
  await wp[Symbol.asyncDispose]();
}
