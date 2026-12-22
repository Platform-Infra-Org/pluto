import {test} from 'node:test';import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createMcpHandler} from '@modelcontextprotocol/server';
import {toNodeHandler} from '@modelcontextprotocol/node';
import {createBackstageMcpServer} from '../src/server.mjs';
import {createProtectedHttpServer} from '../src/http-core.mjs';
test('real MCP HTTP registrations, native token validation, admin gate and ordinary user denial',async()=>{
 const tokens={admin:'admin-user-token-0123456789',member:'member-user-token-0123456789'};
 const seen=[];
 const backstage=createServer((req,res)=>{
  const auth=req.headers.authorization,admin=auth==='Bearer '+tokens.admin,valid=admin||auth==='Bearer '+tokens.member;
  seen.push({url:req.url,auth,method:req.method});
  if(req.url==='/api/ai-chat/auth/validate-user'){res.writeHead(valid?204:401);res.end();return;}
  const send=(code,x)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(x));};
  if(!valid){send(401,{});return;}
  if(req.url==='/api/platform-requests/cleanup/status'){send(admin?200:403,admin?{enabled:false,entries:[]}:{});return;}
  if(req.url==='/api/platform-requests/requests'){send(200,[{id:1,state:'SUCCEEDED',kind:'CREATE'}]);return;}
  if(req.url==='/api/platform-requests/maintenance'){send(200,{enabled:false});return;}
  if(req.url==='/api/config/quotas/projects'){send(200,{'team-a':'team-a'});return;}
  if(req.url==='/api/config/quotas'){send(admin?200:403,{quotas:[]});return;}
  if(req.url==='/api/config/quotas?project=team-a'){send(200,{project:'team-a',quotas:[]});return;}
  if(req.url==='/api/auth/v1/userinfo'){send(200,{userEntityRef:'user:default/me',ownershipEntityRefs:['group:default/team-a']});return;}
  send(404,{});
 });
 await new Promise(r=>backstage.listen(0,'127.0.0.1',r));
 const baseUrl='http://127.0.0.1:'+backstage.address().port,prior=process.env.BACKSTAGE_BASE_URL;process.env.BACKSTAGE_BASE_URL=baseUrl;
 const handler=createMcpHandler(()=>createBackstageMcpServer());
 const config={baseUrl,mode:'local',allowedHosts:[],maxRequestBytes:131072,maxInflight:4,rateLimit:100,metricsEnabled:false};
 const {server,close}=createProtectedHttpServer({config,mcpHandler:toNodeHandler(handler),onClose:()=>handler.close()});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const host='127.0.0.1:'+server.address().port;config.allowedHosts.push(host);
 let id=0;
 const rpc=async(token,method,params={})=>{
   const r=await fetch('http://'+host+'/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',Authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params})});
   assert.equal(r.status,200);const raw=await r.text();const env=JSON.parse(raw.startsWith('{')?raw:raw.split('\n').find(l=>l.startsWith('data: ')).slice(6));return env.result;
 };
 try{
  const list=await rpc(tokens.member,'tools/list');
  for(const name of ['list_visible_requests','get_visible_request_status','get_maintenance_status','get_admin_overview','list_quota_projects','get_quota_summary','list_catalog_identities','get_my_access','get_team_overview'])assert.ok(list.tools.some(t=>t.name===name));
  assert.ok(!list.tools.some(t=>/approve_request|set_maintenance|retry_request/.test(t.name)));
  const admin=await rpc(tokens.admin,'tools/call',{name:'get_admin_overview',arguments:{}});
  assert.equal(JSON.parse(admin.content[0].text).scope,'admin');
  const cut=seen.length,denied=await rpc(tokens.member,'tools/call',{name:'get_admin_overview',arguments:{}});
  assert.equal(denied.isError,true);
  assert.deepEqual(seen.slice(cut).map(x=>x.url),['/api/ai-chat/auth/validate-user','/api/platform-requests/cleanup/status']);
  const allowed=await rpc(tokens.member,'tools/call',{name:'get_quota_summary',arguments:{project:'team-a'}});assert.equal(JSON.parse(allowed.content[0].text).scope,'project');
  const globalDenied=await rpc(tokens.member,'tools/call',{name:'get_quota_summary',arguments:{scope:'admin'}});assert.equal(globalDenied.isError,true);
  const access=await rpc(tokens.member,'tools/call',{name:'get_my_access',arguments:{}});assert.equal(JSON.parse(access.content[0].text).admin,'no');
  const projects=await rpc(tokens.member,'tools/call',{name:'list_quota_projects',arguments:{}});assert.equal(JSON.parse(projects.content[0].text).matched,1);
  assert.ok(seen.slice(cut).every(x=>x.auth==='Bearer '+tokens.member));assert.ok(seen.every(x=>x.method==='GET'));
 }finally{
  await close();await new Promise(r=>backstage.close(r));
  if(prior===undefined)delete process.env.BACKSTAGE_BASE_URL;else process.env.BACKSTAGE_BASE_URL=prior;
 }
});
