import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { McpHttpClient } from '../src/mcp-http-client.mjs';
import { createQwenAgent, modelSafeToolData } from '../src/qwen-agent.mjs';

const json = x => JSON.stringify(x);
const toolNames = ['discover_templates', 'get_template_schema','describe_template_form','resolve_dynamic_options'];
const schemas = Object.fromEntries(toolNames.map(name => [name, { name, description: `READ ONLY ${name}`, inputSchema: {type:'object', properties: name === 'discover_templates' ? { query: {type:'string'}} : {templateRef:{type:'string'}}}}]));

async function server(fn) {
  const calls = [];
  const srv = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');
    calls.push({url:req.url, authorization:req.headers.authorization, data:JSON.parse(body)});
    try { await fn(calls.at(-1), res); }
    catch (err) { res.writeHead(500); res.end('mock failure: '+err.message); }
  });
  await new Promise(r=>srv.listen(0,'127.0.0.1',r));
  return { srv, url:`http://127.0.0.1:${srv.address().port}`, calls, close:()=>new Promise(r=>srv.close(r)) };
}
function mcpReply(res, id, result) {
  res.writeHead(200, {'content-type':'text/event-stream'});
  res.end('event: message\ndata: '+json({jsonrpc:'2.0',id,result})+'\n\n');
}
function completion(res, message) {
  res.writeHead(200, {'content-type':'application/json'});
  res.end(json({choices:[{message}]}));
}

test('tools are invoked via authenticated MCP, returned safely to Qwen, and response is Hebrew', async t => {
  let providerStep = 0;
  const mcp = await server(async (item,res) => {
    assert.equal(item.authorization,'Bearer mock-user-capability');
    const {id,method,params} = item.data;
    if (method === 'tools/list') return mcpReply(res,id,{tools:Object.values(schemas)});
    if (method === 'tools/call') {
      let payload;
      if (params.name === 'discover_templates') payload = {matched:3,templates:[
        {ref:'template:default/demo-resource',title:'Demo Resource',name:'demo-resource', description:'Create demo'},
        {ref:'template:default/secret-prod',title:'Internal SECRET production',description:'never send'},
      ]};
      if (params.name === 'describe_template_form') payload = {templateRef:'template:default/demo-resource',title:'Demo Resource',fields:[
        {path:'resourceName',type:'string',required:true},
        {path:'region',type:'string',required:true,uiField:'DynamicSelect'},
      ]};
      if (params.name === 'resolve_dynamic_options') payload={fieldName:'region',options:[{value:'eu-west-1',label:'Ireland'}]};
      return mcpReply(res,id,{content:[{type:'text',text:json(payload)}]});
    }
    throw new Error(method);
  });
  t.after(()=>mcp.close());
  const llm = await server(async (item,res) => {
    assert.equal(item.authorization,'Bearer provider-test-key');
    assert.equal(item.data.model,'qwen/qwen3.8-27b:free');
    assert.equal(item.data.tools.length,4);
    if (providerStep === 1) {
      assert(!json(item.data).includes('Internal SECRET production'),'internal template leaked to provider');
      assert.equal(item.data.messages.at(-1).role,'tool');
    }
    const messages = [
      {role:'assistant', content:null,tool_calls:[{id:'call1',type:'function',function:{name:'discover_templates',arguments:json({query:'Demo',maxResults:20})}}]},
      {role:'assistant', content:null,tool_calls:[{id:'call2',type:'function',function:{name:'describe_template_form',arguments:json({templateRef:'template:default/demo-resource'})}}]},
      {role:'assistant', content:null,tool_calls:[{id:'call3',type:'function',function:{name:'resolve_dynamic_options',arguments:json({templateRef:'template:default/demo-resource',fieldName:'region'})}}]},
      {role:'assistant', content:'הבקשה מוכנה לתצוגה מקדימה, לא הוגשה.'},
    ];
    completion(res, messages[providerStep++]);
  });
  t.after(()=>llm.close());
  const toolsSeen = [];
  const agent = await createQwenAgent({
    mcp:new McpHttpClient({url:mcp.url+'/mcp',capabilityForRequest:async()=> 'mock-user-capability'}),
    apiUrl:llm.url+'/chat/completions',apiKey:'provider-test-key',onTool:name=>toolsSeen.push(name),
  });
  assert.equal(await agent.ask('צור דמו באירלנד'),'הבקשה מוכנה לתצוגה מקדימה, לא הוגשה.');
  assert.deepEqual(toolsSeen,['discover_templates','describe_template_form','resolve_dynamic_options']);
  assert.equal(providerStep,4);
  assert(!llm.calls.some(c=>json(c.data).includes('mock-user-capability')),'MCP secret leaked to LLM');
});

test('no tool invocation for non-demo templates, even if model asks',async t=>{
  const mcp = await server(async (item,res) => mcpReply(res,item.data.id,{tools:Object.values(schemas)}));
  t.after(()=>mcp.close());
  let step=0;
  const llm = await server(async (_,res)=>completion(res,step++===0 ?
    {role:'assistant',content:null,tool_calls:[{id:'a1',type:'function',function:{name:'get_template_schema',arguments:json({templateRef:'template:default/provision-database'})}}]} :
    {role:'assistant',content:'לא זמין במצב דמו.'}));
  t.after(()=>llm.close());
  const agent=await createQwenAgent({mcp:new McpHttpClient({url:mcp.url+'/mcp',capabilityForRequest:async()=> 'mock-user-capability'}), apiUrl:llm.url+'/api',apiKey:'key'});
  assert.equal(await agent.ask('תן מידע על בסיס הנתונים'),'לא זמין במצב דמו.');
  assert.equal(mcp.calls.filter(c=>c.data.method==='tools/call').length,0);
});

test('sensitive field defaults and Scaffolder steps never leave the bridge',()=>{
  const safe = modelSafeToolData('get_template_schema',{templateRef:'template:default/demo-resource', steps:[
    {title:'Fields', schema:{required:['x'],properties:{x:{type:'string',title:'X','ui:field':'PlatformSecret',default:'SUPER_PRIVATE_VALUE'}}}, steps:[{action:'platform:request:submit',token:'SUPER_PRIVATE_VALUE'}]}
  ]});
  assert(!json(safe).includes('SUPER_PRIVATE_VALUE'));
  assert(!json(safe).includes('platform:request:submit'));
});

test('MCP_URL requires encryption when not localhost',()=>{
  assert.throws(()=>new McpHttpClient({url:'http://intranet.example/mcp',capabilityForRequest:async()=> 'test'}),/HTTPS/);
});
