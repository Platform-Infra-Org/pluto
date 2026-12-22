/**
 * User-scoped, read-only platform queries. No raw DTOs ever reach an LLM:
 * Request.params, secrets, approvals' notes, workflow nodes and raw errors are
 * never returned. The caller uses the SAME Backstage USER bearer for every GET.
 * No stored tokens, no durable chat, no global service credential.
 */

const STATES = new Set(['PENDING_APPROVAL','APPROVED','IN_PROGRESS','AWAITING_INPUT','SUCCEEDED','FAILED','REJECTED','EXPIRED']);
const KIND = new Set(['CREATE','UPDATE','DELETE']);
const TEXT = (v,limit=140)=> typeof v==='string' ? v.slice(0,limit).replace(/[\x00-\x1f\x7f]/g,' ') : undefined;
const REF = /^resource:([a-z0-9][a-z0-9._-]*)\/([a-z0-9][a-z0-9._-]*)$/i;
function refOf(entity){
  const name=entity?.metadata?.name, ns=entity?.metadata?.namespace||'default';
  if(!/^[a-z0-9][a-z0-9._-]*$/i.test(name||'')||!/^[a-z0-9][a-z0-9._-]*$/i.test(ns))return null;
  return `resource:${ns.toLowerCase()}/${name.toLowerCase()}`;
}
function validDate(v){return typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)?v.slice(0,35):undefined;}
function phase(v){return typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(v)?v:null;}
export function reasonOf(raw){
  // Error text is untrusted and may contain tokens, credentials or sensitive
  // resource values: expose only an established broad failure category.
  if(typeof raw!=='string'||!raw)return null;
  if(/timeout|timed? out|deadline/i.test(raw))return 'TIMEOUT';
  if(/unauthoriz|forbidden|permission|denied|\b(401|403)\b/i.test(raw))return 'PERMISSION';
  if(/connection|network|refused|unreachable|dns|tls|certificate/i.test(raw))return 'CONNECTIVITY';
  if(/quota|capacity|resource exhausted|too many/i.test(raw))return 'CAPACITY';
  if(/validation|invalid|bad request/i.test(raw))return 'VALIDATION';
  if(/not found|\b404\b/i.test(raw))return 'NOT_FOUND';
  return 'UNKNOWN';
}
function statusOf(state){
  if(state==='SUCCEEDED')return 'success';
  if(['FAILED','REJECTED','EXPIRED'].includes(state))return 'unsuccessful';
  if(state==='AWAITING_INPUT')return 'waiting_for_input';
  if(state==='PENDING_APPROVAL')return 'waiting_for_approval';
  return 'in_progress';
}
function groupRef(v){
  return typeof v==='string'&&/^group:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(v)&&v.length<=190?v:undefined;
}
function approvalInfo(r){
  const mode=r.policy?.mode;
  const required=mode==='SINGLE'?1:mode==='N_OF_M'&&Number.isSafeInteger(r.policy.n)&&r.policy.n>0?r.policy.n:undefined;
  if(required===undefined||!Array.isArray(r.approvals))return undefined;
  const approvals=r.approvals.filter(a=>a?.decision==='approve');
  if(approvals.some(a=>typeof a.approver!=='string'||!a.approver.trim()))return undefined;
  const granted=new Set(approvals.map(a=>a.approver.trim().toLowerCase())).size;
  return {mode,required,granted,remaining:Math.max(0,required-granted),rejected:r.approvals.some(a=>a?.decision==='reject')};
}
function gateInfo(r){
  if(!Array.isArray(r.suspendedNodes))return undefined;
  return {count:r.suspendedNodes.length,steps:r.suspendedNodes.slice(0,20).map((n,i)=>{
    const declared=n?.approverGroup!==undefined;
    const group=groupRef(declared?n.approverGroup:r.ownerGroup);
    return {index:i+1,name:TEXT(n?.name,100),group,scope:declared?(group?'step_group':'admin_only'):(group?'owner_group':'admin_only'),
      requiredInputs:Array.isArray(n?.suppliedOutputs)?n.suppliedOutputs.filter(o=>o?.required===true).length:undefined};
  })};
}
function safeRequest(r){
  if(!r||!Number.isSafeInteger(r.id)||r.id<1||!STATES.has(r.state))return null;
  return {
    id:r.id,
    state:r.state,
    outcome:statusOf(r.state),
    kind:KIND.has(r.kind)?r.kind:undefined,
    resourceType:TEXT(r.resourceType,100),
    resourceName:TEXT(r.resourceName,130),
    resourceNames:Array.isArray(r.resourceNames)?r.resourceNames.slice(0,30).map(v=>TEXT(v,130)).filter(Boolean):undefined,
    resultRef:typeof r.resultRef==='string'&&/^resource:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(r.resultRef)?r.resultRef.toLowerCase():undefined,
    workflowPhase:phase(r.workflowPhase),
    hasWorkflow:typeof r.workflowName==='string'&&!!r.workflowName,
    internalAction:!!r.internalAction,
    ownerGroup:groupRef(r.ownerGroup),
    approval:approvalInfo(r),
    gates:gateInfo(r),
    approvalScope:r.parentCleanupId?'parent_cleanup':r.cleanupKey||r.internalAction?'admin_only':'owner_group_or_admin',
    terminal:['SUCCEEDED','FAILED','REJECTED','EXPIRED'].includes(r.state),
    createdAt:validDate(r.createdAt),updatedAt:validDate(r.updatedAt),
    ...(r.state==='FAILED'?{failureCategory:reasonOf(r.error)}:{}),
  };
}
function safeResource(r){
  if(!r||String(r.kind).toLowerCase()!=='resource')return null;
  const ref=refOf(r); if(!ref)return null;
  const annotations=r.metadata?.annotations??{};
  return {
    ref,
    name:TEXT(r.metadata.name,130),
    title:TEXT(r.metadata.title,140),
    type:TEXT(r.spec?.type,80),
    owner:TEXT(r.spec?.owner,140),
    resourceType:TEXT(annotations['platform.io/resource-type'],100),
  };
}
function byTimeDesc(a,b){const date=r=>Number.isFinite(Date.parse(r.createdAt))?Date.parse(r.createdAt):-Infinity;return (date(b)-date(a))||b.id-a.id;}
async function requests(client,{mine=false,actionable=false,visible=false}={}){
  // NEVER call /requests/:id: the current Pluto route authenticates but does
  // not independently check that the user can see that particular ID.
  const params=mine?{mine:1}:actionable?{scope:'actionable'}:{};
  if(!mine&&!actionable&&!visible)throw new Error('Request query must be scoped');
  const result=await client.json('/api/platform-requests/requests',params);
  if(!Array.isArray(result))throw new Error('Unexpected platform Requests response');
  if(result.length>20000)throw new Error('Too many Requests; use the Pluto UI');
  return result;
}
// Filter and count the entire authorized collection BEFORE slicing the page.
// A UTC day is explicit; lastDays means a rolling N*24h interval.
function queryPage(rows,{state,states,from,to,lastDays,offset=0,maxResults=20,olderThanHours,ownerGroup,kind}={},now=Date.now()){
  if(kind!==undefined&&!KIND.has(kind))throw new Error('Invalid request kind');
  if(state!==undefined&&!STATES.has(state))throw new Error('Invalid request state');
  if(states!==undefined&&(!Array.isArray(states)||!states.length||states.some(v=>!STATES.has(v))))throw new Error('Invalid request states');
  if(state!==undefined&&states!==undefined)throw new Error('Use state or states, not both');
  if(!Number.isSafeInteger(offset)||offset<0||offset>20000||!Number.isSafeInteger(maxResults)||maxResults<1||maxResults>50)throw new Error('Invalid page');
  function day(v){
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))throw new Error('Expected YYYY-MM-DD UTC');
    const ms=Date.parse(v+'T00:00:00.000Z');
    if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==v)throw new Error('Invalid calendar date');
    return ms;
  }
  if(lastDays!==undefined&&(!Number.isSafeInteger(lastDays)||lastDays<1||lastDays>3650||from!==undefined||to!==undefined))throw new Error('Invalid rolling date range');
  const lower=lastDays!==undefined?now-lastDays*86400000:from!==undefined?day(from):-Infinity;
  const upper=lastDays!==undefined?now+1:to!==undefined?day(to)+86400000:Infinity;
  if(lower>=upper)throw new Error('Invalid date range');
  if(olderThanHours!==undefined&&(!Number.isSafeInteger(olderThanHours)||olderThanHours<1||olderThanHours>87600))throw new Error('Invalid olderThanHours');
  if(ownerGroup!==undefined&&!groupRef(ownerGroup))throw new Error('Invalid owner group');
  const all=rows.map(safeRequest).filter(Boolean);
  const unique=[...new Map(all.map(r=>[r.id,r])).values()];
  // If any timestamp is missing while filtering by date, the total is not exact.
  const dateFilter=Number.isFinite(lower)||Number.isFinite(upper)||olderThanHours!==undefined;
  const unknownDates=dateFilter?unique.filter(r=>!Number.isFinite(Date.parse(r.createdAt))).length:0;
  const filtered=unique.filter(r=>(!state||state===r.state)&&(!states||states.includes(r.state))
    &&(!kind||r.kind===kind)&&(!ownerGroup||r.ownerGroup?.toLowerCase()===ownerGroup.toLowerCase())
    &&(!dateFilter||(Date.parse(r.createdAt)>=lower&&Date.parse(r.createdAt)<upper))
    &&(olderThanHours===undefined||Date.parse(r.createdAt)<=now-olderThanHours*3600000)).sort(byTimeDesc);
  const counts=Object.fromEntries([...STATES].map(v=>[v,filtered.filter(r=>r.state===v).length]));
  const failed=filtered.filter(r=>r.state==='FAILED');
  const pending=filtered.filter(r=>r.state==='PENDING_APPROVAL');
  const ages=pending.map(r=>Date.parse(r.createdAt)).filter(t=>Number.isFinite(t)&&t<=now).map(t=>Math.floor((now-t)/3600000));
  const ownerGroups=new Map();
  for(const r of filtered){if(!r.ownerGroup)continue;const key=r.ownerGroup.toLowerCase(),a=ownerGroups.get(key)??{group:key,total:0,failed:0,pending:0,succeeded:0};a.total++;if(r.state==='FAILED')a.failed++;if(r.state==='PENDING_APPROVAL')a.pending++;if(r.state==='SUCCEEDED')a.succeeded++;ownerGroups.set(key,a);}
  const knownDates=filtered.map(r=>Date.parse(r.createdAt)).filter(t=>Number.isFinite(t));
  const analytics={ownerGroups:[...ownerGroups.values()].sort((a,b)=>b.total-a.total||a.group.localeCompare(b.group)).slice(0,25),ownerGroupsTruncated:ownerGroups.size>25,ownerGroupMissing:filtered.filter(r=>!r.ownerGroup).length,
    earliestCreation:knownDates.length?new Date(Math.min(...knownDates)).toISOString():null,latestCreation:knownDates.length?new Date(Math.max(...knownDates)).toISOString():null,
    byKind:Object.fromEntries([...KIND].map(k=>[k,filtered.filter(r=>r.kind===k).length])),
    failureCategories:Object.fromEntries(['TIMEOUT','PERMISSION','CONNECTIVITY','CAPACITY','VALIDATION','NOT_FOUND','UNKNOWN'].map(k=>[k,failed.filter(r=>(r.failureCategory||'UNKNOWN')===k).length])),
    failedWithWorkflow:failed.filter(r=>r.hasWorkflow).length,failedWithoutWorkflow:failed.filter(r=>!r.hasWorkflow).length,
    failedFullyApproved:failed.filter(r=>r.approval?.remaining===0&&!r.approval.rejected).length,
    pendingOlderThan24h:ages.filter(h=>h>=24).length,pendingAgeKnown:ages.length,oldestPendingHours:ages.length?Math.max(...ages):null};
  const end=offset+maxResults;
  return {requests:filtered.slice(offset,end),matched:filtered.length,counts,analytics,offset,
    nextOffset:end<filtered.length?end:null,truncated:end<filtered.length,
    countExact:all.length===rows.length&&unique.length===all.length&&unknownDates===0,
    unknownDates,filter:{state,states,from,to,lastDays,olderThanHours,ownerGroup,kind},asOf:new Date(now).toISOString()};
}
export async function listMyRequests(client,query={}){
  return {...queryPage(await requests(client,{mine:true}),query),scope:'mine',
    note:'Only requests submitted by this authenticated user. Dates use UTC. Counts refer to the filtered collection. Workflow state is tracked by Pluto; no live Argo read.'};
}
export async function getMyRequestStatus(client,requestId){
  if(!Number.isSafeInteger(requestId)||requestId<1)throw new Error('Invalid requestId');
  const all=await requests(client,{mine:true});
  const item=all.find(r=>r?.id===requestId);
  if(!item)throw new Error('Request not found among your own Requests');
  const status=safeRequest(item);
  if(!status)throw new Error('Request state unavailable');
  return {request:status,note:'Workflow status from Pluto tracking, not a direct live query to Argo. Raw failure details are intentionally withheld from the model.'};
}
export async function listActionableRequests(client,query={}){
  return {...queryPage(await requests(client,{actionable:true}),query),scope:'actionable',
    note:'Pluto actionable queue; the actual action endpoint may enforce further permission, approval and live-node checks. No approval or resume action is exposed.'};
}
// The default collection applies Pluto's server-side own/team/admin scoping.
export async function listVisibleRequests(client,query={}){
  const {scope='visible',...filters}=query;
  if(scope!=='visible'&&scope!=='admin')throw new Error('Invalid scope');
  if(scope==='admin')await readAdminCleanup(client); // real admin-only endpoint; no client-provided role
  return {...queryPage(await requests(client,{visible:true}),filters),scope,
    note:scope==='admin'?'Admin collection authorized by Pluto at read time.':'All requests currently visible to your identity, not necessarily every platform request.'};
}
export async function getVisibleRequestStatus(client,requestId){
  if(!Number.isSafeInteger(requestId)||requestId<1)throw new Error('Invalid requestId');
  const item=(await requests(client,{visible:true})).find(r=>r?.id===requestId);
  const status=safeRequest(item);
  if(!status)throw new Error('Request not available to this user');
  return {request:status,note:'Authorized visible collection; no direct ID endpoint or raw errors.'};
}
async function readAdminCleanup(client){
  // Actual Pluto router /cleanup/status uses allow:['user'] and principalResolver.isAdmin.
  // Status is rechecked on EVERY admin tool call; missing or denied route fails closed.
  const data=await client.json('/api/platform-requests/cleanup/status');
  if(!data||typeof data.enabled!=='boolean'||!Array.isArray(data.entries))throw new Error('Admin status unavailable');
  return data;
}
export async function getMaintenanceStatus(client){
  const data=await client.json('/api/platform-requests/maintenance');
  if(!data||typeof data.enabled!=='boolean')throw new Error('Maintenance status unavailable');
  return {enabled:data.enabled};
}
export async function getAdminOverview(client){
  const cleanup=await readAdminCleanup(client);
  const [rows,maintenance]=await Promise.all([requests(client,{visible:true}),getMaintenanceStatus(client)]);
  const page=queryPage(rows,{maxResults:1});
  const cleanupCounts=Object.fromEntries(['pending','tracked','blocked'].map(k=>[k,cleanup.entries.filter(e=>e?.status===k).length]));
  return {scope:'admin',requests:{matched:page.matched,countExact:page.countExact,counts:page.counts,analytics:page.analytics},
    maintenance:maintenance.enabled,cleanup:{enabled:cleanup.enabled,counts:cleanupCounts,countExact:Object.values(cleanupCounts).reduce((a,b)=>a+b,0)===cleanup.entries.length,
      lastSync:validDate(cleanup.lastSync),syncError:typeof cleanup.error==='string'&&!!cleanup.error},
    asOf:page.asOf,note:'Current authorized counts and maintenance/cleanup status; no raw registry entries or error strings.'};
}
async function resources(client){
  const found=[];const seen=new Set();let cursor;let truncated=false;
  for(let page=0;page<10;page++){
    const body=await client.json('/api/catalog/entities/by-query',cursor?{cursor}:{filter:'kind=resource',limit:100});
    if(!Array.isArray(body?.items))throw new Error('Unexpected Catalog resource response');
    for(const entity of body.items){const resource=safeResource(entity);if(resource&&!seen.has(resource.ref)){found.push(resource);seen.add(resource.ref);}else if(!resource)truncated=true;}
    const next=body.pageInfo?.nextCursor;
    if(!next)break;
    if(next===cursor||page===9){truncated=true;break;}
    cursor=next;
  }
  return {found,truncated};
}
export async function listVisibleResources(client,{query='',owner,myTeams=false,offset=0,maxResults=20}={}){
  if(typeof query!=='string'||query.length>120)throw new Error('Invalid query');
  if(owner!==undefined&&!groupRef(owner))throw new Error('Invalid owner filter');
  if(typeof myTeams!=='boolean'||(owner&&myTeams))throw new Error('Use owner or myTeams, not both');
  let teams;
  if(myTeams){
    // Auth plugin returns identity ownership refs for the same signed-in bearer.
    const identity=await client.json('/api/auth/v1/userinfo');
    if(!Array.isArray(identity?.ownershipEntityRefs))throw new Error('Current team memberships unavailable');
    teams=new Set(identity.ownershipEntityRefs.map(groupRef).filter(Boolean).map(v=>v.toLowerCase()));
  }
  if(!Number.isSafeInteger(offset)||offset<0||offset>1000||!Number.isSafeInteger(maxResults)||maxResults<1||maxResults>50)throw new Error('Invalid page');
  const {found,truncated}=await resources(client);
  const q=query.trim().toLowerCase();
  const normalizedOwner=r=>!r.owner?null:r.owner.toLowerCase().includes(':')?r.owner.toLowerCase():r.owner.includes('/')?'group:'+r.owner.toLowerCase():'group:default/'+r.owner.toLowerCase();
  const matched=found.filter(r=>(!owner||normalizedOwner(r)===owner.toLowerCase())&&(!teams||teams.has(normalizedOwner(r)))&&(!q||[r.name,r.ref,r.title,r.resourceType,r.type,r.owner].some(v=>String(v||'').toLowerCase().includes(q))));
  return {resources:matched.slice(offset,offset+maxResults),matched:matched.length,offset,nextOffset:offset+maxResults<matched.length?offset+maxResults:null,countExact:!truncated,
    truncated:truncated||offset+maxResults<matched.length,
    note:'These are Catalog Resources readable by this user; being visible does not imply creation or ownership.'};
}
export async function listMyResources(client,{maxResults=20}={}){
  const [own,inventory]=await Promise.all([requests(client,{mine:true}),resources(client)]);
  const created=own.filter(r=>r?.state==='SUCCEEDED'&&r.kind==='CREATE');
  const found=[];const seen=new Set();
  for(const request of created.sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')))){
    for(const resource of inventory.found){
      const exact=typeof request.resultRef==='string'&&request.resultRef.toLowerCase()===resource.ref;
      const nameAndType=resource.name?.toLowerCase()===String(request.resourceName||'').toLowerCase()
        && resource.resourceType&&resource.resourceType.toLowerCase()===String(request.resourceType||'').toLowerCase();
      if(!exact&&!nameAndType||seen.has(resource.ref))continue;
      found.push({...resource,linkedRequestId:request.id,linkage:exact?'request_result_ref':'matching_name_and_type'});seen.add(resource.ref);
    }
  }
  return {resources:found.slice(0,maxResults),matched:found.length,
    truncated:inventory.truncated||found.length>maxResults,
    note:'Only successful CREATE Requests linked to currently visible Catalog Resources. Name/type linkage is suggestive, not proof that the current object is the original. Deleted/unregistered resources will be absent.'};
}
export async function getResourceSummary(client,resourceRef){
  if(typeof resourceRef!=='string'||resourceRef.length>190)throw new Error('Invalid resource ref');
  const m=REF.exec(resourceRef);
  if(!m||m[1].includes('..')||m[2].includes('..'))throw new Error('Expected resource:<namespace>/<name>');
  const entity=await client.json(`/api/catalog/entities/by-name/resource/${m[1]}/${m[2]}`);
  const resource=safeResource(entity);
  if(!resource||resource.ref!==resourceRef.toLowerCase())throw new Error('Resource not visible to this user');
  let linkedRequests=[],linkageAvailable=false;
  try{
    const rows=await requests(client,{visible:true});
    linkedRequests=rows.map(safeRequest).filter(r=>r?.state==='SUCCEEDED'&&r.kind==='CREATE'&&r.resultRef===resource.ref).sort(byTimeDesc).slice(0,10).map(r=>({id:r.id,state:r.state,createdAt:r.createdAt}));
    linkageAvailable=true;
  }catch{/* Catalog metadata is still available; do not guess the link. */}
  return {resource,linkedRequests,linkageAvailable,note:'Catalog metadata and exact resultRef matches in the authorized retained request collection. A match is a recorded relation, not proof of current provenance; no live Kubernetes status.'};
}
