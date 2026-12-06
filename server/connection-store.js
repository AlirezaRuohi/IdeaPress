import {randomUUID} from 'node:crypto';
import {token,digest} from './crypto.js';
export function connectionStore({first,all,run},crypto){
 const decode=r=>r?{...r,state:crypto.decrypt(r.state_box).state,candidate:r.candidate_box?crypto.decrypt(r.candidate_box):null,state_box:undefined,candidate_box:undefined}:null;
 return {
  async createConnectionIntent(actor,site_url,access){
   const now=Date.now(),state=token(),id=randomUUID();
   const slot=actor+'|'+site_url+'|'+access;
   await run("UPDATE connection_intents SET slot=slot||'|archived:'||id,status=CASE WHEN expires<? AND status NOT IN ('cancelled','failed','expired') THEN 'expired' ELSE status END,phase=CASE WHEN expires<? AND status NOT IN ('cancelled','failed','expired') THEN 'expired' ELSE phase END,error_code=CASE WHEN expires<? AND status NOT IN ('cancelled','failed','expired') THEN 'INTENT_EXPIRED' ELSE error_code END WHERE slot=? AND candidate_box IS NULL AND (status IN ('cancelled','failed','expired') OR expires<?)",now,now,now,slot,now);
   await run("INSERT INTO connection_intents(id,slot,actor,site_url,access,state_hash,state_box,status,phase,created,updated,expires) VALUES(?,?,?,?,?,?,?,'pending','discovery',?,?,?) ON CONFLICT(slot) DO NOTHING",id,slot,actor,site_url,access,digest(state),crypto.encrypt({state}),now,now,now+600000);
   return decode(await first('SELECT * FROM connection_intents WHERE slot=?',actor+'|'+site_url+'|'+access));
  },
  async connectionIntent(id){return decode(await first('SELECT * FROM connection_intents WHERE id=?',id));},
  async connectionTransition(id,phase,patch,expectedUpdated){
   const allowed=new Set(['status','phase','token_hash','candidate','site_id','error_code']);const entries=Object.entries(patch);if(entries.some(([k])=>!allowed.has(k)))throw Error('Invalid connection transition');
   const columns=entries.map(([k])=>k==='candidate'?'candidate_box':k),values=entries.map(([k,v])=>k==='candidate'&&v!==null?crypto.encrypt(v):v);
   return !!await first('UPDATE connection_intents SET '+columns.map(k=>k+'=?').join(',')+',updated=? WHERE id=? AND phase=?'+(expectedUpdated===undefined?'':' AND updated=?')+' RETURNING id',...values,Date.now(),id,phase,...(expectedUpdated===undefined?[]:[expectedUpdated]));
  },
  invalidateConnections:url=>run("UPDATE connection_intents SET status='cancelled',phase='cancelled',token_hash=NULL,updated=? WHERE site_url=?",Date.now(),url),
  cancelActorConnections:actor=>run("UPDATE connection_intents SET status='cancelled',phase='cancelled',token_hash=NULL,updated=? WHERE actor=? AND phase!='ready'",Date.now(),actor),
  connectionEvent:(id,event,code=null)=>run('INSERT OR IGNORE INTO connection_events(connection_id,event,at,code) VALUES(?,?,?,?)',id,event,Date.now(),code),
  async connectionMetrics(){const since=Date.now()-30*86400000;return {window_days:30,max_recent_intents:1000,max_recent_events:5000,outcomes:await all('WITH recent AS (SELECT id,status,error_code,updated,created,expires FROM connection_intents WHERE created>? ORDER BY created DESC LIMIT 1000) SELECT r.status,r.error_code,COUNT(*) AS count,AVG(COALESCE(e.at,CASE WHEN r.status=\'expired\' THEN r.expires ELSE r.updated END)-r.created) AS mean_elapsed_ms FROM recent r LEFT JOIN connection_events e ON e.connection_id=r.id AND e.event=\'ready\' GROUP BY r.status,r.error_code',since),funnel:await all('WITH recent AS (SELECT event FROM connection_events WHERE at>? ORDER BY at DESC LIMIT 5000) SELECT event,COUNT(*) AS count FROM recent GROUP BY event',since),notice:'Bounded recent intent events only; elapsed time includes user interaction. No success-rate target is asserted.'};}
 };
}
