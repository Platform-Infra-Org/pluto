import test from 'node:test';
import assert from 'node:assert/strict';
import {createTemplatePolicy,canonicalTemplateRef} from '../src/template-policy.mjs';
import {readRuntimeConfig} from '../src/runtime-config.mjs';
import {safeSchemaForModel} from '../src/schema-safety.mjs';
import {schemaRevision} from '../src/schema-revision.mjs';
import {BackstageClient} from '../src/backstage-client.mjs';
import {TrafficGuard} from '../src/traffic-guard.mjs';
import {validateUserToken} from '../src/auth-guard.mjs';
const loop={BACKSTAGE_BASE_URL:'http://127.0.0.1:7007'};
test('default policy is dynamic Catalog, validates refs and has no demo allowlist',()=>{
  const policy=createTemplatePolicy();assert.equal(policy.dataMode,'catalog');
  assert.equal(policy.assert('template:team/new-template'),'template:team/new-template');
  assert.equal(policy.refs,undefined);
  for(const ref of ['template:../hi','template:default/__proto__/bad','template:default/foo,template:default/bar'])assert.throws(()=>canonicalTemplateRef(ref));
});
test('production startup requires TLS HTTPS and explicitly configured host',()=>{
  assert.throws(()=>readRuntimeConfig({...loop,MCP_DEPLOYMENT_MODE:'production'}),/TLS/);
  assert.throws(()=>readRuntimeConfig({...loop,MCP_DEPLOYMENT_MODE:'production',TLS_CERT_FILE:'a',TLS_KEY_FILE:'b',MCP_ALLOWED_HOSTS:'mcp.internal'}),/HTTPS/);
  const c=readRuntimeConfig({BACKSTAGE_BASE_URL:'https://backstage.internal',MCP_DEPLOYMENT_MODE:'production',TLS_CERT_FILE:'a',TLS_KEY_FILE:'b',MCP_ALLOWED_HOSTS:'mcp.internal:3443'});
  assert.equal(c.host,'0.0.0.0');assert.equal(c.port,3443);assert.equal(c.templatePolicy.dataMode,'catalog');
  assert.throws(()=>readRuntimeConfig({...loop,BACKSTAGE_TOKEN:'static-service-token'}),/forbidden/);
  assert.throws(()=>readRuntimeConfig({...loop,MCP_DATA_MODE:'approved',MCP_APPROVED_TEMPLATES:'template:default/prod'}),/Legacy restrictive/);
  assert.throws(()=>readRuntimeConfig({...loop,HOST:'0.0.0.0'}),/loopback/);
});
test('model-facing schema strips credentials and sensitive defaults recursively',()=>{
  const schema={steps:[{schema:{properties:{key:{type:'string', 'ui:field':'PlatformSecret',default:'secret123',examples:['secret123'],description:'help'},
      password:{type:'string',default:'private-value',description:'do-not-show'},
      region:{type:'string','ui:options':{proxyPath:'/demo-options/x',headers:{Authorization:'Bearer secret123'},api_key:'secret123'}}}}}],token:'secret123'};
  const safe=safeSchemaForModel(schema);
  assert.equal(safe.steps[0].schema.properties.key.default,undefined);
  assert.equal(safe.steps[0].schema.properties.password['x-ai-sensitive'],true);
  assert.equal(safe.steps[0].schema.properties.password.default,undefined);
  assert.equal(safe.steps[0].schema.properties.password.description,undefined);
  assert.equal(safe.steps[0].schema.properties.key['x-ai-sensitive'],true);
  assert.equal(safe.steps[0].schema.properties.region['ui:options'].proxyPath,'/demo-options/x');
  assert.doesNotMatch(JSON.stringify(safe),/secret123|private-value|do-not-show/);
});
test('approved Catalog discovery is scoped per user and does not list global Catalog',async()=>{
  const seen=[];
  const client=new BackstageClient({tokenProvider:()=> 'user-A',fetchFn:async(url,opts)=>{
    seen.push([url.pathname,opts.headers.Authorization]);
    if(url.pathname.endsWith('/private'))return new Response('No',{status:403});
    if(url.pathname.endsWith('/gone'))return new Response('Not found',{status:404});
    const name=url.pathname.split('/').at(-1);
    return new Response(JSON.stringify({kind:'Template',metadata:{name,title:'Approved '+name,namespace:'default'},spec:{type:'service'}}),{status:200});
  }});
  const refs=['template:default/private','template:default/visible','template:default/gone'];
  const result=await client.listApprovedTemplates(refs,{query:'approved'});
  assert.deepEqual(result.templates.map(t=>t.ref),['template:default/visible']);
  assert.equal(result.matched,1);
  assert.ok(seen.every(([url,auth])=>url.includes('/entities/by-name/')&&auth==='Bearer user-A'));
});
test('request quotas bound concurrent users without keeping tokens or chats',()=>{
  let clock=0;const g=new TrafficGuard({perMinute:2,maxInflight:1,clock:()=>clock});
  const a=g.consume('user-a');assert.equal(a.ok,true);
  assert.equal(g.consume('user-b').status,503);
  a.done();const b=g.consume('user-a');assert.equal(b.ok,true);b.done();
  assert.equal(g.consume('user-a').status,429);
  clock=60001;assert.equal(g.consume('user-a').ok,true);
  assert.ok([...g.buckets.keys()].every(key=>!key.includes('user-a')));
});
test('upstream 5xx is unavailability, not invalid-token claim',async()=>{
  await assert.rejects(()=>validateUserToken('a'.repeat(60),{baseUrl:'http://127.0.0.1:7007',fetchFn:async()=>new Response(null,{status:503})}),/unavailable/);
});

test('stable SHA256 revisions remain unchanged when object key order changes',()=>{
  const a={steps:[{schema:{type:'object',properties:{name:{type:'string'}}}}],title:'test'};
  const b={title:'test',steps:[{schema:{properties:{name:{type:'string'}},type:'object'}}]};
  assert.equal(schemaRevision(a),schemaRevision(b));
  assert.notEqual(schemaRevision(a),schemaRevision({...a,title:'updated'}));
});
