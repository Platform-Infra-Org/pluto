import {test} from 'node:test';import assert from 'node:assert/strict';
import {BackstageClient} from '../src/backstage-client.mjs';
import {listVisibleRequests,getVisibleRequestStatus,listVisibleResources,getResourceSummary,getMaintenanceStatus,getAdminOverview} from '../src/self-service.mjs';
const req=(id,state='SUCCEEDED',more={})=>({id,state,kind:'CREATE',createdAt:'2026-01-01T00:00:00Z',ownerGroup:'group:default/team-a',params:{password:'LEAK_ME'},...more});
const resource=(name,owner)=>({kind:'Resource',metadata:{name,namespace:'default',annotations:{secret:'LEAK_ME'}},spec:{owner,type:'database'}});
function make(role='member'){
 const calls=[];const rows=[req(1,'SUCCEEDED',{resultRef:'resource:default/db-a'}),req(2,'PENDING_APPROVAL'),req(3,'SUCCEEDED',{resultRef:'resource:default/db-a',resourceName:'db-a',kind:'UPDATE'}),req(4,'SUCCEEDED',{resourceName:'db-a',resourceType:'database'})];
 const other=req(50,'FAILED',{ownerGroup:'group:default/team-b',error:'FORBIDDEN LEAK_ME'});
 const client=new BackstageClient({tokenProvider:()=>role==='admin'?'admin-user-token':'member-user-token',fetchFn:async(url,init)=>{
   calls.push({path:url.pathname,query:Object.fromEntries(url.searchParams),auth:init.headers.Authorization,method:init.method});
   assert.equal(init.method,'GET');const admin=role==='admin';
   const json=value=>Response.json(value);
   if(url.pathname==='/api/platform-requests/cleanup/status')return admin?json({enabled:true,entries:[{status:'blocked',key:'LEAK_ME',reason:'LEAK_ME'},{status:'tracked'}],error:'LEAK_ME'}):Response.json({}, {status:403});
   if(url.pathname==='/api/platform-requests/maintenance')return json({enabled:false});
   if(url.pathname==='/api/platform-requests/requests')return json(admin?[...rows,other]:rows);
   if(url.pathname==='/api/auth/v1/userinfo')return json({ownershipEntityRefs:['group:default/team-a','user:default/me']});
   if(url.pathname==='/api/catalog/entities/by-query')return json({items:[resource('db-a','group:default/team-a'),resource('db-b','group:default/team-b')],pageInfo:{}});
   if(url.pathname==='/api/catalog/entities/by-name/resource/default/db-a')return json(resource('db-a','group:default/team-a'));
   return Response.json({}, {status:404});
 }});
 return {client,calls,revoke:()=>{role='member';}};
}
test('admin-only overview and global list use the real admin-only GET before any global collection read',async()=>{
 const x=make('admin');
 const o=await getAdminOverview(x.client);
 assert.equal(o.requests.matched,5);assert.equal(o.requests.counts.FAILED,1);assert.deepEqual(o.cleanup.counts,{pending:0,tracked:1,blocked:1});assert.equal(o.cleanup.syncError,true);assert.doesNotMatch(JSON.stringify(o),/LEAK_ME/);
 assert.equal(x.calls[0].path,'/api/platform-requests/cleanup/status');assert.ok(x.calls.every(c=>c.auth==='Bearer admin-user-token'));
 const page=await listVisibleRequests(x.client,{scope:'admin',state:'FAILED'});
 assert.equal(page.scope,'admin');assert.equal(page.requests[0].id,50);
 x.revoke();const before=x.calls.length;
 await assert.rejects(()=>getAdminOverview(x.client),/403|permission/i);
 await assert.rejects(()=>listVisibleRequests(x.client,{scope:'admin'}),/403|permission/i);
 assert.deepEqual(x.calls.slice(before).map(c=>c.path),['/api/platform-requests/cleanup/status','/api/platform-requests/cleanup/status']);
});
test('ordinary user cannot use admin tools and sees only collection authorized by Pluto',async()=>{
 const x=make();await assert.rejects(()=>getAdminOverview(x.client));await assert.rejects(()=>listVisibleRequests(x.client,{scope:'admin'}));
 assert.ok(x.calls.every(c=>c.path==='/api/platform-requests/cleanup/status'));
 const list=await listVisibleRequests(x.client,{olderThanHours:24,ownerGroup:'group:default/team-a'});
 assert.equal(list.scope,'visible');assert.equal(list.matched,4);
 await assert.rejects(()=>getVisibleRequestStatus(x.client,50),/not available/);
 assert.equal((await getVisibleRequestStatus(x.client,2)).request.id,2);assert.ok(x.calls.every(c=>!c.path.includes('/requests/50')));
 assert.equal((await getMaintenanceStatus(x.client)).enabled,false);
});
test('owner and query constrain resources; team filter uses current signed-in identity, no widening on error',async()=>{
 const x=make();const a=await listVisibleResources(x.client,{query:'db',myTeams:true});
 assert.equal(a.matched,1);assert.equal(a.resources[0].ref,'resource:default/db-a');assert.doesNotMatch(JSON.stringify(a),/LEAK_ME/);
 const b=await listVisibleResources(x.client,{query:'db',maxResults:1});assert.equal(b.matched,2);assert.equal(b.nextOffset,1);assert.equal(b.countExact,true);
 const c=await listVisibleResources(x.client,{query:'db',offset:1,maxResults:1});assert.equal(c.resources[0].ref,'resource:default/db-b');
 await assert.rejects(()=>listVisibleResources(x.client,{myTeams:true,owner:'group:default/team-b'}));
});
test('resource linkage is exact successful CREATE resultRef, not name similarity or UPDATE',async()=>{
 const x=make();const d=await getResourceSummary(x.client,'resource:default/db-a');
 assert.equal(d.linkageAvailable,true);assert.deepEqual(d.linkedRequests.map(r=>r.id),[1]);assert.doesNotMatch(JSON.stringify(d),/LEAK_ME/);
 assert.equal(d.resource.owner,'group:default/team-a');
});
