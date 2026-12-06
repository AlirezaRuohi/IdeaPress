// Provider limits are separate from the app allocation and from reserved D1
// estimates. This ledger is not an account-wide Cloudflare billing meter.
export const CLOUDFLARE_FREE={requests:100000,d1_reads:5000000,d1_writes:100000,browser_ms:600000,queue_ops:10000,tools:Number.MAX_SAFE_INTEGER};
const date=()=>new Date().toISOString().slice(0,10);
export function quotaPolicy(env={}){
 const share=Number(env.QUOTA_SHARE_PERCENT??80);if(!Number.isFinite(share)||share<1||share>95)throw Error('QUOTA_SHARE_PERCENT must be between 1 and 95');
 const keys={requests:'QUOTA_REQUESTS_DAILY',d1_reads:'QUOTA_D1_READS_DAILY',d1_writes:'QUOTA_D1_WRITES_DAILY',browser_ms:'QUOTA_BROWSER_MS_DAILY',queue_ops:'QUOTA_QUEUE_OPS_DAILY'};
 const allocated=Object.fromEntries(Object.entries(CLOUDFLARE_FREE).map(([k,v])=>[k,k==='tools'?v:Math.floor(v*share/100)]));
 for(const [k,name] of Object.entries(keys))if(env[name]!==undefined&&env[name]!==''){const value=Number(env[name]);if(!Number.isSafeInteger(value)||value<0||value>CLOUDFLARE_FREE[k])throw Error(name+' must fit the configured Free-plan provider limit');allocated[k]=value;}
 const storage=Number(env.QUOTA_D1_STORAGE_BYTES??Math.floor(500000000*share/100));if(!Number.isSafeInteger(storage)||storage<1||storage>500000000)throw Error('QUOTA_D1_STORAGE_BYTES must fit the 500 MB Free database limit');
 return {plan:'free',share_percent:share,reference_limits:CLOUDFLARE_FREE,allocated,database_storage_limit:500000000,database_storage_allocated:storage,reference_checked:'2026-11-13',sources:['https://developers.cloudflare.com/workers/platform/limits/','https://developers.cloudflare.com/d1/platform/pricing/','https://developers.cloudflare.com/d1/platform/limits/','https://developers.cloudflare.com/browser-run/pricing/','https://developers.cloudflare.com/queues/platform/pricing/']};
}
export function createQuota(store,env={}){
 const policy=quotaPolicy(env),base={requests:1,d1_reads:512,d1_writes:8};
 async function reserve(cost){const day=date(),r=await store.quotaTake(day,cost,policy.allocated);if(!r){const error=Object.assign(Error('IdeaPress resource budget reached. Inspect get_quota; the UTC daily budget resets automatically.'),{status:429,reset_at:new Date(Date.parse(day)+86400000).toISOString()});throw error;}return {day,cost};}
 async function checkStorage(){const usage=await store.databaseUsage?.();if(usage?.bytes>=policy.database_storage_allocated)throw Object.assign(Error('IdeaPress database storage budget reached; storage does not reset daily. Review archived data in Cloudflare before creating further changes.'),{status:429});}
 return {
  policy,
  request:()=>reserve(base),
  async connection(){await checkStorage();return reserve({requests:1,d1_reads:512,d1_writes:32});},
  connectionMetrics:()=>reserve({requests:1,d1_reads:10000,d1_writes:2}),
  async tool(name,readOnly,items=1){if(['get_quota','get_profile','job_status','fleet_status','connection_status','pause_job','cancel_job','get_operation','check_upload'].includes(name))return;if(!readOnly)await checkStorage();return reserve({tools:1,d1_reads:128*items,d1_writes:(readOnly?12:24)*items});},
  async execute(){await checkStorage();return reserve({d1_reads:128,d1_writes:24});},
  queue:()=>reserve({queue_ops:3,d1_reads:8,d1_writes:4}),
  async browser(){if(!await store.providerGate('browser-quick-action',10000))throw Object.assign(Error('Cloudflare Free Browser Quick Actions allow one request every 10 seconds. Try after that interval.'),{status:429});return reserve({browser_ms:60000,d1_reads:8,d1_writes:2});},
  async settleBrowser(ticket,actual){if(Number.isFinite(actual)&&actual>=0&&actual<=60000)await store.refundBrowser(ticket.day,60000-actual);},
  async status(){const day=date(),usage=await store.quota(day),remaining=Object.fromEntries(Object.keys(policy.allocated).filter(k=>k!=='tools').map(k=>[k,Math.max(0,policy.allocated[k]-(usage[k]||0))])),publicFields=o=>Object.fromEntries(Object.entries(o).filter(([k])=>k!=='tools'));return {...policy,reference_limits:publicFields(policy.reference_limits),allocated:publicFields(policy.allocated),day,reset_at:new Date(Date.parse(day)+86400000).toISOString(),used_or_reserved:usage,remaining,database_storage:{...(await store.databaseUsage?.()||{}),limit_bytes:policy.database_storage_limit,allocated_bytes:policy.database_storage_allocated,resets_daily:false,account_storage_not_visible:true},approximate_read_calls_remaining:Math.max(0,Math.min(remaining.requests,Math.floor(remaining.d1_writes/20),Math.floor(remaining.d1_reads/640))),account_scope:'IdeaPress admitted requests and conservative resource reservations only. Exempt status/control endpoints, rejected attempts, other Workers and account usage are not fully metered here. Inspect Cloudflare Analytics for actual totals.',d1_meter:'reserved estimate, including ledger/auth overhead; not measured D1 rows',cpu_limit_ms:10,cpu_note:'Daily budgets cannot guarantee that an individual request fits Cloudflare CPU time.'};}
 };
}
