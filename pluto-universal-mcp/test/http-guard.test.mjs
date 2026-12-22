import test from 'node:test';
import assert from 'node:assert/strict';
import {request as httpRequest} from 'node:http';
import {createProtectedHttpServer} from '../src/http-core.mjs';
import {userRequestContext} from '../src/auth-context.mjs';
const token='fake-token-'+('x'.repeat(50));
async function fixture(validate=async()=>true,rateLimit=120){
  const config={mode:'local',allowedHosts:[],maxRequestBytes:1000,maxInflight:3,rateLimit,metricsEnabled:false};
  const seen=[];
  const {server,close}=createProtectedHttpServer({config,validate,mcpHandler:async(req,res)=>{
    const user=userRequestContext.getStore()?.token;seen.push(user);
    const chunks=[];for await (const c of req)chunks.push(c);
    res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({ok:true,user:!!user,bytes:Buffer.concat(chunks).length}));
  }});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  config.allowedHosts.push(`127.0.0.1:${server.address().port}`);
  const post=(headers={},body='{"jsonrpc":"2.0"}')=>fetch(base+'/mcp',{method:'POST',headers:{'content-type':'application/json',...headers},body});
  return {base,post,seen,close};
}
test('HTTP denies missing, bad, or origin-authored requests; passes valid per-user bearer',async()=>{
  const f=await fixture(async t=>t===token);
  try{
    assert.equal((await f.post()).status,401);
    assert.equal((await f.post({Authorization:'Bearer wrong'})).status,401);
    assert.equal((await f.post({Authorization:`Bearer ${token}`,Origin:'https://attacker.example'})).status,403);
    const wrongHost=await new Promise((resolve,reject)=>{
      const req=httpRequest(f.base+'/mcp',{method:'POST',headers:{Host:'evil.example','Content-Type':'application/json','Content-Length':2,Authorization:`Bearer ${token}`}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});
      req.on('error',reject);req.end('{}');
    });
    assert.equal(wrongHost,403);
    const yes=await f.post({Authorization:`Bearer ${token}`});
    assert.equal(yes.status,200);assert.equal((await yes.json()).user,true);
    assert.deepEqual(f.seen,[token]);
    assert.equal((await fetch(f.base+'/healthz')).status,200);
    assert.equal((await fetch(f.base+'/readyz')).status,200);
    assert.equal((await fetch(f.base+'/metrics')).status,404);
  }finally{await f.close();}
});
test('HTTP enforces byte limit and supports fixed per-token rate policy',async()=>{
  const f=await fixture(async()=>true,1);
  try{
    assert.equal((await f.post({Authorization:`Bearer ${token}`},'a'.repeat(1001))).status,413);
    assert.equal((await f.post({Authorization:`Bearer ${token}`},'{}')).status,200);
    assert.equal((await f.post({Authorization:`Bearer ${token}`},'{}')).status,429);
  }finally{await f.close();}
});
test('HTTP reports Backstage validation outages as 503, not a false 401',async()=>{
  const f=await fixture(async()=>{throw new Error('unavailable');});
  try{assert.equal((await f.post({Authorization:`Bearer ${token}`})).status,503);}finally{await f.close();}
});
