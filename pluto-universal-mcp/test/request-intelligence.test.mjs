import {test} from 'node:test';import assert from 'node:assert/strict';
import {listMyRequests,listActionableRequests,getMyRequestStatus} from '../src/self-service.mjs';
const rows=Array.from({length:75},(_,i)=>({id:i+1,state:i%3===0?'FAILED':'PENDING_APPROVAL',kind:'CREATE',resourceName:'private-resource',resourceType:'db',createdAt:i<60?'2026-12-18T12:00:00Z':'2026-12-01T12:00:00Z',updatedAt:'2026-12-19T00:00:00Z',ownerGroup:'group:default/team-one',policy:{mode:'N_OF_M',n:2},approvals:[{decision:'approve',approver:'private-person',note:'SECRET_NOTE'},{decision:'approve',approver:'PRIVATE-PERSON',note:'SECRET_NOTE'}],params:{password:'DO_NOT_EXPORT'},error:'DO_NOT_EXPORT',internalAction:undefined,suspendedNodes:[{approverGroup:'group:default/finance',inputs:[{name:'secret',value:'DO_NOT_EXPORT'}],suppliedOutputs:[{required:true,default:'DO_NOT_EXPORT'}]},{approverGroup:'',inputs:[]}]}));
const calls=[];const client={json:async(path,params)=>{calls.push({path,params});assert.equal(path,'/api/platform-requests/requests');if(params.mine===1)return rows;if(params.scope==='actionable')return rows.slice(0,4);throw Error('scope violation');}};
test('counts computed before pagination over exact scoped date range and state filter',async()=>{
 const r=await listMyRequests(client,{from:'2026-12-18',to:'2026-12-18',maxResults:7,offset:7});assert.equal(r.matched,60);assert.equal(r.counts.FAILED,20);assert.equal(r.counts.PENDING_APPROVAL,40);assert.equal(r.requests.length,7);assert.equal(r.requests[0].id,53);assert.equal(r.nextOffset,14);assert.equal(r.countExact,true);assert.deepEqual(calls.at(-1).params,{mine:1});
 const f=await listMyRequests(client,{states:['FAILED'],maxResults:2});assert.equal(f.matched,25);assert.equal(f.counts.PENDING_APPROVAL,0);
});
test('distinct approvals, role separation and gate scope; secrets/notes/approver identities never exported',async()=>{
 const {request:r}=await getMyRequestStatus(client,1);assert.deepEqual(r.approval,{mode:'N_OF_M',required:2,granted:1,remaining:1,rejected:false});assert.equal(r.ownerGroup,'group:default/team-one');assert.equal(r.gates.steps[0].group,'group:default/finance');assert.equal(r.gates.steps[1].scope,'admin_only');assert.equal(r.gates.steps[0].requiredInputs,1);
 assert.doesNotMatch(JSON.stringify(r),/DO_NOT_EXPORT|SECRET_NOTE|private-person|PRIVATE-PERSON/);
});
test('action queue uses only authorized scope; absent and out-of-scope IDs never call detail',async()=>{
 const q=await listActionableRequests(client,{maxResults:2});assert.equal(q.scope,'actionable');assert.equal(q.matched,4);assert.deepEqual(calls.at(-1).params,{scope:'actionable'});
 await assert.rejects(()=>getMyRequestStatus(client,1000),/not found/);assert.deepEqual(calls.at(-1).params,{mine:1});
});
test('invalid date/state/paging rejected rather than widened and missing dates qualify counts',async()=>{
 for(const query of [{from:'2026-02-30'},{lastDays:7,from:'2026-12-01'},{state:'FAILED',states:['FAILED']},{offset:-1},{from:'2026-12-19',to:'2026-12-18'}])await assert.rejects(()=>listMyRequests(client,query));
 const res=await listMyRequests({json:async()=>[{...rows[0],createdAt:undefined},rows[1]]},{from:'2026-12-18'});assert.equal(res.matched,1);assert.equal(res.countExact,false);assert.equal(res.unknownDates,1);
});
