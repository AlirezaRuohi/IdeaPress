import {z} from 'zod';
import {digest} from './crypto.js';
import {attachment,downloadChatImage} from './chat-images.js';
import {MAX_UPLOAD} from './uploads.js';
import {inspectRaster,rasterTypes} from './raster.js';

export const mediaTool='upload_media_file';
export const MEDIA_CHUNK=256*1024;
const MAX_INLINE=512*1024;
const hash=z.string().regex(/^[a-f0-9]{64}$/);
const positive=z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const address={site_id:z.string().uuid(),request_id:z.string().uuid()};
const metadata={
  filename:z.string().min(1).max(180).optional(),
  mime_type:z.enum(Object.keys(rasterTypes)).optional(),
  size_bytes:positive.max(MAX_UPLOAD).optional(),sha256:hash.optional(),
  alt_text:z.string().max(2000).default(''),title:z.string().max(500).default(''),
  caption:z.string().max(5000).default(''),description:z.string().max(10000).default(''),
  post_id:positive.optional(),set_as_featured:z.boolean().default(false),
};
const base64=n=>z.string().min(4).max(Math.ceil(n/3)*4);
const fail=(code,message,status=400)=>Object.assign(Error(message),{code,status});
const expired=()=>fail('UPLOAD_EXPIRED','This media transfer expired. Start a new request with a new ID.',410);
const conflict=()=>fail('REQUEST_CONFLICT','This request ID is already bound to a different file or operation.',409);
const absent=()=>fail('UPLOAD_NOT_FOUND','Media transfer not found.',404);

function decoded(value,limit) {
  const bytes=Buffer.from(value,'base64');
  if(!bytes.length||bytes.length>limit||bytes.toString('base64')!==value)
    throw fail('INVALID_BASE64','Use canonical Base64 within the tool byte limit.');
  return bytes;
}
function manifest(args, file=null) {
  const {site_id,request_id,content_base64,file_ref,...m}=args;
  if(!!m.post_id!==m.set_as_featured)throw fail('INVALID_TARGET','Provide post_id and set_as_featured together.');
  if(m.filename&&(/[\x00-\x1f\x7f/\\:]/.test(m.filename)||m.filename==='.'||m.filename==='..'))
    throw fail('INVALID_FILENAME','Provide a filename without a path.');
  if(!file&&(!m.sha256||!m.size_bytes||!m.mime_type||!m.filename))
    throw fail('MISSING_MANIFEST','Provide filename, MIME, byte length and SHA-256 for binary transfers.');
  return {...m,post_id:m.post_id??null,...(file?{file_id:file.file_id}:{})};
}
function verified(bytes,m) {
  if(bytes.length!==m.size_bytes||digest(bytes)!==m.sha256)
    throw fail('FILE_INTEGRITY','The bytes do not match the staged byte length and SHA-256.',422);
  const image=inspectRaster(bytes);
  if(image.mime_type!==m.mime_type)
    throw fail('MIME_MISMATCH','Image content does not match the announced MIME type.',415);
  return image;
}

function resultFields(m,request_id,operation_id=null) {
  return {
    operation_id,request_id,media_id:null,source_url:null,mime_type:m.mime_type,size_bytes:m.size_bytes,
    width:m.width??null,height:m.height??null,sha256:m.sha256,post_id:m.post_id,
    featured_image_updated:false,previous_featured_media:m.approved_previous??null,
    verification_status:'pending',error_code:null,error_message:null,
  };
}

export async function isTrustedMediaActor(actor,getClient) {
  if(!/^mcp\/[a-f0-9-]{36}$/i.test(actor))return false;
  const client=await getClient(actor.slice(4));
  const callbacks=client?.redirect_uris;
  // Private MCP Apps metadata is protected by the host. Do not give bearer
  // clients with local or self-controlled callbacks a human approval ticket.
  return Array.isArray(callbacks)&&callbacks.length>0&&callbacks.every(uri=>{
    try {
      const u=new URL(uri);
      return u.origin==='https://chatgpt.com'&&!u.username&&!u.password&&!u.search&&!u.hash&&
        (u.pathname==='/connector_platform_oauth_redirect'||/^\/connector\/oauth\/[\w-]+$/.test(u.pathname));
    }catch{return false;}
  });
}

export function registerNativeMedia({add,store,onSite,publicUrl,platform,trustedCardActor}) {
  const find=async(a,actor)=>await store.nativeMedia(a.site_id,actor,a.request_id);
  async function access(a) {
    if((await store.site(a.site_id)).access==='read')throw fail('READ_ONLY_CONNECTION','Upload requires a writable connection.',403);
  }
  async function snapshot(a) {
    const path='/ideapress/v1/native-media'+(a.post_id?'?post_id='+a.post_id:'');
    let data;
    try { data=await onSite(a,path); }
    catch(error){
      if(error.upstreamStatus===404)throw fail('BRIDGE_UPGRADE_REQUIRED','Upgrade the WordPress Bridge to 0.8.0 or later.',409);
      if([401,403].includes(error.upstreamStatus))throw fail('WORDPRESS_MEDIA_FORBIDDEN','The WordPress user cannot upload or edit the selected post.',403);
      throw error;
    }
    if(data?.protocol!==1||data.post_id!==(a.post_id??null)||
      !Number.isSafeInteger(data.previous_featured_media)||data.previous_featured_media<0)
      throw fail('BRIDGE_UPGRADE_REQUIRED','Native media requires IdeaPress Bridge 0.8.0 or later and upload permission.',409);
    return data;
  }
  async function start(a,actor,m) {
    await store.pruneNativeMedia();
    const old=await find(a,actor);
    if(!old)await snapshot(m.post_id?{site_id:a.site_id,post_id:m.post_id}:{site_id:a.site_id});
    const row=old??await store.startNativeMedia(a.site_id,actor,a.request_id,m);
    if(!row)throw fail('MEDIA_CAPACITY','Too many files are staged. Finish or abort a transfer.',429);
    if(JSON.stringify(m)!==row.manifest)throw conflict();
    return row;
  }
  async function status(row) {
    if(!row)throw absent();
    const op=await store.nativeMediaOperation(row.id);
    if(op){
      const saved=op.result?JSON.parse(op.result):null;
      const fields=resultFields(op.args,row.request_id,op.id);
      if(op.status==='succeeded')return saved;
      if(op.status==='failed')return saved?.result??{...fields,status:'failed',verification_status:'unknown',error_code:'EXECUTION_FAILED',error_message:saved?.message??'Check the WordPress result.'};
      if(op.status==='executing')return {...fields,status:'uploading'};
      if(op.status==='pending'&&op.created>Date.now()-1800000)
        return {...fields,status:'pending_approval',approval_url:publicUrl+'/#approvals',review_tool:'review_operation',expires_at:new Date(op.created+1800000).toISOString()};
      return {...fields,status:'failed',verification_status:'not_attempted',error_code:op.status==='declined'?'DECLINED':'UPLOAD_EXPIRED',error_message:op.status==='declined'?'Owner declined the request.':'The proposal has expired.'};
    }
    const fields=resultFields(JSON.parse(row.manifest),row.request_id);
    if(row.state==='aborted'||row.expires<=Date.now())
      return {...fields,status:'failed',verification_status:'not_attempted',error_code:row.state==='aborted'?'ABORTED':'UPLOAD_EXPIRED',error_message:'The staged transfer is closed.'};
    const chunks=await store.nativeMediaParts(row.id);
    return {...fields,status:'uploading',phase:row.state,chunk_size:MEDIA_CHUNK,next_chunk:chunks.length,
      total_chunks:Math.ceil(row.bytes/MEDIA_CHUNK),expires_at:new Date(row.expires).toISOString()};
  }
  async function append(row,index,bytes) {
    const size=Math.min(MEDIA_CHUNK,row.bytes-index*MEDIA_CHUNK);
    if(size<=0||bytes.length!==size)throw fail('CHUNK_SIZE','Chunk length does not match the upload manifest.');
    const sha=digest(bytes);
    if(await store.appendNativeMedia(row.id,index,sha,bytes))return;
    const prior=(await store.nativeMediaParts(row.id))[index];
    if(prior?.sha256===sha)return;
    if(await store.nativeMediaOperation(row.id))throw conflict();
    if(prior)throw conflict();
    if(row.expires<=Date.now())throw expired();
    throw fail('CHUNK_ORDER','Send the next missing chunk reported by get_media_upload_status.',409);
  }
  async function finalize(row,actor) {
    if(await store.nativeMediaOperation(row.id))return status(row);
    if(row.state==='aborted'||row.expires<=Date.now())throw expired();
    const bytes=await store.readNativeMedia(row.id);
    if(bytes.length!==row.bytes)throw fail('UPLOAD_INCOMPLETE','Send all missing chunks before finalizing.',409);
    const m=JSON.parse(row.manifest),image=verified(bytes,m);
    const before=await snapshot({site_id:row.site_id,post_id:m.post_id});
    if(row.state==='receiving'&&!await store.sealNativeMedia(row.id)){
      const fresh=await store.nativeMediaById(row.id);
      if(fresh?.state!=='sealed'||fresh.expires<=Date.now())throw expired();
    }
    const {file_id,...fields}=m;
    const stem=m.filename.replace(/\.[^.]+$/,'').replace(/^[. ]+|[. ]+$/g,'').slice(0,120);
    const filename=(stem||'image')+'.'+rasterTypes[image.mime_type];
    const args={...fields,...image,filename,site_id:row.site_id,request_id:row.request_id,
      upload_id:row.id,approved_previous:before.previous_featured_media};
    if(await store.proposeNativeMedia(row.site_id,mediaTool,row.id,args,digest(JSON.stringify(before)),before))
      await store.audit(row.site_id,mediaTool,'proposed','',actor);
    return status(row);
  }
  async function immediate(a,actor) {
    if(!!a.file_ref===!!a.content_base64)throw fail('EXACTLY_ONE_SOURCE','Choose a host file reference or inline bytes.');
    const input=manifest(a,a.file_ref);
    const old=await find(a,actor);
    if(old&&a.file_ref){
      const m=JSON.parse(old.manifest);
      if(Object.entries(input).some(([key,value])=>value!==undefined&&value!==m[key]))throw conflict();
      if(await store.nativeMediaOperation(old.id))return status(old);
      if(old.expires<=Date.now()||old.state==='aborted')throw expired();
    }
    const bytes=a.file_ref?await downloadChatImage(a.file_ref,platform.fetchChatImage):decoded(a.content_base64,MAX_INLINE);
    const image=inspectRaster(bytes);
    const refMime=a.file_ref?.mime_type?.split(';',1)[0].trim().toLowerCase();
    const suppliedMime=refMime&&!['application/octet-stream','binary/octet-stream'].includes(refMime)?refMime:undefined;
    const suppliedName=a.file_ref?.file_name?.replace(/[^\p{L}\p{N} ._-]/gu,'').slice(0,160).trim();
    const m={
      ...input,filename:input.filename??(suppliedName||'chat-image.'+rasterTypes[image.mime_type]),
      mime_type:input.mime_type??suppliedMime??image.mime_type,size_bytes:input.size_bytes??bytes.length,
      sha256:input.sha256??digest(bytes),
    };
    verified(bytes,m);
    const row=await start(a,actor,m);
    if(await store.nativeMediaOperation(row.id))return status(row);
    if(row.expires<=Date.now()||row.state==='aborted')throw expired();
    for(let offset=0;offset<bytes.length;offset+=MEDIA_CHUNK)
      await append(row,offset/MEDIA_CHUNK,bytes.subarray(offset,offset+MEDIA_CHUNK));
    return finalize(row,actor);
  }
  async function execute(a) {
    const fields=resultFields(a,a.request_id,a.upload_id);
    try {
      const bytes=await store.readNativeMedia(a.upload_id);
      verified(bytes,a);
      const response=await onSite(a,'/ideapress/v1/native-media','POST',{
        ...a,base64:bytes.toString('base64'),
      });
      if(response?.status==='rolled_back'||response?.status==='failed'){
        throw Object.assign(Error(String(response.error_message||'WordPress did not verify the change.')),{
          operationResult:{...fields,status:response.status,verification_status:response.verification_status,
            error_code:response.error_code,error_message:response.error_message},
        });
      }
      let url;
      try { url=new URL(response?.source_url); } catch {/* validated below */}
      if(response?.status!=='succeeded'||!Number.isSafeInteger(response.media_id)||response.media_id<=0||
        response.mime_type!==a.mime_type||response.sha256!==a.sha256||response.width!==a.width||
        response.height!==a.height||response.size_bytes!==a.size_bytes||response.post_id!==a.post_id||
        response.featured_image_updated!==a.set_as_featured||response.previous_featured_media!==a.approved_previous||
        response.verification_status!=='verified'||!['https:','http:'].includes(url?.protocol)||url.username||url.password)
        throw fail('WORDPRESS_VERIFICATION','WordPress returned an incomplete media receipt. Inspect the Media Library before retrying.',502);
      const metadata=Object.fromEntries(['alt_text','title','caption','description'].map(key=>[key,
        typeof response[key]==='string'?response[key].slice(0,10000):'']));
      const sizes=Object.fromEntries(Object.entries(response.sizes??{}).slice(0,64).flatMap(([name,size])=>
        typeof size?.file==='string'&&Number.isSafeInteger(size.width)&&Number.isSafeInteger(size.height)?
        [[name,{file:size.file.slice(0,255),width:size.width,height:size.height,mime_type:size['mime-type']??null}]]:[]));
      return {...fields,...metadata,sizes,status:'succeeded',media_id:response.media_id,source_url:url.href,
        featured_image_updated:response.featured_image_updated,verification_status:'verified'};
    } catch(error) {
      const safe=error.code?error.message:'WordPress outcome could not be verified. Inspect the destination before retrying.';
      throw Object.assign(Error(error.operationResult?.error_message??safe),{
        code:error.operationResult?.error_code??error.code??'WORDPRESS_UNCERTAIN',operation_id:a.upload_id,
        operationResult:error.operationResult??{...fields,status:'failed',verification_status:'unknown',
          error_code:error.code??'WORDPRESS_UNCERTAIN',error_message:safe},
      });
    }
  }

  const local={actorAware:true,localAction:true,destructive:false,mcpResult:false};
  add(mediaTool,'Stage a verified raster file for human approval. Use a host-provided file_ref or bytes from an adapter (up to 512 KiB inline), never a sandbox path or model-generated Base64. For larger binary files use init_media_upload and upload_media_chunk. Use review_operation for the same upload and optional featured-image assignment. Check get_media_upload_status afterwards.',
    {...address,...metadata,file_ref:attachment.optional(),content_base64:base64(MAX_INLINE).optional()},false,
    async(a,actor)=>{await access(a);return immediate(a,actor);},snapshot,
    {...local,executeApproved:execute,fileParams:['file_ref'],structured:true});
  add('init_media_upload','Reserve a private resumable image transfer up to 2 MiB. A trusted adapter must compute SHA-256 and read the bytes. No changes are made to WordPress.',
    {...address,...metadata,filename:metadata.filename.unwrap(),mime_type:metadata.mime_type.unwrap(),
      size_bytes:metadata.size_bytes.unwrap(),sha256:hash},false,
    async(a,actor)=>{await access(a);return status(await start(a,actor,manifest(a)));},undefined,{...local,structured:true});
  add('upload_media_chunk','Send the next 256 KiB ordered chunk of a previously initialized transfer. Use a binary adapter. An identical replay is safe.',
    {...address,chunk_index:z.number().int().min(0).max(7),content_base64:base64(MEDIA_CHUNK)},false,async(a,actor)=>{
      await access(a);const row=await find(a,actor);if(!row)throw absent();
      await append(row,a.chunk_index,decoded(a.content_base64,MEDIA_CHUNK));return status(row);
    },undefined,{...local,structured:true});
  add('finalize_media_upload','Verify all staged chunks and request human approval once. This call does not upload to WordPress. Open review_operation.',
    address,false,async(a,actor)=>{await access(a);const row=await find(a,actor);if(!row)throw absent();return finalize(row,actor);},undefined,{...local,structured:true});
  add('get_media_upload_status','Read your transfer receipt or the next chunk index. Success means WordPress verified the media and assignment.',
    address,true,async(a,actor)=>{await store.site(a.site_id);return status(await find(a,actor));},undefined,{...local,structured:true});
  add('abort_media_upload','Erase a transfer still receiving chunks. Use the human Decline action for a finalized proposal.',
    address,false,async(a,actor)=>{
      await access(a);const row=await find(a,actor);if(!row)throw absent();
      if(row.state!=='aborted'&&!await store.endNativeMedia(row.id,'aborted','receiving'))throw conflict();
      return status(await find(a,actor));
    },undefined,{...local,structured:true});

  const cleanup=id=>store.endNativeMedia(id,'closed','sealed');
  async function authorize(op,actor) {
    if(op.tool!==mediaTool||actor==='owner')return;
    const row=await store.nativeMediaById(op.id);
    if(row?.actor!==actor||row.site_id!==op.site_id)throw absent();
  }
  function previewUrl(op,actor,policy) {
    const key=store.sealMediaPreview({id:op.id,actor,revision:policy.revision,expires:Math.min(Date.now()+600000,op.created+1800000)});
    return publicUrl+'/api/media-preview/'+op.id+'?preview='+encodeURIComponent(key);
  }
  async function preview(id,token,owner) {
    if(!z.string().uuid().safeParse(id).success)throw absent();
    const op=await store.nativeMediaOperation(id);
    if(op?.tool!==mediaTool||op.status!=='pending'||op.created<=Date.now()-1800000)throw absent();
    await store.site(op.site_id);
    if(!owner){
      let payload;
      if(typeof token==='string'&&token.length<=2000){try{payload=store.openMediaPreview(token);}catch{/* invalid capability */}}
      if(payload?.id!==id||payload.expires<=Date.now())throw absent();
      await authorize(op,payload.actor);
      if(!await trustedCardActor(payload.actor))throw absent();
      const policy=await store.approvalPolicy(op.site_id,payload.actor);
      if(!policy.inline_enabled||policy.revision!==payload.revision)throw absent();
    }
    const bytes=await store.readNativeMedia(id);
    if(!bytes.length)throw absent();
    verified(bytes,op.args);
    return {bytes,mime:op.args.mime_type};
  }
  return {authorize,cleanup,previewUrl,preview};
}
