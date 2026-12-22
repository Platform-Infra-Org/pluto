/** Negative test: no token and fake bearer must never execute MCP tools. */
const url=process.env.MCP_URL||'http://127.0.0.1:3100/mcp';
for(const [method,params,auth,expected] of [
 ['tools/list',{},undefined,401],
 ['tools/call',{name:'get_template_schema',arguments:{templateRef:'template:default/demo-resource'}},undefined,401],
 ['tools/list',{},'Bearer not-a-backstage-user-token-1234567',401],
]){
  const headers={'Content-Type':'application/json',Accept:'application/json, text/event-stream'};
  if(auth)headers.Authorization=auth;
  const response=await fetch(url,{method:'POST',headers,
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000)});
  if(response.status!==expected)throw new Error(`${method} expected ${expected}, got ${response.status}`);
  console.log(`PASS: ${method} unauthorized request rejected with ${expected}`);
}
