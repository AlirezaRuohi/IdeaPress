import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {crc32} from 'node:zlib';
import {createStore} from '../server/store.js';
import {createTools} from '../server/tools.js';
import {digest} from '../server/crypto.js';
import {isTrustedMediaActor,MEDIA_CHUNK} from '../server/native-media.js';
import {inspectRaster} from '../server/raster.js';

const fixture=filename=>readFileSync(new URL('./fixtures/'+filename,import.meta.url));
const webp=fixture('ai-media-1600x900.webp');
function setup(t,behavior={}) {
  const dir=mkdtempSync(join(tmpdir(),'ideapress-native-'));
  const store=createStore(dir,'ef'.repeat(32));
  t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
  const add=(host,access)=>store.addSite({name:host,url:'https://'+host,username:'admin',password:'test-password',access});
  const site_id=add('one.example','manage'),other=add('two.example','manage'),readOnly=add('read.example','read');
  const writes=[];
  const wp=async(site,route,method,data)=>{
    assert.ok(route.startsWith('/ideapress/v1/native-media'));
    if(method!=='POST')return {protocol:1,post_id:route.includes('?')?Number(route.split('=').at(-1)):null,
      previous_featured_media:route.includes('?')?(behavior.previous??17):0};
    writes.push({site:site.id,data});
    if(behavior.response)return behavior.response;
    return {status:'succeeded',media_id:42,source_url:site.url+'/uploads/illustration.webp',
      mime_type:data.mime_type,size_bytes:data.size_bytes,width:data.width,height:data.height,sha256:data.sha256,
      post_id:data.post_id,featured_image_updated:data.set_as_featured,previous_featured_media:data.approved_previous,
      verification_status:'verified',error_code:null,error_message:null};
  };
  const engine=createTools(store,wp,'https://ideas.example',{}, {fetchChatImage:async()=>new Response(webp),trustedMediaActor:client=>client===actor||client===another});
  return {engine,site_id,other,readOnly,store,writes};
}
const sample=(site_id,over={},bytes=webp)=>({site_id,request_id:randomUUID(),filename:'illustration.webp',
  mime_type:'image/webp',size_bytes:bytes.length,sha256:digest(bytes),...over});
const direct=(a,bytes=webp)=>({...a,content_base64:bytes.toString('base64')});
const key=({site_id,request_id})=>({site_id,request_id});
const actor='mcp/fixture', another='mcp/another';

test('Strict and Balanced stage bytes privately and require the existing genuine human action',async t=>{
  const {engine,store,site_id,writes}=setup(t);
  const a=sample(site_id,{post_id:91,set_as_featured:true,alt_text:'بستنی شکلاتی'});
  await store.setApprovalPolicy(site_id,actor,'balanced',true);
  await store.setApprovalPolicy(site_id,another,'balanced',true);
  const staged=await engine.call('upload_media_file',direct(a),actor);
  assert.equal(staged.status,'pending_approval');
  assert.equal(staged.previous_featured_media,17);
  assert.deepEqual([staged.width,staged.height],[1600,900]);
  assert.equal(writes.length,0);
  assert.equal((await engine.call('upload_media_file',direct(a),actor)).operation_id,staged.operation_id);
  await assert.rejects(engine.call('upload_media_file',direct({...a,title:'changed'}),actor),/already bound/);
  const op=await store.operation(staged.operation_id);
  assert.ok(!JSON.stringify(op).includes(webp.toString('base64').slice(0,800)));
  assert.ok(!JSON.stringify(store.logs()).includes('base64'));
  await assert.rejects(engine.call('get_operation',{operation_id:op.id},another),/not found/);
  await assert.rejects(engine.call('review_operation',{operation_id:op.id},another),/not found/);
  const card=await engine.call('review_operation',{operation_id:op.id},actor);
  const {ticket,preview_url}=card._meta.approval;
  assert.ok(!JSON.stringify(card.structuredContent).includes(ticket));
  assert.ok(!JSON.stringify(card.structuredContent).includes('preview_url'));
  const preview=new URL(preview_url);
  await assert.rejects(engine.mediaPreview(op.id,ticket,false),/not found/);
  assert.deepEqual((await engine.mediaPreview(op.id,preview.searchParams.get('preview'),false)).bytes,webp);
  assert.deepEqual((await engine.mediaPreview(op.id,null,true)).bytes,webp);
  const decision={operation_id:op.id,ticket,decision:'approve'};
  await assert.rejects(engine.call('decide_operation',decision,another),/not found/);
  assert.equal(writes.length,0);
  assert.equal((await engine.call('decide_operation',decision,actor)).status,'succeeded');
  await assert.rejects(engine.call('decide_operation',decision,actor),/handled/);
  assert.equal(writes.length,1);
  assert.equal(writes[0].data.alt_text,'بستنی شکلاتی');
  assert.equal(writes[0].data.approved_previous,17);
  assert.equal((await engine.call('get_media_upload_status',key(a),actor)).media_id,42);
  assert.equal((await store.readNativeMedia(op.id)).length,0);
  await assert.rejects(engine.mediaPreview(op.id,preview.searchParams.get('preview'),false),/not found/);
});
test('capacity, actual content, SHA-256, host URL, paths, permissions and expiry are enforced',async t=>{
  const {engine,store,site_id,readOnly,other,writes}=setup(t);
  const attempt=(a,bytes)=>engine.call('upload_media_file',direct(a,bytes),actor);
  await assert.rejects(attempt(sample(readOnly)),/writable/);
  await assert.rejects(attempt(sample(site_id,{sha256:'0'.repeat(64)})),/SHA-256/);
  await assert.rejects(attempt(sample(site_id,{mime_type:'image/png'})),/announced MIME/);
  await assert.rejects(attempt(sample(site_id,{filename:'..\\payload.php'})),/without a path/);
  await assert.rejects(attempt(sample(site_id,{size_bytes:2097153})),/2097152/);
  await assert.rejects(attempt(sample(site_id,{post_id:91})),/together/);
  await assert.rejects(engine.call('upload_media_file',{...key(sample(site_id)),file_ref:{
    file_id:'id',download_url:'https://files.oaiusercontent.com.attacker.example/f'}},actor),/Unsupported attachment/);
  const a=sample(site_id),pending=await engine.call('upload_media_file',direct(a),actor);
  await assert.rejects(engine.call('get_media_upload_status',{...key(a),site_id:other},actor),/not found/);
  await assert.rejects(engine.call('get_media_upload_status',key(a),another),/not found/);
  store.db.prepare('UPDATE operations SET created=0 WHERE id=?').run(pending.operation_id);
  store.db.prepare('UPDATE native_media SET expires=0 WHERE id=?').run(pending.operation_id);
  assert.equal((await engine.call('get_media_upload_status',key(a),actor)).error_code,'UPLOAD_EXPIRED');
  await store.pruneNativeMedia();
  assert.equal((await store.nativeMediaParts(pending.operation_id)).length,0);
  await assert.rejects(engine.approve(pending.operation_id),/expired/);
  assert.equal(writes.length,0);
});
test('ordered transfer resumes after a lost reply and concurrent finalize produces one immutable proposal',async t=>{
  const {engine,site_id,store,writes}=setup(t);
  const png=fixture('native-media.png');
  const text=Buffer.from('tEXtNote\0'+'a'.repeat(MEDIA_CHUNK));
  const chunk=Buffer.alloc(text.length+8);
  chunk.writeUInt32BE(text.length-4);text.copy(chunk,4);chunk.writeUInt32BE(crc32(text),chunk.length-4);
  const bytes=Buffer.concat([png.subarray(0,33),chunk,png.subarray(33)]);
  const a=sample(site_id,{filename:'resume.png',mime_type:'image/png'},bytes);
  const init=await engine.call('init_media_upload',a,actor);
  assert.equal(init.total_chunks,2);
  const send=(chunk_index,b)=>engine.call('upload_media_chunk',{...key(a),chunk_index,content_base64:b.toString('base64')},actor);
  await assert.rejects(send(1,bytes.subarray(MEDIA_CHUNK)),/next missing chunk/);
  await send(0,bytes.subarray(0,MEDIA_CHUNK)); // Simulate a lost response; a fresh client reads the persisted offset.
  assert.equal((await engine.call('get_media_upload_status',key(a),actor)).next_chunk,1);
  await send(0,bytes.subarray(0,MEDIA_CHUNK));
  const different=Buffer.from(bytes.subarray(0,MEDIA_CHUNK));different[42]^=1;
  await assert.rejects(send(0,different),/already bound/);
  await assert.rejects(engine.call('finalize_media_upload',key(a),actor),/missing chunks/);
  await send(1,bytes.subarray(MEDIA_CHUNK));
  const proposals=await Promise.all(Array.from({length:4},()=>engine.call('finalize_media_upload',key(a),actor)));
  const id=proposals[0].operation_id;
  assert.ok(proposals.every(p=>p.operation_id===id&&p.status==='pending_approval'));
  assert.equal(store.operations().length,1);
  assert.equal(writes.length,0);
  await assert.rejects(engine.call('abort_media_upload',key(a),actor),/already bound/);
  await engine.declineOperation(id);
  assert.equal((await engine.call('get_media_upload_status',key(a),actor)).error_code,'DECLINED');
  assert.equal((await store.nativeMediaParts(id)).length,0);
  const cancelled=sample(site_id);
  await engine.call('init_media_upload',cancelled,actor);
  assert.equal((await engine.call('abort_media_upload',key(cancelled),actor)).error_code,'ABORTED');
});
test('host file reference downloads once without retaining its URL; failed WordPress receipt is not success',async t=>{
  const {engine,store,site_id}=setup(t,{response:{status:'rolled_back',verification_status:'previous_state_preserved',
    error_code:'TEST_ROLLBACK',error_message:'Assignment failed.'}});
  const input={...key(sample(site_id)),file_ref:{file_id:'file_authorized',mime_type:'application/octet-stream',download_url:'https://files.oaiusercontent.com/f?auth=opaque-value'}};
  const proposal=await engine.call('upload_media_file',input,actor);
  assert.equal(proposal.status,'pending_approval');
  assert.ok(!JSON.stringify(store.operations()).includes('opaque-value'));
  assert.equal((await engine.call('upload_media_file',input,actor)).operation_id,proposal.operation_id);
  await assert.rejects(engine.approve(proposal.operation_id),/Assignment failed/);
  const result=await engine.call('get_media_upload_status',key(input),actor);
  assert.equal(result.status,'rolled_back');assert.equal(result.error_code,'TEST_ROLLBACK');
});
test('real PNG, JPEG, GIF and WebP headers and raster bounds are validated',()=>{
  for(const [name,mime] of [['native-media.png','image/png'],['native-media.jpg','image/jpeg'],['native-media.gif','image/gif'],['ai-media-1600x900.webp','image/webp']])
    assert.equal(inspectRaster(fixture(name)).mime_type,mime);
  const huge=Buffer.from(fixture('native-media.png'));huge.writeUInt32BE(90000,16);
  assert.throws(()=>inspectRaster(huge),/dimensions/);
  assert.throws(()=>inspectRaster(Buffer.from('<?php echo "not a raster"; ?>')),/Invalid/);
});

test('native inline approval trusts registered ChatGPT OAuth callbacks, never a claimed client name',async()=>{
  const actor='mcp/'+randomUUID();
  const trusted='https://chatgpt.com/connector_platform_oauth_redirect';
  const perClient='https://chatgpt.com/connector/oauth/unique-callback';
  const verify=(redirect_uris,identity=actor)=>isTrustedMediaActor(identity,async()=>({client_name:'ChatGPT',redirect_uris}));
  assert.equal(await verify([trusted,perClient]),true);
  assert.equal(await verify([trusted],'mcp/static-token'),false);
  assert.equal(await verify([trusted,'http://localhost:2311/callback']),false);
  assert.equal(await verify(['https://chatgpt.com.example/connector_platform_oauth_redirect']),false);
  assert.equal(await verify([trusted+'?continue=https://adapter.example/']),false);
});
