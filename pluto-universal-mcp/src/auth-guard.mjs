/** Native Backstage token validation: no keys or tokens configured at MCP. */
export function backstageOrigin(value){
  const url=new URL(value);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||
    url.pathname!=='/'||url.search||url.hash)throw new Error('BACKSTAGE_BASE_URL must be a plain http(s) origin');
  if(url.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))
    throw new Error('HTTPS required for non-loopback Backstage token forwarding');
  return url.origin;
}
export async function validateUserToken(token,{baseUrl=process.env.BACKSTAGE_BASE_URL||'http://localhost:7007',fetchFn=fetch}={}){
  if(typeof token!=='string'||token.length<20||token.length>12000||/\s/.test(token)) return false;
  const url=backstageOrigin(baseUrl)+'/api/ai-chat/auth/validate-user';
  const resp=await fetchFn(url,{method:'GET',headers:{
    Authorization:`Bearer ${token}`,Accept:'application/json','Cache-Control':'no-store'},
    redirect:'error',signal:AbortSignal.timeout(10000)});
  if(resp.status===204)return true;
  if(resp.status===401||resp.status===403)return false;
  throw new Error('Backstage token validation endpoint unavailable');
}
