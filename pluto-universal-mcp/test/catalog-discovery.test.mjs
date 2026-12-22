import test from 'node:test';
import assert from 'node:assert/strict';
import {BackstageClient} from '../src/backstage-client.mjs';
import {createTemplatePolicy} from '../src/template-policy.mjs';
import {readRuntimeConfig} from '../src/runtime-config.mjs';
const entity=(name,namespace='default')=>({kind:'Template',metadata:{name,namespace,title:name},spec:{type:'service'}});
const json=(data,status=200)=>new Response(JSON.stringify(data),{status});
test('catalog mode discovers additions without restart and honors caller visibility on each page',async()=>{
 let a=[entity('demo-resource'),entity('coordinate-demo')];
 const b=[entity('team-b','other')]; let token='A'; const seen=[];
 const client=new BackstageClient({tokenProvider:()=>token,fetchFn:async(url,opts)=>{
  seen.push(opts.headers.Authorization); assert.equal(url.pathname,'/api/catalog/entities/by-query');
  const rows=opts.headers.Authorization==='Bearer A'?a:b;
  if(url.searchParams.has('cursor'))return json({items:rows.slice(1),pageInfo:{}});
  assert.equal(url.searchParams.get('filter'),'kind=template');
  return json({items:rows.slice(0,1),pageInfo:rows.length>1?{nextCursor:'second'}:{}});
 }});
 const policy=readRuntimeConfig({}).templatePolicy;
 assert.equal((await policy.discover(client,{})).matched,2);
 a.push(entity('new-template','team-a'));
 const result=await policy.discover(client,{});
 assert.equal(result.matched,3);assert.equal(result.scope,'catalog_visible');
 assert.ok(result.templates.some(t=>t.ref==='template:team-a/new-template'));
 token='B';assert.deepEqual((await policy.discover(client,{})).templates.map(t=>t.ref),['template:other/team-b']);
 assert.equal(seen.at(-1),'Bearer B');
 token='A';const page=await policy.discover(client,{maxResults:1,offset:1});
 assert.equal(page.nextOffset,2);assert.equal(page.truncated,true);assert.equal(page.matched,3);
 assert.equal((await policy.discover(client,{query:'new-template'})).matched,1);
});
test('catalog mode accepts new valid refs but rejects malformed refs and schema reads denied by Catalog',async()=>{
 const policy=createTemplatePolicy();
 assert.equal(policy.assert('template:team-a/new-template'),'template:team-a/new-template');
 assert.throws(()=>policy.assert('template:../new-template'),/Invalid/);
 const seen=[];const client=new BackstageClient({tokenProvider:()=> 'A',fetchFn:async(url)=>{seen.push(url.pathname);return json({},403);}});
 await assert.rejects(()=>client.getTemplateSchema('template:team-a/new-template'),/403/);
 assert.deepEqual(seen,['/api/catalog/entities/by-name/template/team-a/new-template']);
 await assert.rejects(()=>policy.discover(client,{}),/403/);
});
test('no feature variables required on local startup; legacy Catalog is compatible; restrictive old config fails closed',()=>{
 const c=readRuntimeConfig({});assert.equal(c.templatePolicy.dataMode,'catalog');assert.equal(c.host,'127.0.0.1');assert.equal(c.port,3100);assert.equal(c.baseUrl,'http://127.0.0.1:7007');
 assert.equal(readRuntimeConfig({MCP_DATA_MODE:'catalog'}).templatePolicy.dataMode,'catalog');
 for (const env of [{MCP_DATA_MODE:'demo'},{MCP_DATA_MODE:'approved'},{MCP_APPROVED_TEMPLATES:'template:default/old'},{MCP_ENABLE_APPROVED_TEMPLATES:'1'}])assert.throws(()=>readRuntimeConfig(env),/Legacy restrictive/);
});
