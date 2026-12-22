/** Issue a short-lived MCP read capability for a Backstage-authenticated human.
 * This MUST be called only after the user-scoped Catalog permission check.
 */
import {createHash,createHmac,randomBytes} from 'node:crypto';

export const DEMO_TEMPLATE_REFS=['template:default/demo-resource','template:default/coordinate-demo'] as const;
export const MCP_READ_TOOLS=['discover_templates','get_template_schema','describe_template_form','resolve_dynamic_options'] as const;

function ordered(x:unknown):unknown {
  if(Array.isArray(x)) return x.map(ordered);
  if(x && typeof x==='object') return Object.fromEntries(
    Object.keys(x as Record<string,unknown>).sort().map(k=>[k,ordered((x as Record<string,unknown>)[k])])
  );
  return x;
}
export const canonical=(value:unknown):string=>JSON.stringify(ordered(value));
export const argsDigest=(value:unknown):string=>createHash('sha256').update(canonical(value)).digest('hex');
export function normalizeArgs(name:string,raw:Record<string,unknown>):Record<string,unknown> {
  if(name==='discover_templates')return {query:raw.query===undefined?'':raw.query,maxResults:raw.maxResults===undefined?30:raw.maxResults};
  if(name==='resolve_dynamic_options')return {templateRef:raw.templateRef,fieldName:raw.fieldName,
    selectedValues:raw.selectedValues===undefined?{}:raw.selectedValues};
  if(name==='get_template_schema'||name==='describe_template_form')return {templateRef:raw.templateRef};
  throw new Error('Tool not approved');
}
export function mintMcpCapability(input:{
  secret:string;userEntityRef:string;method:'tools/list'|'tools/call';
  tool?:string;args?:Record<string,unknown>;refs:string[];now?:number;
}):string {
  const {secret,userEntityRef,method,refs}=input;
  if(secret.length<32)throw new Error('MCP_SCOPE_SECRET must be at least 32 characters');
  if(!/^user:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(userEntityRef))throw new Error('Invalid authenticated user ref');
  if(!Array.isArray(refs)||refs.some(ref=>!DEMO_TEMPLATE_REFS.includes(ref as typeof DEMO_TEMPLATE_REFS[number]))||new Set(refs).size!==refs.length)throw new Error('Unauthorized scope refs');
  const tool=method==='tools/list'?null:input.tool;
  if(method==='tools/list'&&refs.length)throw new Error('Listing tools must have empty ref scope');
  if(method==='tools/call'&&(!MCP_READ_TOOLS.includes(tool as typeof MCP_READ_TOOLS[number])||
     (tool!=='discover_templates'&&refs.length!==1)))throw new Error('Invalid tool capability scope');
  const args=method==='tools/list'?{}:normalizeArgs(tool as string,input.args??{});
  const t=Math.floor((input.now??Date.now())/1000);
  const payload={v:1,iss:'backstage-ai-chat',aud:'backstage-universal-mcp',sub:userEntityRef,
    iat:t,exp:t+20,jti:randomBytes(16).toString('hex'),method,tool,
    argsHash:argsDigest(args),refs:[...refs].sort()};
  const data=Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature=createHmac('sha256',secret).update(data).digest('base64url');
  return `${data}.${signature}`;
}
