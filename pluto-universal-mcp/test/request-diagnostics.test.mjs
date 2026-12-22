import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnoseFailedRequest} from '../src/request-diagnostics.mjs';
const rows=[
  {id:6,kind:'CREATE',state:'FAILED',resourceType:'database',resourceName:'orders',error:'TLS network error credential=TOPSECRET',createdAt:'2026-11-29T12:00:00Z',workflowPhase:'Failed',params:{password:'TOPSECRET'}},
  {id:4,kind:'CREATE',state:'FAILED',resourceType:'bucket',resourceName:'logs',error:'Bearer TOPSECRET server exploded',createdAt:'2026-11-29T12:00:00Z'},
  {id:3,kind:'CREATE',state:'SUCCEEDED',resourceName:'ok',createdAt:'2026-11-29T12:00:00Z'},
];
function fake({live=false,deny=false}={}){const calls=[];return {calls,async json(path,params){calls.push([path,params]);if(path==='/api/platform-requests/requests'&&params?.mine===1)return rows;if(path==='/api/platform-requests/requests/6'){if(deny)throw Error('403 Bearer TOPSECRET');return rows[0];}if(path==='/api/platform-requests/requests/6/workflow'){if(deny)throw Error('401 Bearer TOPSECRET');return live?{workflow:{status:{phase:'Failed',message:'TOPSECRET'}}}:{};}throw Error('Unexpected/unscoped path');}}}
test('diagnosis uses only my Requests and returns sanitized evidence with honest limits',async()=>{
 const c=fake();const x=await diagnoseFailedRequest(c,6);assert.equal(x.diagnosis.category,'CONNECTIVITY');assert.equal(x.sources.argo,'not_checked');assert.equal(x.sources.scaffolder,'not_checked');assert.deepEqual(c.calls.map(v=>v[0]),['/api/platform-requests/requests']);assert.doesNotMatch(JSON.stringify(x),/TOPSECRET|TLS network error|params|password/);
});
test('unknown failure is never asserted as verified root cause',async()=>{
 const x=await diagnoseFailedRequest(fake(),4);assert.equal(x.diagnosis.confidence,'low');assert.equal(x.diagnosis.category,'UNKNOWN');assert.match(x.limitations.join(' '),/root-cause/);
});
test('non-failed request is not misdiagnosed',async()=>{
 const x=await diagnoseFailedRequest(fake(),3);assert.equal(x.diagnosis.status,'NOT_FAILED');assert.equal(x.diagnosis.category,null);
});
test('other users requests cannot be probed through workflow endpoint',async()=>{
 const c=fake({live:true});await assert.rejects(()=>diagnoseFailedRequest(c,222,{deepRead:true}),/not found among your own/);assert.equal(c.calls.length,1);
});
test('optional hardened workflow lookup emits only whitelisted states and never text',async()=>{
 const c=fake({live:true});const x=await diagnoseFailedRequest(c,6,{deepRead:true});assert.equal(x.sources.argo,'tracked_via_pluto');assert.equal(x.evidence.at(-1).value,'Failed');assert.doesNotMatch(JSON.stringify(x),/TOPSECRET/);
});
test('details authorization and network errors fail safely with no data exposure',async()=>{
 const x=await diagnoseFailedRequest(fake({deny:true}),6,{deepRead:true});assert.equal(x.sources.argo,'not_checked');assert.match(x.limitations.join(' '),/unavailable/);assert.doesNotMatch(JSON.stringify(x),/TOPSECRET/);
});

test('authorized detail raises confidence category without leaking error content',async()=>{
 const client={async json(path,params){
   if(path==='/api/platform-requests/requests'&&params?.mine===1)return rows;
   if(path==='/api/platform-requests/requests/4')return {...rows[1],error:'Permission denied Bearer TOPSECRET'};
   if(path==='/api/platform-requests/requests/4/workflow')return {status:{phase:'Failed'}};
   throw Error('unknown');
 }};
 const x=await diagnoseFailedRequest(client,4,{deepRead:true});
 assert.equal(x.diagnosis.category,'PERMISSION');
 assert.equal(x.diagnosis.confidence,'medium');
 assert.doesNotMatch(JSON.stringify(x),/TOPSECRET/);
});

test('mismatched deep detail never triggers a workflow lookup',async()=>{
 const calls=[];
 const client={async json(path,params){
  calls.push(path);
  if(path==='/api/platform-requests/requests'&&params?.mine===1)return rows;
  if(path==='/api/platform-requests/requests/6')return {id:999,state:'FAILED',error:'permission denied'};
  throw Error('Workflow must not be queried after mismatch');
 }};
 const x=await diagnoseFailedRequest(client,6,{deepRead:true});
 assert.deepEqual(calls,['/api/platform-requests/requests','/api/platform-requests/requests/6']);
 assert.equal(x.sources.argo,'not_checked');
 assert.equal(x.diagnosis.category,'CONNECTIVITY');
});
