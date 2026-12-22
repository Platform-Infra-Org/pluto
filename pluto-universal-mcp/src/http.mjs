/** Strict authenticated Streamable HTTP MCP entrypoint. No service tokens. */
import {createMcpHandler} from '@modelcontextprotocol/server';
import {toNodeHandler} from '@modelcontextprotocol/node';
import {createBackstageMcpServer} from './server.mjs';
import {readRuntimeConfig} from './runtime-config.mjs';
import {createProtectedHttpServer} from './http-core.mjs';
const config=readRuntimeConfig();
const handler=createMcpHandler(()=>createBackstageMcpServer({templatePolicy:config.templatePolicy,proxyPrefixes:config.proxyPrefixes}));
const {server,close}=createProtectedHttpServer({config,mcpHandler:toNodeHandler(handler),onClose:()=>handler.close()});
server.listen(config.port,config.host,()=>console.error(`MCP ${config.mode} (templates=${config.templatePolicy.dataMode}): ready on ${config.host}:${config.port}`));
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{
  void close().then(()=>process.exit(0),()=>process.exit(1));
  // Pod termination has a finite grace period; don't hang indefinitely.
  setTimeout(()=>process.exit(1),20000).unref();
});
