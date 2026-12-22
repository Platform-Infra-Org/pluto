import type {McpClient,ToolDefinition} from './agent';
export class McpHttpClient implements McpClient {
  private id=0;
  private readonly url:string;private readonly token:string;private readonly fetchImpl:typeof fetch;
  constructor(url:string,token:string,fetchImpl:typeof fetch=fetch){
    this.url=url;this.token=token;this.fetchImpl=fetchImpl;
    if(!token) throw new Error('MCP_AUTH_TOKEN is required');
    const u=new URL(url);
    if(!['http:','https:'].includes(u.protocol)) throw new Error('Unsupported MCP URL');
    // Internal HTTP must stay on loopback for the POC; use TLS for separate K8s services.
    if(u.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(u.hostname)) throw new Error('MCP_URL requires HTTPS outside localhost');
  }
  private async rpc(method:string,params:Record<string,unknown>={}):Promise<Record<string,unknown>>{
    const id=++this.id;const res=await this.fetchImpl(this.url,{method:'POST',headers:{Authorization:`Bearer ${this.token}`,'Content-Type':'application/json',Accept:'application/json, text/event-stream'},
      body:JSON.stringify({jsonrpc:'2.0',id,method,params}),signal:AbortSignal.timeout(30000)});
    if(!res.ok) throw new Error(`MCP returned HTTP ${res.status}`);
    const raw=await res.text();if(raw.length>2_000_000) throw new Error('MCP response too large');
    const chunks:string[]=[];
    if(res.headers.get('content-type')?.includes('text/event-stream')){
      let block:string[]=[];
      for(const line of raw.split(/\r?\n/)){
        if(line.startsWith('data:')) block.push(line.slice(5).trimStart());
        if(!line&&block.length){chunks.push(block.join('\n'));block=[];}
      }
      if(block.length) chunks.push(block.join('\n'));
    }else chunks.push(raw);
    for(const chunk of chunks){
      if(chunk==='[DONE]') continue;
      const env=JSON.parse(chunk) as Record<string,unknown>;
      if(env.id!==id) continue;
      if(env.error) throw new Error('MCP JSON-RPC error');
      if(!env.result||typeof env.result!=='object') throw new Error('Malformed MCP result');
      return env.result as Record<string,unknown>;
    }
    throw new Error('MCP response did not match request');
  }
  async listTools():Promise<ToolDefinition[]>{const r=await this.rpc('tools/list');return Array.isArray(r.tools)?r.tools as ToolDefinition[]:[];}
  async callTool(name:string,args:Record<string,unknown>):Promise<Record<string,unknown>>{
    const r=await this.rpc('tools/call',{name,arguments:args});
    if(r.isError) throw new Error('MCP tool failed');
    const content=Array.isArray(r.content)?r.content:[];
    const first=content.find(x=>x&&x.type==='text'&&typeof x.text==='string');
    if(!first) throw new Error('MCP tool returned no data');
    const result:unknown=JSON.parse(first.text);
    if(!result||typeof result!=='object'||Array.isArray(result)) throw new Error('Malformed MCP tool payload');
    return result as Record<string,unknown>;
  }
}
