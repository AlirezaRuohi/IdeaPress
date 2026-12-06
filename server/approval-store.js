import {randomUUID} from 'node:crypto';
import {token,digest} from './crypto.js';
const changed=r=>Number(r?.meta?.changes??r?.changes??0)===1;
export function approvalStore({first,all,run}){return {
 approvalPolicies:site=>all('SELECT * FROM approval_policies WHERE site_id=?',site),
 async approvalPolicy(site,actor){return await first('SELECT * FROM approval_policies WHERE site_id=? AND actor=?',site,actor)||{site_id:site,actor,mode:'strict',inline_enabled:0,revision:'default'};},
 async setApprovalPolicy(site,actor,mode,inline){
  await run('INSERT INTO approval_policies(site_id,actor,mode,inline_enabled,revision) VALUES(?,?,?,?,?) ON CONFLICT(site_id,actor) DO UPDATE SET mode=excluded.mode,inline_enabled=excluded.inline_enabled,revision=excluded.revision',site,actor,mode,inline?1:0,randomUUID());
  await run('DELETE FROM approval_grants WHERE site_id=? AND actor=?',site,actor);
  await run('DELETE FROM approval_tickets WHERE site_id=? AND actor=?',site,actor);
  return this.approvalPolicy(site,actor);
 },
 async approvalTicket(op,actor,payload,revision){const raw=token(),expires=Math.min(Date.now()+600000,op.created+1800000);
  await run('DELETE FROM approval_tickets WHERE hash IN (SELECT hash FROM approval_tickets WHERE expires<? LIMIT 100)',Date.now());
  await run('INSERT INTO approval_tickets(hash,operation_id,site_id,actor,payload_hash,policy_revision,expires) VALUES(?,?,?,?,?,?,?)',digest(raw),op.id,op.site_id,actor,payload,revision,expires);return {ticket:raw,expires};
 },
 consumeApprovalTicket(raw,op,actor,payload){return first('UPDATE approval_tickets SET used=1 WHERE hash=? AND operation_id=? AND site_id=? AND actor=? AND payload_hash=? AND expires>? AND used=0 AND EXISTS(SELECT 1 FROM approval_policies p WHERE p.site_id=approval_tickets.site_id AND p.actor=approval_tickets.actor AND p.revision=approval_tickets.policy_revision AND p.inline_enabled=1) RETURNING hash',digest(raw),op.id,op.site_id,actor,payload,Date.now());},
 async rememberApproval(site,actor,scope,revision){await run('INSERT INTO approval_grants(site_id,actor,scope,policy_revision,expires,remaining) VALUES(?,?,?,?,?,20) ON CONFLICT(site_id,actor,scope) DO UPDATE SET policy_revision=excluded.policy_revision,expires=excluded.expires,remaining=20',site,actor,scope,revision,Date.now()+1800000);},
 async useApprovalGrant(site,actor,scope,revision){return changed(await run('UPDATE approval_grants SET remaining=remaining-1 WHERE site_id=? AND actor=? AND scope=? AND policy_revision=? AND expires>? AND remaining>0 AND EXISTS(SELECT 1 FROM approval_policies p WHERE p.site_id=approval_grants.site_id AND p.actor=approval_grants.actor AND p.revision=approval_grants.policy_revision AND p.inline_enabled=1)',site,actor,scope,revision,Date.now()));},
 revokeApprovals:site=>run('DELETE FROM approval_policies WHERE site_id=?',site),
};}
