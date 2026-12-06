import { randomUUID, createHash } from 'node:crypto';
import { token, digest, equal } from './security.js';
import { InvalidGrantError, InvalidTokenError, InvalidRequestError } from '@modelcontextprotocol/sdk/server/auth/errors.js';

export function createOAuth(store, publicUrl) {
  const db = store.db, resource = `${publicUrl}/mcp`;
  db.exec(`CREATE TABLE IF NOT EXISTS oauth_clients(id TEXT PRIMARY KEY,body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_pending(id TEXT PRIMARY KEY,body TEXT NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_codes(hash TEXT PRIMARY KEY,body TEXT NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_tokens(hash TEXT PRIMARY KEY,client TEXT NOT NULL,kind TEXT NOT NULL,grant_id TEXT NOT NULL,expires INTEGER NOT NULL);`);
  const checkResource = value => { if(value && value.toString()!==resource) throw new InvalidRequestError('Invalid resource'); };
  const issue = (client, grant = randomUUID()) => {
    const access=token(),refresh=token();
    db.prepare('INSERT INTO oauth_tokens VALUES(?,?,?,?,?)').run(digest(access),client,'access',grant,Date.now()+3600000);
    db.prepare('INSERT INTO oauth_tokens VALUES(?,?,?,?,?)').run(digest(refresh),client,'refresh',grant,Date.now()+30*86400000);
    return {access_token:access,token_type:'Bearer',expires_in:3600,refresh_token:refresh,scope:'wordpress'};
  };
  const provider = {
    // This provider validates PKCE itself. Without this flag the SDK validates
    // then omits the verifier when calling exchangeAuthorizationCode, causing
    // the provider's own validation to reject every real HTTP token exchange.
    skipLocalPkceValidation: true,
    connections() { return db.prepare('SELECT c.id,c.body,count(t.hash) AS tokens FROM oauth_clients c LEFT JOIN oauth_tokens t ON t.client=c.id AND t.expires>? GROUP BY c.id').all(Date.now()).map(r=>{const c=JSON.parse(r.body);return {id:r.id,name:c.client_name||'MCP client',redirect_uris:c.redirect_uris,active:r.tokens>0};}); },
    disconnect(id) { db.prepare("UPDATE connection_intents SET phase='cancelled',status='cancelled',token_hash=NULL,updated=? WHERE actor=? AND phase!='ready'").run(Date.now(),'mcp/'+id);db.prepare('DELETE FROM oauth_tokens WHERE client=?').run(id);for(const table of ['oauth_pending','oauth_codes'])db.prepare(`DELETE FROM ${table} WHERE json_extract(body,'$.client')=?`).run(id);db.prepare('DELETE FROM oauth_clients WHERE id=?').run(id); },
    clientsStore: {
      async getClient(id) { const row=db.prepare('SELECT body FROM oauth_clients WHERE id=?').get(id); return row?JSON.parse(row.body):undefined; },
      async registerClient(info) {
        if(db.prepare('SELECT count(*) AS n FROM oauth_clients').get().n>=100) throw new InvalidRequestError('Client limit reached. Contact the owner.');
        if(!info.redirect_uris.length || info.redirect_uris.length>10) throw new InvalidRequestError('Invalid redirect URIs');
        for(const uri of info.redirect_uris) {
          const u=new URL(uri);
          if(u.hash || u.username || u.password || (u.protocol!=='https:' && !(u.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname)))) throw new InvalidRequestError('HTTPS redirect URI required');
        }
        const client={...info,client_id:randomUUID(),client_id_issued_at:Math.floor(Date.now()/1000),token_endpoint_auth_method:'none'};
        delete client.client_secret;
        db.prepare('INSERT INTO oauth_clients VALUES(?,?)').run(client.client_id,JSON.stringify(client));return client;
      }
    },
    async authorize(client, params, res) {
      checkResource(params.resource);
      const pending=token();
      db.prepare('INSERT INTO oauth_pending VALUES(?,?,?)').run(pending,JSON.stringify({client:client.client_id,redirect:params.redirectUri,challenge:params.codeChallenge,state:params.state}),Date.now()+600000);
      res.redirect(`${publicUrl}/?consent=${pending}`);
    },
    pending(id) {
      const row=db.prepare('SELECT body FROM oauth_pending WHERE id=? AND expires>?').get(id,Date.now());
      if(!row) throw new InvalidRequestError('Authorization request expired');
      return JSON.parse(row.body);
    },
    async consent(id, allow) {
      const pending=this.pending(id);db.prepare('DELETE FROM oauth_pending WHERE id=?').run(id);
      const dest=new URL(pending.redirect);
      if(allow) {
        const code=token();db.prepare('INSERT INTO oauth_codes VALUES(?,?,?)').run(digest(code),JSON.stringify(pending),Date.now()+300000);dest.searchParams.set('code',code);
      } else {dest.searchParams.set('error','access_denied');}
      if(pending.state)dest.searchParams.set('state',pending.state);
      return dest.toString();
    },
    code(client, code) {
      const row=db.prepare('SELECT body FROM oauth_codes WHERE hash=? AND expires>?').get(digest(code),Date.now());
      if(!row)throw new InvalidGrantError('Invalid or expired code');const value=JSON.parse(row.body);
      if(value.client!==client.client_id)throw new InvalidGrantError('Wrong client');return value;
    },
    async challengeForAuthorizationCode(client,code) {return this.code(client,code).challenge;},
    async exchangeAuthorizationCode(client,code,verifier,redirect,requestedResource) {
      checkResource(requestedResource);const value=this.code(client,code);
      const challenge=createHash('sha256').update(verifier || '').digest('base64url');
      if(value.redirect!==redirect || !equal(value.challenge,challenge)) throw new InvalidGrantError('PKCE or redirect mismatch');
      db.prepare('DELETE FROM oauth_codes WHERE hash=?').run(digest(code));return issue(client.client_id);
    },
    async exchangeRefreshToken(client,refresh,scopes,requestedResource) {
      checkResource(requestedResource);
      if(scopes?.some(s=>s!=='wordpress')) throw new InvalidGrantError('Invalid scope');
      const row=db.prepare("SELECT * FROM oauth_tokens WHERE hash=? AND client=? AND kind='refresh' AND expires>?").get(digest(refresh),client.client_id,Date.now());
      if(!row)throw new InvalidGrantError('Invalid refresh token');
      db.prepare('DELETE FROM oauth_tokens WHERE grant_id=?').run(row.grant_id);return issue(client.client_id,row.grant_id);
    },
    async verifyAccessToken(raw) {
      const row=db.prepare("SELECT * FROM oauth_tokens WHERE hash=? AND kind='access' AND expires>?").get(digest(raw),Date.now());
      if(!row)throw new InvalidTokenError('Invalid access token');return {token:raw,clientId:row.client,scopes:['wordpress'],expiresAt:Math.floor(row.expires/1000),resource:new URL(resource)};
    },
    async revokeToken(client,request) {
      const row=db.prepare('SELECT grant_id FROM oauth_tokens WHERE hash=? AND client=?').get(digest(request.token),client.client_id);
      if(row)db.prepare('DELETE FROM oauth_tokens WHERE grant_id=?').run(row.grant_id);
    }
  };
  return provider;
}
