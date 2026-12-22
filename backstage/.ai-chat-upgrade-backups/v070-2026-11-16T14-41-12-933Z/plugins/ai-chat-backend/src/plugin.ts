import {coreServices,createBackendPlugin} from '@backstage/backend-plugin-api';
import {Router,json} from 'express';
import {McpHttpClient} from './mcp';
import {runAgentTurn,initialConversation,type ModelConfig} from './agent';
import {Sessions} from './sessions';

export const aiChatPlugin=createBackendPlugin({
  pluginId:'ai-chat',
  register(env){
    env.registerInit({
      deps:{httpRouter:coreServices.httpRouter,httpAuth:coreServices.httpAuth,userInfo:coreServices.userInfo,logger:coreServices.logger},
      async init({httpRouter,httpAuth,userInfo,logger}){
        const router=Router();router.use(json({limit:'8kb'}));
        const sessions=new Sessions();
        router.post('/chat',async(req,res)=>{
          let session:ReturnType<Sessions['acquire']>|undefined;
          try{
            // Authenticate a HUMAN Backstage user; never trust a userRef from browser JSON.
            const credentials=await httpAuth.credentials(req,{allow:['user']});
            const info=await userInfo.getUserInfo(credentials);
            const principal=info.userEntityRef;
            const message=req.body?.message;
            const requestedSession=req.body?.sessionId;
            if(typeof message!=='string'||!message.trim()||message.length>2000||
               (requestedSession!==undefined && (typeof requestedSession!=='string'||requestedSession.length>80))){
              res.status(400).json({error:'Expected message (1–2000 chars) and optional sessionId'});return;
            }
            if(process.env.AI_CHAT_DEMO_ENABLED!=='1') {res.status(503).json({error:'AI demo is disabled'});return;}
            const apiUrl=process.env.QWEN_API_URL,apiKey=process.env.QWEN_API_KEY,model=process.env.QWEN_MODEL,
              mcpUrl=process.env.MCP_URL,mcpToken=process.env.MCP_AUTH_TOKEN;
            if(!apiUrl||!apiKey||!model||!mcpUrl||!mcpToken){res.status(503).json({error:'AI integration is not configured'});return;}
            const mcp=new McpHttpClient(mcpUrl,mcpToken);
            const config:ModelConfig={apiUrl,apiKey,model,allowHttpDev:process.env.AI_CHAT_ALLOW_HTTP_DEV==='1'};
            try{session=sessions.acquire(principal,requestedSession);}catch(e){
              const code=e instanceof Error?e.message:'';
              res.status(code==='SESSION_FORBIDDEN'?403:code==='SESSION_BUSY'?409:410).json({error:'Session unavailable; start a new chat'});return;
            }
            const completedSessionId=session.id;
            if(!session.state.messages.length) session.state=initialConversation();
            const result=await runAgentTurn({mcp,config,state:session.state,userMessage:message});
            sessions.finish(session,result.state);session=undefined;
            res.json({reply:result.reply,sessionId:completedSessionId,toolsUsed:result.toolsUsed,draft:result.state.draft ?? null});
          }catch(e){
            if(session) sessions.finish(session);
            // Never log prompts, credentials or the upstream response body.
            logger.warn(`AI chat failed: ${e instanceof Error?e.name:'UnknownError'}`);
            // User auth errors are intentionally not conflated with model failures.
            const name=e instanceof Error?e.name:'';
            res.status(/Authentication|NotAllowed/i.test(name)?401:502).json({error:'AI chat unavailable or authentication failed'});
          }
        });
        httpRouter.use(router);
        logger.info('ai-chat v0.6 draft preview demo backend registered');
      },
    });
  },
});
