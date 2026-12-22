/** Backstage AI chat v0.7: user-scoped read-only discovery and human-reviewed draft. */
import {coreServices,createBackendPlugin} from '@backstage/backend-plugin-api';
import {catalogServiceRef} from '@backstage/plugin-catalog-node';
import {Router,json} from 'express';
import {McpHttpClient} from './mcp';
import {runAgentTurn,initialConversation,type ModelConfig} from './agent';
import {Sessions} from './sessions';
import {permissionScopedMcp} from './scope';
import {updateDraft,describeFields} from './draft';
import {confirmDraftReview} from './review';

const authError=(e:unknown)=>/Authentication|NotAllowed/i.test(e instanceof Error?e.name:'');
const denied=(e:unknown)=> e instanceof Error && /Template unavailable for the current user/.test(e.message);
const safeSessionError=(error:unknown)=>{
  const code=error instanceof Error?error.message:'';
  return {status:code==='SESSION_FORBIDDEN'?403:code==='SESSION_BUSY'?409:410,
    message:'Session unavailable; start a new chat'};
};
const asRecord=(v:unknown):Record<string,unknown>=>
  v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};

export const aiChatPlugin=createBackendPlugin({
  pluginId:'ai-chat',
  register(env){
    env.registerInit({
      deps:{
        httpRouter:coreServices.httpRouter,
        httpAuth:coreServices.httpAuth,
        userInfo:coreServices.userInfo,
        logger:coreServices.logger,
        catalog:catalogServiceRef,
      },
      async init({httpRouter,httpAuth,userInfo,logger,catalog}){
        const router=Router();router.use(json({limit:'8kb'}));
        const sessions=new Sessions();

        // Build an MCP wrapper for the current authenticated Backstage human,
        // not an arbitrary userRef supplied in the HTTP request.
        async function context(req:Parameters<typeof httpAuth.credentials>[0]){
          if(process.env.AI_CHAT_DEMO_ENABLED!=='1') throw new Error('DEMO_DISABLED');
          const credentials=await httpAuth.credentials(req,{allow:['user']});
          const info=await userInfo.getUserInfo(credentials);
          const principal=info.userEntityRef;
          if(typeof principal!=='string'||!principal.startsWith('user:')) throw new Error('Invalid user identity');
          const mcpUrl=process.env.MCP_URL,mcpToken=process.env.MCP_AUTH_TOKEN;
          if(!mcpUrl||!mcpToken) throw new Error('MCP_NOT_CONFIGURED');
          const original=new McpHttpClient(mcpUrl,mcpToken);
          const mcp=permissionScopedMcp(original,async templateRef=>{
            // Backstage's Catalog service applies its own permission checks to
            // the credentials of the signed-in user. No admin/service bypass here.
            const entity=await catalog.getEntityByRef(templateRef,{credentials});
            if(!entity||entity.kind.toLowerCase()!=='template') return false;
            const ns=(entity.metadata.namespace||'default').toLowerCase();
            return `template:${ns}/${entity.metadata.name.toLowerCase()}`===templateRef.toLowerCase();
          });
          return {principal,mcp};
        }
        function acquire(principal:string,sessionId:unknown){
          if(typeof sessionId!=='string'||sessionId.length>80) throw new Error('INVALID_SESSION_ID');
          return sessions.acquire(principal,sessionId);
        }

        router.post('/chat',async(req,res)=>{
          let session:ReturnType<Sessions['acquire']>|undefined;
          try{
            const {principal,mcp}=await context(req);
            const message=req.body?.message;
            const requestedSession=req.body?.sessionId;
            if(typeof message!=='string'||!message.trim()||message.length>2000||
               (requestedSession!==undefined&&(typeof requestedSession!=='string'||requestedSession.length>80))){
              res.status(400).json({error:'Expected message (1–2000 chars) and optional sessionId'});return;
            }
            const apiUrl=process.env.QWEN_API_URL,apiKey=process.env.QWEN_API_KEY,model=process.env.QWEN_MODEL;
            if(!apiUrl||!apiKey||!model){res.status(503).json({error:'AI provider not configured'});return;}
            const config:ModelConfig={apiUrl,apiKey,model,allowHttpDev:process.env.AI_CHAT_ALLOW_HTTP_DEV==='1'};
            try{session=sessions.acquire(principal,requestedSession);}catch(e){
              const err=safeSessionError(e);res.status(err.status).json({error:err.message});return;
            }
            const id=session.id;
            if(!session.state.messages.length) session.state=initialConversation();
            const out=await runAgentTurn({mcp,config,state:session.state,userMessage:message});
            sessions.finish(session,out.state);session=undefined;
            res.json({reply:out.reply,sessionId:id,toolsUsed:out.toolsUsed,draft:out.state.draft??null,review:null});
          }catch(e){
            if(session) sessions.finish(session);
            logger.warn(`AI chat failure: ${e instanceof Error?e.name:'UnknownError'}`);
            res.status(authError(e)?401:503).json({error:'AI chat unavailable or authentication failed'});
          }
        });

        router.post('/draft/edit',async(req,res)=>{
          let session:ReturnType<Sessions['acquire']>|undefined;
          try{
            const {principal,mcp}=await context(req);
            if(typeof req.body?.sessionId!=='string'||req.body.sessionId.length>80){res.status(400).json({error:'Missing sessionId'});return;}
            try{session=acquire(principal,req.body.sessionId);}catch(e){const x=safeSessionError(e);res.status(x.status).json({error:x.message});return;}
            if(!session.state.draft){res.status(409).json({error:'Start a request draft in chat first'});sessions.finish(session);session=undefined;return;}
            const current=session.state.draft;
            const values=asRecord(req.body.values);
            const clearFields=req.body.clearFields===undefined?[]:req.body.clearFields;
            const next=await updateDraft({mcp,current,templateRef:current.templateRef,values,
              clearFields:Array.isArray(clearFields)?clearFields:[null]});
            session.state={...session.state,draft:next,review:undefined};
            sessions.finish(session);session=undefined;
            res.json({draft:next,review:null});
          }catch(e){
            if(session) sessions.finish(session);
            logger.warn(`AI draft edit rejected: ${e instanceof Error?e.name:'UnknownError'}`);
            res.status(authError(e)?401:denied(e)?403:400).json({error:'Draft edit rejected; check field type, permissions, dependencies and live options'});
          }
        });

        router.get('/draft/options',async(req,res)=>{
          let session:ReturnType<Sessions['acquire']>|undefined;
          try{
            const {principal,mcp}=await context(req);
            if(typeof req.query.sessionId!=='string'||typeof req.query.fieldName!=='string'){
              res.status(400).json({error:'sessionId and fieldName required'});return;
            }
            try{session=acquire(principal,req.query.sessionId);}catch(e){const x=safeSessionError(e);res.status(x.status).json({error:x.message});return;}
            const draft=session.state.draft;
            if(!draft){res.status(409).json({error:'No draft available'});return;}
            const schema=await mcp.callTool('get_template_schema',{templateRef:draft.templateRef});
            const field=describeFields(schema).find(f=>f.path===req.query.fieldName);
            if(!field||!field.supported||field.uiField!=='DynamicSelect'){
              res.status(400).json({error:'Field is not a supported dynamic selector'});return;
            }
            if(field.dependsOn.some(dep=>!Object.prototype.hasOwnProperty.call(draft.values,dep))){
              res.json({options:[],needsInput:true,dependsOn:field.dependsOn});return;
            }
            const data=await mcp.callTool('resolve_dynamic_options',{templateRef:draft.templateRef,
              fieldName:field.path,selectedValues:draft.values});
            const options=(Array.isArray(data.options)?data.options:[]).slice(0,80).flatMap(raw=>{
              const option=asRecord(raw),value=option.value;
              if(typeof value!=='string'&&typeof value!=='number') return [];
              if(typeof value==='string'&&value.length>250) return [];
              return [{value,label:typeof option.label==='string'?option.label.slice(0,160):String(value)}];
            });
            res.json({options,needsInput:data.needsInput===true,dependsOn:field.dependsOn});
          }catch(e){
            logger.warn(`AI options lookup rejected: ${e instanceof Error?e.name:'UnknownError'}`);
            res.status(authError(e)?401:denied(e)?403:503).json({error:'Dynamic options unavailable'});
          }finally{if(session) sessions.finish(session);}
        });

        router.post('/draft/review',async(req,res)=>{
          let session:ReturnType<Sessions['acquire']>|undefined;
          try{
            const {principal,mcp}=await context(req);
            if(typeof req.body?.sessionId!=='string'||req.body.sessionId.length>80){res.status(400).json({error:'Missing sessionId'});return;}
            try{session=acquire(principal,req.body.sessionId);}catch(e){const x=safeSessionError(e);res.status(x.status).json({error:x.message});return;}
            const {draft,review}=await confirmDraftReview(mcp,session.state.draft);
            session.state={...session.state,draft,review};
            sessions.finish(session);session=undefined;
            res.json({draft,review,note:'Preview acknowledged only. No request/task/workflow created.'});
          }catch(e){
            if(session) sessions.finish(session);
            logger.warn(`AI review rejected: ${e instanceof Error?e.name:'UnknownError'}`);
            res.status(authError(e)?401:denied(e)?403:409).json({error:'Review blocked; ensure the draft is valid and available to your user'});
          }
        });
        httpRouter.use(router);
        logger.info('ai-chat v0.7 user-scoped review-only backend registered');
      },
    });
  },
});
