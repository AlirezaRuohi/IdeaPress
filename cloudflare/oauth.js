import { randomUUID, createHash } from 'node:crypto';
import { token, digest, equal } from '../server/crypto.js';
export class OAuthError extends Error{constructor(code,message,status=400){super(message);this.code=code;this.status=status;}}
const fail=(code,message)=>{throw new OAuthError(code,message);};
const loopback=new Set(['localhost','127.0.0.1','[::1]']);
function validRedirect(value){const u=new URL(value);return value.length<=2048&&!u.hash&&!u.username&&!u.password&&(u.protocol==='https:'||(u.protocol==='http:'&&loopback.has(u.hostname)));}
function matches(value,registered){if(value===registered)return true;const a=new URL(value),b=new URL(registered);return loopback.has(a.hostname)&&a.hostname===b.hostname&&a.protocol===b.protocol&&a.pathname===b.pathname&&a.search===b.search;}

export function createWorkerOAuth(store,base){
 const {first,run,all,q,db}=store,resource=base+'/mcp';
 const resourceCheck=value=>{if(value&&value!==resource)fail('invalid_target','Invalid resource');};
 const scopeCheck=value=>{if(value&&value.split(' ').some(x=>x!=='wordpress'))fail('invalid_scope','Only wordpress scope is supported');};
 const getClient=async id=>{const row=await first('SELECT body FROM oauth_clients WHERE id=?',id);return row?JSON.parse(row.body):null;};
 const requireClient=async id=>{const c=typeof id==='string'?await getClient(id):null;if(!c)fail('invalid_client','Unknown client');return c;};
 const issue=async(client,grant=randomUUID())=>{
  const access=token(),refresh=token();await db.batch([
   q('INSERT INTO oauth_tokens VALUES(?,?,?,?,?)',digest(access),client,'access',grant,Date.now()+3600000),
   q('INSERT INTO oauth_tokens VALUES(?,?,?,?,?)',digest(refresh),client,'refresh',grant,Date.now()+30*86400000)
  ]);return {access_token:access,refresh_token:refresh,token_type:'Bearer',expires_in:3600,scope:'wordpress'};
 };
 const pending=async id=>{const r=await first('SELECT body FROM oauth_pending WHERE id=? AND expires>?',digest(id),Date.now());if(!r)fail('invalid_request','Authorization request expired');return JSON.parse(r.body);};
 return {
  getClient,pending,
  metadata:()=>({issuer:base,authorization_endpoint:base+'/authorize',token_endpoint:base+'/token',registration_endpoint:base+'/register',revocation_endpoint:base+'/revoke',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],token_endpoint_auth_methods_supported:['none'],code_challenge_methods_supported:['S256'],scopes_supported:['wordpress']}),
  resourceMetadata:()=>({resource,authorization_servers:[base],scopes_supported:['wordpress'],bearer_methods_supported:['header']}),
  async register(info){
   if(!Array.isArray(info.redirect_uris)||!info.redirect_uris.length||info.redirect_uris.length>10)fail('invalid_client_metadata','Invalid redirect URIs');
   try{if(info.redirect_uris.some(x=>typeof x!=='string'||!validRedirect(x)))fail('invalid_client_metadata','HTTPS or HTTP loopback redirect required');}catch(e){if(e instanceof OAuthError)throw e;fail('invalid_client_metadata','Invalid redirect URI');}
   if(info.token_endpoint_auth_method&&info.token_endpoint_auth_method!=='none')fail('invalid_client_metadata','Only public OAuth clients are supported');
   if((info.grant_types&&!Array.isArray(info.grant_types))||(info.response_types&&!Array.isArray(info.response_types)))fail('invalid_client_metadata','Grant/response types must be arrays');
   if(info.grant_types?.some(x=>!['authorization_code','refresh_token'].includes(x))||info.response_types?.some(x=>x!=='code'))fail('invalid_client_metadata','Unsupported grant or response type');
   if((await first('SELECT count(*) AS n FROM oauth_clients')).n>=100)fail('invalid_client_metadata','Client limit reached; remove unused clients');
   const c={client_id:randomUUID(),client_id_issued_at:Math.floor(Date.now()/1000),client_name:String(info.client_name||'MCP client').slice(0,100),redirect_uris:info.redirect_uris,grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'};
   await run('INSERT INTO oauth_clients VALUES(?,?)',c.client_id,JSON.stringify(c));return c;
  },
  async authorize(params){
   const c=await requireClient(params.client_id);let redirect=params.redirect_uri;
   if(!redirect&&c.redirect_uris.length===1)redirect=c.redirect_uris[0];
   if(!redirect||!c.redirect_uris.some(r=>matches(redirect,r)))fail('invalid_request','Unregistered redirect URI');
   if(params.response_type!=='code'||params.code_challenge_method!=='S256'||!/^[-\w]{43}$/.test(params.code_challenge||''))fail('invalid_request','Authorization code with S256 PKCE required');
   resourceCheck(params.resource);scopeCheck(params.scope);
   if(params.state&&params.state.length>2000)fail('invalid_request','State too long');
   const id=token();await run('INSERT INTO oauth_pending VALUES(?,?,?,?)',digest(id),c.client_id,JSON.stringify({client:c.client_id,redirect,challenge:params.code_challenge,state:params.state||''}),Date.now()+600000);return base+'/?consent='+id;
  },
  async consent(id,allow){
   const row=await first('DELETE FROM oauth_pending WHERE id=? AND expires>? RETURNING body',digest(id),Date.now());if(!row)fail('invalid_request','Authorization request expired or already handled');
   const p=JSON.parse(row.body),dest=new URL(p.redirect);
   if(allow){const code=token();await run('INSERT INTO oauth_codes VALUES(?,?,?,?)',digest(code),p.client,JSON.stringify(p),Date.now()+300000);dest.searchParams.set('code',code);}else dest.searchParams.set('error','access_denied');
   if(p.state)dest.searchParams.set('state',p.state);return dest.href;
  },
  async exchange(params){
   const c=await requireClient(params.client_id);resourceCheck(params.resource);scopeCheck(params.scope);
   if(params.grant_type==='authorization_code'){
    const row=await first('SELECT body FROM oauth_codes WHERE hash=? AND client=? AND expires>?',digest(params.code||''),c.client_id,Date.now());if(!row)fail('invalid_grant','Invalid or expired code');
    const p=JSON.parse(row.body),challenge=createHash('sha256').update(params.code_verifier||'').digest('base64url');
    if(!equal(p.challenge,challenge)||params.redirect_uri!==p.redirect)fail('invalid_grant','PKCE or redirect mismatch');
    if((await run('DELETE FROM oauth_codes WHERE hash=? AND client=?',digest(params.code),c.client_id)).meta.changes!==1)fail('invalid_grant','Code already used');
    return issue(c.client_id);
   }
   if(params.grant_type==='refresh_token'){
    const row=await first("DELETE FROM oauth_tokens WHERE hash=? AND client=? AND kind='refresh' AND expires>? RETURNING grant_id",digest(params.refresh_token||''),c.client_id,Date.now());if(!row)fail('invalid_grant','Invalid refresh token');
    await run('DELETE FROM oauth_tokens WHERE grant_id=?',row.grant_id);return issue(c.client_id,row.grant_id);
   }
   fail('unsupported_grant_type','Unsupported grant type');
  },
  async verify(raw){const row=await first("SELECT client FROM oauth_tokens WHERE hash=? AND kind='access' AND expires>?",digest(raw),Date.now());if(!row)throw new OAuthError('invalid_token','Authentication required',401);return row.client;},
  async revoke(params){await requireClient(params.client_id);const row=await first('SELECT grant_id FROM oauth_tokens WHERE hash=? AND client=?',digest(params.token||''),params.client_id);if(row)await run('DELETE FROM oauth_tokens WHERE grant_id=?',row.grant_id);},
  async connections(){return (await all('SELECT c.id,c.body,count(t.hash) AS tokens FROM oauth_clients c LEFT JOIN oauth_tokens t ON t.client=c.id AND t.expires>? GROUP BY c.id',Date.now())).map(r=>{const c=JSON.parse(r.body);return {id:r.id,name:c.client_name,redirect_uris:c.redirect_uris,active:r.tokens>0};});},
  async disconnect(id){await store.cancelActorConnections('mcp/'+id);return run('DELETE FROM oauth_clients WHERE id=?',id);}
 };
}
