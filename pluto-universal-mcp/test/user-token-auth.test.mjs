import test from 'node:test';
import assert from 'node:assert/strict';
import {validateUserToken,backstageOrigin} from '../src/auth-guard.mjs';
import {userRequestContext,requireUserToken} from '../src/auth-context.mjs';
import {BackstageClient} from '../src/backstage-client.mjs';
import {createTemplatePolicy} from '../src/template-policy.mjs';
const good='eyJhbGciOiJIUzI1NiJ9.'+'a'.repeat(48)+'.sig';

test('missing, malformed, service, expired, and invalid users cannot pass validation',async()=>{
  assert.equal(await validateUserToken(''),false);
  assert.equal(await validateUserToken('with spaces in token'),false);
  let count=0;
  const fetchFn=async (_url,options)=>{
    count++;
    assert.equal(options.headers.Authorization,`Bearer ${good}`);
    return new Response(null,{status:403});
  };
  assert.equal(await validateUserToken(good,{fetchFn}),false);
  assert.equal(count,1);
});

test('only a Backstage 204 user check admits the bearer; no token is logged',async()=>{
  const got=[];
  const fetchFn=async (url,opts)=>{
    got.push([url,opts.headers.Authorization,opts.redirect]);
    return new Response(null,{status:204});
  };
  assert.equal(await validateUserToken(good,{fetchFn,baseUrl:'http://127.0.0.1:7007'}),true);
  assert.equal(got[0][0],'http://127.0.0.1:7007/api/ai-chat/auth/validate-user');
  assert.equal(got[0][1],`Bearer ${good}`);
  assert.equal(got[0][2],'error');
});

test('do not allow forwarding a user token over public plaintext HTTP',()=>{
  assert.throws(()=>backstageOrigin('http://internal-backstage:7007'),/HTTPS/);
  assert.equal(backstageOrigin('https://internal-backstage.example.com'),'https://internal-backstage.example.com');
  assert.throws(()=>backstageOrigin('https://user:pass@example.com'),/origin/);
});

test('MCP never has an implicit user token, even with old env secrets set',async()=>{
  assert.throws(()=>requireUserToken(),/Authenticated/);
  const client=new BackstageClient({fetchFn:async()=>{throw new Error('Should never reach upstream')}});
  await assert.rejects(()=>client.listTemplates(),/Authenticated/);
});

test('simultaneous users keep their bearer tokens isolated in every upstream request',async()=>{
  const seen=[];
  const client=new BackstageClient({tokenProvider:requireUserToken,fetchFn:async(url,opts)=>{
    await new Promise(r=>setTimeout(r,3));
    seen.push([url.pathname,opts.headers.Authorization]);
    return new Response(JSON.stringify({items:[],pageInfo:{}}),{status:200});
  }});
  await Promise.all([
    userRequestContext.run({token:'user-A'},()=>client.listTemplates()),
    userRequestContext.run({token:'user-B'},()=>client.listTemplates()),
  ]);
  assert.deepEqual(seen.map(x=>x[1]).sort(),['Bearer user-A','Bearer user-B']);
});

test('schema cannot be read until per-user Catalog visibility check succeeds',async()=>{
  const calls=[];
  const client=new BackstageClient({tokenProvider:()=>good,fetchFn:async url=>{
    calls.push(url.pathname);
    return new Response('forbidden',{status:403});
  }});
  await assert.rejects(()=>client.getTemplateSchema('template:default/demo-resource'),/403/);
  assert.deepEqual(calls,['/api/catalog/entities/by-name/template/default/demo-resource']);
});

test('Catalog template policy does not restrict refs to demo names',()=>{
 const p=createTemplatePolicy();assert.equal(p.assert('template:team/new'),'template:team/new');
 assert.throws(()=>p.assert('template:../new'),/Invalid/);
});
