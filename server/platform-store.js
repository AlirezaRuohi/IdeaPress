import {randomUUID} from 'node:crypto';
import {token,digest} from './crypto.js';
import {approvalStore} from './approval-store.js';
const fields=['requests','d1_reads','d1_writes','browser_ms','queue_ops','tools'];
const changes=r=>Number(r?.meta?.changes??r?.changes??0);
export function platformStore({first,all,run}){
 return {
  ...approvalStore({first,all,run}),
  recordExecution:(id,duration,engine)=>run('UPDATE operations SET duration_ms=?,execution_engine=? WHERE id=?',Math.round(duration*100)/100,engine,id),
  async quota(day){return await first('SELECT * FROM quota_usage WHERE day=?',day)||Object.fromEntries([['day',day],...fields.map(k=>[k,0])]);},
  async quotaTake(day,cost,limits){
   const values=fields.map(k=>cost[k]||0);if(values.some(v=>!Number.isSafeInteger(v)||v<0))throw Error('Invalid quota reservation');
   return first(`INSERT INTO quota_usage(day,${fields.join(',')}) SELECT ?,${fields.map(()=>'?').join(',')} WHERE ${fields.map(()=>'?<=?').join(' AND ')} ON CONFLICT(day) DO UPDATE SET ${fields.map(k=>`${k}=${k}+excluded.${k}`).join(',')} WHERE ${fields.map(k=>`${k}+excluded.${k}<=?`).join(' AND ')} RETURNING *`,day,...values,...fields.flatMap((k,i)=>[values[i],limits[k]]),...fields.map(k=>limits[k]));
  },
  refundBrowser:(day,amount)=>run('UPDATE quota_usage SET browser_ms=MAX(0,browser_ms-?) WHERE day=?',Math.max(0,amount),day),
  providerGate:(name,delay)=>first('INSERT INTO provider_gates(name,next_at) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET next_at=excluded.next_at WHERE provider_gates.next_at<=? RETURNING next_at',name,Date.now()+delay,Date.now()),
  async createUpload(site){const id=randomUUID(),raw=token(),created=Date.now(),expires=created+1800000;await run('INSERT INTO upload_requests(id,site_id,token_hash,created,expires) VALUES(?,?,?,?,?)',id,site,digest(raw),created,expires);return {id,token:raw,expires};},
  async upload(id){const r=await first('SELECT * FROM upload_requests WHERE id=?',id);if(!r)throw Object.assign(Error('Upload request not found'),{status:404});return {...r,result:r.result?JSON.parse(r.result):null};},
  async requestSummaries(){
   return all(`SELECT id, site_id, tool, status, created, duration_ms,
     CASE WHEN tool IN ('upload_chat_image','upload_local_media') THEN json_extract(args,'$.name')
          WHEN tool='upload_media_file' THEN json_extract(args,'$.filename') END AS filename,
     CASE WHEN status='failed' THEN substr(json_extract(result,'$.message'),1,320) END AS error
     FROM operations ORDER BY created DESC, id DESC LIMIT 100`);
  },
  async operationsByIds(ids){if(ids.length>30)throw Error('Job exceeds supported size');return (await all('SELECT id,site_id,tool,args,before_hash,status,created,result FROM operations WHERE id IN (SELECT value FROM json_each(?))',JSON.stringify(ids))).map(r=>({...r,args:JSON.parse(r.args)}));},
  async jobSummaries(){const rows=await all("WITH recent AS (SELECT * FROM fleet_jobs ORDER BY created DESC LIMIT 50) SELECT j.*,SUM(CASE WHEN o.status='succeeded' THEN 1 ELSE 0 END) AS done,SUM(CASE WHEN o.status='failed' THEN 1 ELSE 0 END) AS failed,SUM(CASE WHEN o.status='executing' THEN 1 ELSE 0 END) AS executing FROM recent j LEFT JOIN json_each(j.operations) ids LEFT JOIN operations o ON o.id=ids.value GROUP BY j.id ORDER BY j.created DESC");return rows.map(j=>({...j,operations:JSON.parse(j.operations),progress:{total:JSON.parse(j.operations).length,succeeded:j.done,failed:j.failed,executing:j.executing}}));},
  async claimUpload(id,raw,filename,bytes,operation){return changes(await run("UPDATE upload_requests SET state='transferring',filename=?,bytes=?,operation_id=? WHERE id=? AND token_hash=? AND state='waiting' AND expires>?",filename,bytes,operation,id,digest(raw||''),Date.now()))===1;},
  finishUpload:(id,state,result)=>run('UPDATE upload_requests SET state=?,result=? WHERE id=?',state,JSON.stringify(result),id),
  async authorizeJob(id,stopOnError=true){
   const job=await first('SELECT * FROM fleet_jobs WHERE id=?',id);if(!job)throw Error('Job not found');
   const now=Date.now();if(!['planned','paused','quota_paused','queue_paused'].includes(job.state))throw Error('Job cannot start/resume in its current state');
   const operations=JSON.parse(job.operations),pending=[];if(operations.length>30)throw Error('Job exceeds supported size');const rows=await all('SELECT id,status,created FROM operations WHERE id IN (SELECT value FROM json_each(?))',JSON.stringify(operations));if(rows.length!==operations.length)throw Error('Some operations are missing');
   for(const op of rows){if(op.status==='executing')throw Error('An earlier operation has an uncertain outcome; inspect it before resuming');if(op.status==='pending'){if(!job.approved_at&&op.created<now-1800000)throw Error('Proposal expired. Create a new plan');pending.push(op.id);}}
   const expires=job.authorized_until||now+86400000;if(expires<=now)throw Error('Job authorization expired; create a new plan');
   if(changes(await run("UPDATE fleet_jobs SET state='queued',approved_at=COALESCE(approved_at,?),authorized_until=?,stop_on_error=?,last_error=NULL,lease=NULL,lease_until=0 WHERE id=? AND state IN ('planned','paused','quota_paused','queue_paused')",now,expires,stopOnError?1:0,id))!==1)throw Error('Job already started');
   await run('INSERT INTO operation_authorizations(operation_id,job_id,expires) SELECT id,?,? FROM operations WHERE id IN (SELECT value FROM json_each(?)) AND status=\'pending\' ON CONFLICT(operation_id) DO UPDATE SET expires=excluded.expires',id,expires,JSON.stringify(pending));
   return {...job,state:'queued',operations,authorized_until:expires};
  },
  async leaseJob(id){const lease=randomUUID(),now=Date.now();const r=await first("UPDATE fleet_jobs SET state='running',lease=?,lease_until=? WHERE id=? AND state IN ('queued','running') AND authorized_until>? AND lease_until<? RETURNING *",lease,now+120000,id,now,now);return r?{...r,operations:JSON.parse(r.operations)}:null;},
  releaseJob:(id,lease,state,message=null)=>run('UPDATE fleet_jobs SET state=CASE WHEN state IN (\'paused\',\'cancelled\') THEN state ELSE ? END,lease=NULL,lease_until=0,last_error=? WHERE id=? AND lease=?',state,message,id,lease),
  async controlJob(id,action){
   const job=await first('SELECT * FROM fleet_jobs WHERE id=?',id);if(!job)throw Error('Job not found');
   if(!['pause','cancel'].includes(action))throw Error('Resume/start requires the owner panel');
   if(['completed','cancelled'].includes(job.state))return {id,state:job.state,notice:'No pending work remains.'};
   const state=action==='pause'?'paused':'cancelled';await run("UPDATE fleet_jobs SET state=? WHERE id=? AND state NOT IN ('completed','cancelled')",state,id);
   if(action==='cancel')await run("UPDATE operations SET status='declined' WHERE id IN (SELECT value FROM json_each(?)) AND status='pending'",job.operations);
   return {id,state,notice:'An already executing remote operation cannot be interrupted; no further pending operation will start.'};
  },
  async publicClients(){try{return (await all('SELECT id,body FROM oauth_clients')).map(r=>{const c=JSON.parse(r.body);return {id:r.id,name:c.client_name||'MCP client',redirect_uris:c.redirect_uris};});}catch{return [];}},
 };
}
