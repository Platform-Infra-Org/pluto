import {test} from 'node:test';
import assert from 'node:assert/strict';
import {listMyRequests,getMyRequestStatus,listActionableRequests,listVisibleResources,listMyResources,getResourceSummary} from '../src/self-service.mjs';

const reqs=[
  {id:3,kind:'CREATE',resourceType:'bucket',resourceName:'mine',resultRef:'resource:default/mine',state:'SUCCEEDED',createdAt:'2026-11-20T12:00:00Z',workflowPhase:'Succeeded',params:{secret:'DO_NOT_LEAK'},secretEnc:'DO_NOT_LEAK',error:'Bearer DO_NOT_LEAK'},
  {id:4,kind:'CREATE',resourceType:'database',resourceName:'faildb',state:'FAILED',error:'Connection refused to password=DO_NOT_LEAK',createdAt:'2026-11-21T12:00:00Z'},
  {id:5,kind:'DELETE',resourceType:'bucket',resourceName:'other',state:'PENDING_APPROVAL',createdAt:'2026-11-22T12:00:00Z'},
];
const inventory={items:[
  {kind:'Resource',metadata:{name:'mine',namespace:'default',annotations:{'platform.io/resource-type':'bucket',secret:'DO_NOT_LEAK'}},spec:{owner:'group:default/team',type:'storage',secret:'DO_NOT_LEAK'}},
  {kind:'Resource',metadata:{name:'unrelated',namespace:'default'},spec:{owner:'group:default/other',type:'database'}}
],pageInfo:{}};
const calls=[];
const client={async json(path,params){
  calls.push({path,params});
  if(path==='/api/platform-requests/requests'){
    if(params?.mine===1)return reqs;
    if(params?.scope==='actionable')return [reqs[2]];
    throw new Error('MUST scope request reads');
  }
  if(path==='/api/catalog/entities/by-query')return inventory;
  if(path==='/api/catalog/entities/by-name/resource/default/mine')return inventory.items[0];
  throw new Error('Unknown endpoint '+path);
}};

test('my requests are scoped to mine=1 and never return raw secrets or params',async()=>{
  calls.length=0;
  const result=await listMyRequests(client,{maxResults:20});
  assert.equal(result.requests.length,3);
  assert.deepEqual(calls.map(x=>x.params),[{mine:1}]);
  assert.ok(!JSON.stringify(result).includes('DO_NOT_LEAK'));
  assert.ok(!JSON.stringify(result).includes('params'));
});
test('status returns broad failure category but not untrusted failure text',async()=>{
  const result=await getMyRequestStatus(client,4);
  assert.equal(result.request.failureCategory,'CONNECTIVITY');
  assert.ok(!JSON.stringify(result).includes('DO_NOT_LEAK'));
  assert.equal(result.request.outcome,'unsuccessful');
});
test('status lookups cannot call insecure request-by-id endpoint',async()=>{
  calls.length=0;
  await assert.rejects(()=>getMyRequestStatus(client,999),/not found among your own/);
  assert.equal(calls.length,1);
  assert.equal(calls[0].path,'/api/platform-requests/requests');
});
test('approvals only use authorized scope=actionable and have no action methods',async()=>{
  const result=await listActionableRequests(client,{maxResults:5});
  assert.equal(result.requests[0].state,'PENDING_APPROVAL');
  assert.equal(calls.at(-1).params.scope,'actionable');
});
test('visible inventory is Catalog-filtered, not guessed from task history',async()=>{
  const result=await listVisibleResources(client,{query:'mine',maxResults:5});
  assert.equal(result.resources.length,1);
  assert.equal(result.resources[0].ref,'resource:default/mine');
  assert.ok(!JSON.stringify(result).includes('DO_NOT_LEAK'));
});
test('created inventory requires both successful CREATE request and current Catalog match',async()=>{
  const result=await listMyResources(client,{maxResults:5});
  assert.equal(result.resources.length,1);
  assert.equal(result.resources[0].linkedRequestId,3);
  assert.equal(result.resources[0].linkage,'request_result_ref');
  assert.equal(result.resources[0].name,'mine');
});
test('direct resource summary uses fixed resource path and strips all spec and annotations secrets',async()=>{
  const data=await getResourceSummary(client,'resource:default/mine');
  assert.equal(data.resource.owner,'group:default/team');
  assert.ok(!JSON.stringify(data).includes('DO_NOT_LEAK'));
  await assert.rejects(()=>getResourceSummary(client,'resource:../../secret'),/Expected resource/);
});
test('my resources do not claim deleted/nonexistent resources are present',async()=>{
  const empty={json:async(path,params)=>path.includes('/requests')?reqs:{items:[],pageInfo:{}}};
  const data=await listMyResources(empty,{});
  assert.equal(data.resources.length,0);
});
test('catalog page cursor loops are bounded and report truncation',async()=>{
  let count=0;const paged={json:async()=>{count++;return {...inventory,pageInfo:{nextCursor:'same'}};}};
  const data=await listVisibleResources(paged,{});
  assert.equal(data.truncated,true);
  assert.ok(count<=3);
});
