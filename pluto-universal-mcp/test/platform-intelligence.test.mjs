import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BackstageClient} from '../src/backstage-client.mjs';
import {listQuotaProjects,getQuotaSummary,listCatalogIdentities,getMyAccess,getTeamOverview} from '../src/platform-intelligence.mjs';
import {listVisibleRequests} from '../src/self-service.mjs';
const row=(over={})=>({project:'team-a',location:'private/path',label:'Private location',limits:{cpuCores:10,memoryGib:0,storageGib:100},used:{cpuCores:8,memoryGib:1,storageGib:null,syncedAt:'2026-01-01T00:00:00Z'},usageStale:true,updatedBy:'PRIVATE_ACTOR',...over});
const entity=(kind,name,relations=[])=>({kind,metadata:{name,namespace:'default',title:name,annotations:{secret:'PRIVATE_SECRET'}},relations,spec:{profile:{email:'PRIVATE_EMAIL'}}});
function fixture(admin=false){
 const calls=[];let denied=false;
 const members=[entity('User','visible-user',[{type:'memberOf',targetRef:'group:default/team-a'}]),entity('User','other-user',[{type:'memberOf',targetRef:'group:default/team-b'}])];
 const group=entity('Group','team-a',[{type:'hasMember',targetRef:'user:default/invisible-user'}]);
 const client=new BackstageClient({tokenProvider:()=> 'user-token',fetchFn:async(url,init)=>{
  calls.push({path:url.pathname,qs:Object.fromEntries(url.searchParams),auth:init.headers.Authorization});assert.equal(init.method,'GET');
  const json=v=>Response.json(v),forbid=()=>Response.json({}, {status:403});
  if(url.pathname==='/api/config/quotas/projects')return json(admin?{'team-a':'team-a','team-b':'team-b'}:{'team-a':'team-a'});
  if(url.pathname==='/api/config/quotas'){
   if(denied)return forbid();const project=url.searchParams.get('project');
   if(project===null)return admin?json({quotas:[row({stale:true}),row({project:'team-b',location:'b'})]}):forbid();
   if(project!=='team-a')return forbid();
   return json({project,quotas:[row(),row({location:'unsynced',used:{cpuCores:0,memoryGib:null,storageGib:null,syncedAt:null}})]});
  }
  if(url.pathname==='/api/auth/v1/userinfo')return json({userEntityRef:'user:default/me',ownershipEntityRefs:['group:default/team-a','user:default/me']});
  if(url.pathname==='/api/platform-requests/cleanup/status')return admin&&!denied?json({enabled:true,entries:[]}):forbid();
  if(url.pathname==='/api/catalog/entities/by-name/group/default/team-a')return json(group);
  if(url.pathname==='/api/catalog/entities/by-query'){
   const filter=url.searchParams.get('filter');return json({items:filter==='kind=user'?members:filter==='kind=group'?[group]:[{kind:'Resource',metadata:{name:'db'},spec:{owner:'group:default/team-a'}}],pageInfo:{}});
  }
  if(url.pathname==='/api/platform-requests/requests')return json([{id:1,state:'FAILED',kind:'CREATE',createdAt:'2026-01-01T00:00:00Z',ownerGroup:'group:default/team-a',error:'timeout PRIVATE_SECRET',workflowName:'wf',policy:{mode:'SINGLE'},approvals:[{decision:'approve',approver:'user:default/me'}]},{id:2,state:'PENDING_APPROVAL',kind:'CREATE',createdAt:'2026-01-01T00:00:00Z',ownerGroup:'group:default/team-a'}]);
  return Response.json({}, {status:404});
 }});
 return {client,calls,revoke:()=>{denied=true}};
}
test('project quota authorized read: recorded usage, missing, zero, exact limits and 80% threshold',async()=>{
 const {client,calls}=fixture();assert.deepEqual((await listQuotaProjects(client)).items,[{project:'team-a'}]);
 const d=await getQuotaSummary(client,{project:'team-a'});assert.equal(d.matched,2);assert.equal(d.items[0].dimensions.cpuCores.percent,80);assert.equal(d.items[0].dimensions.cpuCores.status,'near');
 assert.equal(d.items[0].dimensions.memoryGib.status,'over');assert.equal(d.items[0].dimensions.memoryGib.percent,null);assert.equal(d.items[0].freshness,'stale');
 assert.equal(d.items[1].dimensions.cpuCores.used,null);assert.equal(d.items[1].freshness,'missing');assert.doesNotMatch(JSON.stringify(d),/PRIVATE_ACTOR/);
 await assert.rejects(()=>getQuotaSummary(client,{project:'team-b'}),/403/);await assert.rejects(()=>getQuotaSummary(client,{scope:'admin'}),/403/);
 await assert.rejects(()=>getQuotaSummary(client,{project:''}),/Invalid/);assert.ok(calls.every(x=>x.auth==='Bearer user-token'));
});
test('global quota uses protected endpoint, never mistakes orphan location for usage staleness, revocation effective',async()=>{
 const f=fixture(true);const d=await getQuotaSummary(f.client,{scope:'admin',maxResults:1});assert.equal(d.matched,2);assert.equal(d.nextOffset,1);assert.equal(d.items[0].orphanLocation,true);assert.equal(d.items[0].freshness,'unknown');assert.equal(d.summary.unknownFreshness,2);
 f.revoke();await assert.rejects(()=>getQuotaSummary(f.client,{scope:'admin'}),/403/);
});
test('directory membership uses visible user entities only; no hidden hasMember references or profiles',async()=>{
 const f=fixture();const d=await listCatalogIdentities(f.client,{kind:'user',groupRef:'group:default/team-a'});
 assert.equal(d.matched,1);assert.equal(d.items[0].ref,'user:default/visible-user');assert.doesNotMatch(JSON.stringify(d),/invisible-user|other-user|PRIVATE_/);
 await assert.rejects(()=>listCatalogIdentities(f.client,{kind:'user',groupRef:'group:default/team-b'}));await assert.rejects(()=>listCatalogIdentities(f.client,{kind:'user',groupRef:'group:default/..'}));
});
test('access rechecks current user/admin and uses 403 only as a denied probe',async()=>{
 const f=fixture(true);assert.equal((await getMyAccess(f.client)).admin,'yes');f.revoke();assert.equal((await getMyAccess(f.client)).admin,'no');
 const unknown={json:async(path)=>{if(path.includes('userinfo'))return {userEntityRef:'user:default/me',ownershipEntityRefs:[]};throw Error('503');}};
 assert.equal((await getMyAccess(unknown)).admin,'unknown');
});
test('team report combines independent sources and marks quota or admin denial unavailable',async()=>{
 const f=fixture();const t=await getTeamOverview(f.client,{groupRef:'group:default/team-a'});assert.equal(t.members.matched,1);assert.equal(t.resources.matched,1);assert.equal(t.requests.matched,2);assert.equal(t.quota.matched,2);
 f.revoke();const partial=await getTeamOverview(f.client,{groupRef:'group:default/team-a',scope:'admin'});assert.equal(partial.quota,null);assert.equal(partial.requests,null);assert.equal(partial.resources.matched,1);
});
test('analytics count all filtered rows BEFORE paging and count historical age from creation',async()=>{
 const d=await listVisibleRequests(fixture().client,{maxResults:1});assert.equal(d.requests.length,1);assert.equal(d.analytics.byKind.CREATE,2);assert.equal(d.analytics.ownerGroups[0].group,'group:default/team-a');assert.equal(d.analytics.ownerGroups[0].total,2);assert.equal(d.analytics.failedWithWorkflow,1);assert.equal(d.analytics.failedFullyApproved,1);assert.equal(d.analytics.failureCategories.TIMEOUT,1);assert.ok(d.analytics.oldestPendingHours>24);
});
