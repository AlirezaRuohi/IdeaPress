import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {downloadChatImage} from '../server/chat-images.js';
import {MAX_UPLOAD} from '../server/uploads.js';

const image=readFileSync(new URL('./fixtures/ai-media-1600x900.webp',import.meta.url));
const ref=download_url=>({download_url,file_id:'file_authorized_by_chat'});
const fileCdn='https://sdmntprfixture.oaiusercontent.com/artifact';
const token='a'.repeat(43)+'=';
function azure({host='oaisdsorprfixture',params={},path='/container/artifact.webp'}={}) {
  const query=new URLSearchParams({sp:'r',sr:'b',sv:'2025-01-05',se:new Date(Date.now()+600000).toISOString(),sig:token,...params});
  return 'https://'+host+'.blob.core.windows.net'+path+'?'+query;
}
function s3(host='oaisdmntprfixtureaws.s3.us-west-2.amazonaws.com',params={}) {
  const query=new URLSearchParams({'X-Amz-Algorithm':'AWS4-HMAC-SHA256','X-Amz-Credential':'ASIA0123456789EXAMPLE/20261203/us-west-2/s3/aws4_request',
    'X-Amz-Date':'20261203T180000Z','X-Amz-Expires':'300','X-Amz-SignedHeaders':'host','X-Amz-Signature':'a'.repeat(64),...params});
  return 'https://'+host+'/artifact.webp?'+query;
}

test('direct ChatGPT attachment and signed object storage file references are bounded GETs',async()=>{
  for(const url of [fileCdn,'https://oaiusercontent.com/generate/image.webp',
    azure(),azure({host:'oaisdmntprfixture'}),s3()]){
    const bytes=await downloadChatImage(ref(url),async(target,options)=>{
      assert.equal(target.href,url);
      assert.equal(options.redirect,'manual');
      assert.equal(options.method,'GET');
      assert.deepEqual(Object.keys(options.headers),['accept']);
      return new Response(image);
    });
    assert.deepEqual(bytes,image);
  }
});

test('OpenAI CDN can hand off to a validated signed blob, without carrying headers or the original query',async()=>{
  const signed=azure();
  const visited=[];
  const signals=[];
  const bytes=await downloadChatImage(ref(fileCdn+'?private=original-token'),async(url,options)=>{
    visited.push(url);signals.push(options.signal);
    assert.deepEqual(Object.keys(options.headers),['accept']);
    return visited.length===1?Response.redirect(signed,302):new Response(image);
  });
  assert.deepEqual(bytes,image);
  assert.equal(visited[1].href,signed);
  assert.equal(visited[1].searchParams.has('private'),false);
  assert.equal(signals[0],signals[1]);
});

test('a file reference cannot reach local/private networks, arbitrary buckets or suffix lookalikes',async()=>{
  const denied=[
    'sandbox:/mnt/data/image.webp','http://files.oaiusercontent.com/file.webp','https://127.0.0.1/media',
    'https://[::1]/media','https://169.254.169.254/latest/meta-data','https://files.oaiusercontent.com.attacker.example/a',
    'https://files.oaiusercontent.com@evil.example/a','https://user:secret@files.oaiusercontent.com/a',
    'https://files.oaiusercontent.com:444/a','https://files.oaiusercontent.com/a#secret',
    'https://files.oaiusercontent.com\\@127.0.0.1/a','https://files.oaiusercontent.com./a',
    azure({host:'unrelatedstorage'}),s3('unrelatedbucket.s3.us-west-2.amazonaws.com'),
    azure().replace('.net/','.net.attacker.example/'),
  ];
  for(const url of denied){
    await assert.rejects(downloadChatImage(ref(url),()=>assert.fail('must reject before fetching')),error=>
      /^ATTACHMENT_(HOST_UNSUPPORTED|URL_INVALID|HTTPS_REQUIRED)$/.test(error.code),url);
  }
});

test('only object-level read-only signed storage URLs are accepted',async()=>{
  for(const url of [azure({params:{sp:'rw'}}),azure({params:{sr:'c'}}),azure({params:{sig:''}}),
    azure({path:'/container'}),azure()+'&sp=r',
    s3(undefined,{'X-Amz-Signature':''}),s3(undefined,{'X-Amz-SignedHeaders':'host;other-header'}),
    s3('oaisdmntprfixtureaws.s3.eu-west-1.amazonaws.com')]){
    await assert.rejects(downloadChatImage(ref(url),()=>assert.fail('must reject before fetching')),error=>error.code==='ATTACHMENT_SIGNATURE_REQUIRED');
  }
  await assert.rejects(downloadChatImage(ref(azure({params:{se:'2000-01-01T12:00:00Z'}})),
    ()=>assert.fail('must reject before fetching')),error=>error.code==='ATTACHMENT_LINK_EXPIRED');
});

test('redirects are checked before each hop and signed storage cannot redirect',async()=>{
  let count=0;
  await assert.rejects(downloadChatImage(ref(fileCdn),async()=>{
    count++;
    return Response.redirect('https://127.0.0.1:443/secret?sig=private',301);
  }),error=>error.code==='ATTACHMENT_URL_INVALID'&&!error.message.includes('sig='));
  assert.equal(count,1);
  count=0;
  await assert.rejects(downloadChatImage(ref(azure()),async()=>{
    count++;
    return Response.redirect(fileCdn,307);
  }),error=>error.code==='ATTACHMENT_REDIRECT_REFUSED');
  assert.equal(count,1);
  count=0;
  await assert.rejects(downloadChatImage(ref(fileCdn),async()=>{
    count++;
    return Response.redirect(fileCdn,302);
  }),error=>error.code==='ATTACHMENT_REDIRECT_REFUSED');
  assert.equal(count,3);
});

test('stream size, declared size, incomplete content and private error data are handled',async()=>{
  await assert.rejects(downloadChatImage(ref(fileCdn),async()=>new Response(null,{headers:{'content-length':String(MAX_UPLOAD+1)}})),
    error=>error.code==='ATTACHMENT_TOO_LARGE');
  await assert.rejects(downloadChatImage(ref(fileCdn),async()=>new Response(Buffer.alloc(MAX_UPLOAD+1))),
    error=>error.code==='ATTACHMENT_TOO_LARGE');
  await assert.rejects(downloadChatImage(ref(fileCdn),async()=>new Response('partial',{status:206})),
    error=>error.code==='ATTACHMENT_DOWNLOAD_REFUSED');
  await assert.rejects(downloadChatImage(ref(fileCdn),async()=>{throw Error('signed_url=private');}),
    error=>error.code==='ATTACHMENT_DOWNLOAD_FAILED'&&!error.message.includes('signed_url'));
  await assert.rejects(downloadChatImage(ref('https://outside.example/secret?sig=private'),async()=>assert.fail()),
    error=>error.code==='ATTACHMENT_HOST_UNSUPPORTED'&&error.message.includes('outside.example')&&!error.message.includes('secret')&&!error.message.includes('private'));
});
