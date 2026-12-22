/** HTTP envelope is testable without loading MCP SDK; the SDK owns JSON-RPC. */
import {createServer as createHttpServer} from 'node:http';
import {createServer as createHttpsServer} from 'node:https';
import {readFileSync} from 'node:fs';
import {validateUserToken} from './auth-guard.mjs';
import {userRequestContext} from './auth-context.mjs';
import {TrafficGuard} from './traffic-guard.mjs';
import {telemetry} from './telemetry.mjs';
function send(res,status,message){
  res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(JSON.stringify({error:message}));
}
export function createProtectedHttpServer({config, mcpHandler, validate=validateUserToken, guard=new TrafficGuard({perMinute:config.rateLimit,maxInflight:config.maxInflight}), onClose=()=>{}}){
  let shuttingDown=false;
  async function request(req,res){
    res.once('finish',()=>telemetry.request(res.statusCode));
    // Both health endpoints are shallow; readiness closes during shutdown.
    if(req.url==='/healthz'&&req.method==='GET')return send(res,200,'ok');
    if(req.url==='/readyz'&&req.method==='GET')return send(res,shuttingDown?503:200,shuttingDown?'shutting down':'ready');
    if(req.url==='/metrics'&&req.method==='GET'&&config.metricsEnabled){
      res.writeHead(200,{'content-type':'text/plain; version=0.0.4','cache-control':'no-store'});
      return res.end(telemetry.prometheus());
    }
    if(req.url?.split('?')[0]!=='/mcp')return send(res,404,'not found');
    if(!config.allowedHosts.includes(String(req.headers.host||'').toLowerCase()))return send(res,403,'invalid host');
    if(req.headers.origin)return send(res,403,'browser origins not allowed');
    if(req.method!=='POST')return send(res,405,'method not allowed');
    if(shuttingDown)return send(res,503,'shutting down');
    const contentType=String(req.headers['content-type']||'').toLowerCase();
    if(!/^application\/json(?:\s*;|\s*$)/.test(contentType))return send(res,415,'expected JSON');
    if(req.headers['transfer-encoding'])return send(res,411,'content-length required');
    const declared=Number(req.headers['content-length']);
    if(!Number.isSafeInteger(declared)||declared<1)return send(res,411,'content-length required');
    if(declared>config.maxRequestBytes)return send(res,413,'request exceeds limit');
    const match=/^Bearer ([^\s]+)$/i.exec(String(req.headers.authorization||''));
    if(!match)return send(res,401,'Backstage user token required');
    const token=match[1];
    const admitted=guard.consume(token);
    if(!admitted.ok)return send(res,admitted.status,admitted.status===429?'rate limit exceeded':'MCP busy');
    telemetry.entered();
    let finished=false;
    function release(){if(!finished){finished=true;admitted.done();telemetry.left();}}
    res.once('finish',release);
    res.once('close',release);
    // async authorization before invoking the SDK; missing/malformed token never reaches it.
    try{
      const valid=await validate(token,{baseUrl:config.baseUrl});
      if(!valid)return send(res,401,'Invalid or non-user Backstage token');
      await userRequestContext.run({token},async()=>mcpHandler(req,res));
    }catch{
      if(!res.headersSent)send(res,503,'MCP dependency unavailable');
      else res.destroy();
    }
  }
  const factory=config.mode==='production'?createHttpsServer:createHttpServer;
  const options=config.mode==='production'?{
    cert:readFileSync(config.tlsCertFile),key:readFileSync(config.tlsKeyFile),
    minVersion:'TLSv1.2',requestCert:false,
  }:{};
  const server=factory(options,(req,res)=>{void request(req,res);});
  server.keepAliveTimeout=5000;
  server.headersTimeout=15000;
  server.requestTimeout=30000;
  server.maxHeadersCount=40;
  return {server, close:async()=>{
    shuttingDown=true;
    await new Promise(resolve=>server.close(resolve));
    await onClose();
  }};
}
