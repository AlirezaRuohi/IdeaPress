import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {digest} from './crypto.js';
import {MAX_UPLOAD, readUpload} from './uploads.js';

const formats = [
  ['image/png', 'png', b => b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))],
  ['image/jpeg', 'jpg', b => b.subarray(0, 3).equals(Buffer.from([255,216,255]))],
  ['image/gif', 'gif', b => /^GIF8[79]a$/.test(b.subarray(0, 6).toString())],
  ['image/webp', 'webp', b => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP'],
];
const bad = (message, status=400) => Object.assign(new Error(message), {status});

export const attachment = z.object({
  download_url: z.string().min(1).max(8192),
  file_id: z.string().min(1).max(300),
  mime_type: z.string().max(100).optional(),
  file_name: z.string().max(255).optional(),
}).strict();

const attachmentError = (code,message,status=400) => Object.assign(bad(message,status),{code});
const AZURE_BLOB = /^oai(?:sdmntpr|sdsorpr)[a-z0-9]{0,14}\.blob\.core\.windows\.net$/;
const S3_OBJECT = /^oaisdmntpr[a-z0-9-]{0,49}aws\.s3\.([a-z]{2}(?:-[a-z0-9]+)+-\d)\.amazonaws\.com$/;
const DNS_HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const REDIRECTS = new Set([301,302,303,307,308]);
const MAX_REDIRECTS = 2;

function signedValue(url,key) {
  const matches=url.searchParams.getAll(key);
  return matches.length===1?matches[0]:'';
}

function validateAzure(url) {
  const expiry=signedValue(url,'se');
  const valid= /^\/[^/]+\/[^/]/.test(url.pathname) && signedValue(url,'sp')==='r' &&
    signedValue(url,'sr')==='b' && /^\d{4}-\d{2}-\d{2}$/.test(signedValue(url,'sv')) &&
    /^\d{4}-\d{2}-\d{2}T/.test(expiry) && Number.isFinite(Date.parse(expiry)) &&
    /^[A-Za-z0-9+/]{43}=$/.test(signedValue(url,'sig'));
  if(!valid)throw attachmentError('ATTACHMENT_SIGNATURE_REQUIRED','Expected a signed, read-only blob URL from the ChatGPT file reference.');
  if(Date.parse(expiry)<=Date.now())throw attachmentError('ATTACHMENT_LINK_EXPIRED','The ChatGPT file link expired. Select the existing file again.',422);
}

function validateS3(url,region) {
  const credential=signedValue(url,'X-Amz-Credential').split('/');
  const date=signedValue(url,'X-Amz-Date');
  const expires=signedValue(url,'X-Amz-Expires');
  const valid=url.pathname.length>1 && signedValue(url,'X-Amz-Algorithm')==='AWS4-HMAC-SHA256' &&
    /^\d{8}T\d{6}Z$/.test(date) && /^\d{1,6}$/.test(expires) && +expires>=1 && +expires<=604800 &&
    credential.length===5 && /^[A-Z0-9]{16,128}$/.test(credential[0]) &&
    credential[1]===date.slice(0,8) && credential[2]===region &&
    credential[3]==='s3' && credential[4]==='aws4_request' &&
    signedValue(url,'X-Amz-SignedHeaders')==='host' &&
    /^[a-f0-9]{64}$/.test(signedValue(url,'X-Amz-Signature'));
  if(!valid)throw attachmentError('ATTACHMENT_SIGNATURE_REQUIRED','Expected a signed S3 GET URL from the ChatGPT file reference.');
}

function trustedUrl(value,base) {
  if(!value||value.length>8192||/[\x00-\x20\x7f\\]/.test(value))
    throw attachmentError('ATTACHMENT_URL_INVALID','ChatGPT did not provide a valid file download URL.');
  let url;
  try { url=new URL(value,base); }
  catch { throw attachmentError('ATTACHMENT_URL_INVALID','ChatGPT did not provide a valid file download URL.'); }
  if(url.protocol!=='https:')
    throw attachmentError('ATTACHMENT_HTTPS_REQUIRED','Send a host-provided HTTPS file reference. A local or sandbox path cannot be fetched by this server.');
  if(url.username||url.password||url.port||url.hash||!DNS_HOST.test(url.hostname))
    throw attachmentError('ATTACHMENT_URL_INVALID','ChatGPT did not provide a valid file download URL.');
  const host=url.hostname;
  if(host==='oaiusercontent.com'||host.endsWith('.oaiusercontent.com'))return {url,cdn:true};
  if(AZURE_BLOB.test(host)){validateAzure(url);return {url,cdn:false};}
  const s3=S3_OBJECT.exec(host);
  if(s3){validateS3(url,s3[1]);return {url,cdn:false};}
  // The hostname is enough to diagnose a new provider without revealing its signed path or query.
  throw attachmentError('ATTACHMENT_HOST_UNSUPPORTED','Unsupported attachment download host: '+host+'.');
}

async function discard(response) {
  await response.body?.cancel().catch(()=>{});
}

export async function downloadChatImage(file, fetchImage=fetch) {
  let target=trustedUrl(file.download_url);
  const signal=AbortSignal.timeout(12000);
  for(let hop=0;;hop++){
    let response;
    try {
      response=await fetchImage(target.url,{method:'GET',redirect:'manual',signal,
        headers:{accept:'image/*,application/octet-stream'}});
    } catch {
      throw attachmentError('ATTACHMENT_DOWNLOAD_FAILED','The ChatGPT file could not be downloaded. Select the existing file again.',502);
    }
    if(REDIRECTS.has(response.status)){
      const location=response.headers.get('location');
      await discard(response);
      // Signed storage URLs already name the object. Only the OpenAI CDN can hand off to another approved destination.
      if(!target.cdn||hop>=MAX_REDIRECTS)
        throw attachmentError('ATTACHMENT_REDIRECT_REFUSED','The attachment returned an unsupported redirect.',422);
      target=trustedUrl(location,target.url);
      continue;
    }
    if(!response.ok||response.status===206){
      await discard(response);
      throw attachmentError('ATTACHMENT_DOWNLOAD_REFUSED','The ChatGPT file link expired or was refused. Select the existing file again.',422);
    }
    if(Number(response.headers.get('content-length'))>MAX_UPLOAD){
      await discard(response);
      throw attachmentError('ATTACHMENT_TOO_LARGE','Image exceeds 2 MiB.',413);
    }
    try { return Buffer.from(await readUpload(response)); }
    catch(error) {
      if(error.status===413)throw attachmentError('ATTACHMENT_TOO_LARGE','Image exceeds 2 MiB.',413);
      throw attachmentError('ATTACHMENT_TRANSFER_INTERRUPTED','The attachment transfer was interrupted. Select the existing file again.',502);
    }
  }
}

export async function prepareChatImage({store, fetchImage}, {site_id, file, alt_text}) {
  const bytes = await downloadChatImage(file, fetchImage);
  const format = formats.find(([, , matches]) => matches(bytes));
  if (!format) throw bad('Select a valid JPEG, PNG, GIF or WebP image.', 415);
  const [mime, extension] = format;
  const stem = (file.file_name || 'chat-image').replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[.-]+|[.-]+$/g, '').slice(0, 100);
  const name = (stem || 'chat-image') + '.' + extension;
  const upload_id = randomUUID();
  await store.stageChatImage(upload_id, site_id, bytes);
  return {site_id, upload_id, name, mime, bytes:bytes.length, sha256:digest(bytes), alt_text};
}

export async function sendChatImage({store, onSite}, args) {
  const bytes = await store.chatImage(args.upload_id, args.site_id);
  if (!bytes.length) throw bad('The prepared image expired. Attach the image again to create a new request.', 410);
  if (bytes.length !== args.bytes || digest(bytes) !== args.sha256) throw bad('The prepared image no longer matches the reviewed version.', 409);
  const result = await onSite(args, '/ideapress/v1/media-upload', 'POST', {
    upload_id:args.upload_id, name:args.name, mime:args.mime,
    base64:bytes.toString('base64'), alt_text:args.alt_text,
  });
  if (!Number.isSafeInteger(result?.id) || result.id <= 0) throw bad('WordPress returned no media ID. Check Media Library before starting a new request.', 502);
  return {id:result.id,url:result.url,mime:args.mime,bytes:args.bytes};
}

export function chatImageStore({all, run}, vault) {
  const chunkSize = 384 * 1024;
  const remove = id => run('DELETE FROM chat_image_chunks WHERE image_id=?', id);
  const prune = (now=Date.now()) => run('DELETE FROM chat_image_chunks WHERE expires<=?', now);
  return {
    async stageChatImage(id, site, bytes) {
      const expires = Date.now() + 35 * 60 * 1000;
      await prune();
      try {
        for (let offset=0; offset<bytes.length; offset+=chunkSize) {
          const part = bytes.subarray(offset, offset+chunkSize).toString('base64');
          const insert = await run(`INSERT INTO chat_image_chunks(image_id,site_id,part,ciphertext,expires)
            SELECT ?,?,?,?,? WHERE ? > 0 OR (SELECT COUNT(*) FROM chat_image_chunks WHERE part=0) < 24`,
            id, site, offset/chunkSize, vault.encrypt(part), expires, offset);
          if (!(insert.meta?.changes ?? insert.changes)) {
            throw bad('Too many images are waiting for review. Finish an existing request first.', 429);
          }
        }
      } catch (error) {
        await Promise.resolve().then(() => remove(id)).catch(() => {});
        throw error;
      }
    },
    async chatImage(id, site) {
      const rows = await all('SELECT ciphertext FROM chat_image_chunks WHERE image_id=? AND site_id=? AND expires>? ORDER BY part', id, site, Date.now());
      return Buffer.concat(rows.map(row => Buffer.from(vault.decrypt(row.ciphertext), 'base64')));
    },
    removeChatImage:remove,
    pruneChatImages:prune,
  };
}
