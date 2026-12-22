import {listQuotaProjects,getQuotaSummary,listCatalogIdentities,getMyAccess,getTeamOverview} from './platform-intelligence.mjs';
import { McpServer } from '@modelcontextprotocol/server';
import { readFileSync } from 'node:fs';
import * as z from 'zod/v4';
import { BackstageClient } from './backstage-client.mjs';
import {requireUserToken} from './auth-context.mjs';
import {createTemplatePolicy} from './template-policy.mjs';
import {safeSchemaForModel} from './schema-safety.mjs';
import {telemetry} from './telemetry.mjs';
import {diagnoseFailedRequest} from './request-diagnostics.mjs';
import {listMyRequests, getMyRequestStatus, listActionableRequests, listVisibleResources, listMyResources, getResourceSummary, listVisibleRequests, getVisibleRequestStatus, getMaintenanceStatus, getAdminOverview} from './self-service.mjs';

function ok(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}
function errorResponse(error) {
  return { isError: true, content: [{ type: 'text', text: error?.message || 'Unexpected error' }] };
}

/** Build a stateless, read-only MCP server. Tools never accept target URLs. */
export function createBackstageMcpServer({templatePolicy=createTemplatePolicy(),proxyPrefixes}={}) {
  const backstage = new BackstageClient({tokenProvider:requireUserToken, ...(proxyPrefixes?{allowedProxyPrefixes:proxyPrefixes}:{})});
  const version = process.env.MCP_VERSION || JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  const server = new McpServer({ name: 'pluto-universal-mcp', version });

  server.registerTool('discover_templates', {
    description: 'READ ONLY. Discover available Backstage Templates by purpose, title, name, tags, or description; query may be empty to list all visible templates permitted by the configured policy. Use offset to page through matching results. Does not execute any template.',
    inputSchema: z.object({
      query: z.string().max(200).default('').describe('Search terms describing the user request'),
      maxResults: z.number().int().min(1).max(100).default(30),
      offset: z.number().int().min(0).max(2000).default(0),
    }),
  }, async ({ query, maxResults, offset }) => {
    try {
      requireUserToken();
      telemetry.tool('discover_templates');
      return ok(await templatePolicy.discover(backstage,{query,maxResults,offset}));
    }
    catch (err) { return errorResponse(err); }
  });

  server.registerTool('get_template_schema', {
    description: 'READ ONLY. Fetch LIVE Scaffolder parameter schema for an existing template; use this instead of guessing which fields are needed. Returns required and custom UI field metadata.',
    inputSchema: z.object({
      templateRef: z.string().describe('Exact Backstage entity ref, for example template:default/demo-resource'),
    }),
  }, async ({ templateRef }) => {
    try { requireUserToken(); templatePolicy.assert(templateRef); telemetry.tool('get_template_schema'); return ok(safeSchemaForModel(await backstage.getTemplateSchema(templateRef))); }
    catch (err) { return errorResponse(err); }
  });

  server.registerTool('describe_template_form', {
    description: 'READ ONLY. Convert a live Scaffolder JSON Schema into a compact questionnaire with nested field paths, required status, defaults, allowed values, and DynamicSelect dependencies. Never executes a template.',
    inputSchema: z.object({
      templateRef: z.string().describe('Exact Backstage entity ref, e.g. template:default/provision-database'),
    }),
  }, async ({ templateRef }) => {
    try { requireUserToken(); templatePolicy.assert(templateRef); telemetry.tool('describe_template_form'); return ok(await backstage.describeTemplateForm(templateRef)); }
    catch (err) { return errorResponse(err); }
  });

  server.registerTool('resolve_dynamic_options', {
    description: 'READ ONLY. Resolve a schema-declared DynamicSelect field. For nested fields use dot paths (metadata.region). For cascading selects provide previously chosen values keyed by field path. Supports normalized arrays and keyed hierarchy maps; unknown shapes fail closed.',
    inputSchema: z.object({
      templateRef: z.string(),
      fieldName: z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_-]*(\.[a-zA-Z_][a-zA-Z0-9_-]*)*$/),
      selectedValues: z.record(z.string(), z.union([z.string(), z.number(), z.record(z.string(), z.any())])).default({}),
    }),
  }, async ({ templateRef, fieldName, selectedValues }) => {
    try { requireUserToken(); templatePolicy.assert(templateRef); telemetry.tool('resolve_dynamic_options'); return ok(await backstage.resolveDynamicOptions({ templateRef, fieldName, selectedValues })); }
    catch (err) { return errorResponse(err); }
  });

  // Read-only self-service: all calls use the same short-lived request-scoped
  // Backstage USER token. Never call arbitrary Argo/K8s URLs or raw request-ID endpoints.
  const requestFilters=z.object({
    state:z.enum(['PENDING_APPROVAL','APPROVED','IN_PROGRESS','AWAITING_INPUT','SUCCEEDED','FAILED','REJECTED','EXPIRED']).optional(),
    states:z.array(z.enum(['PENDING_APPROVAL','APPROVED','IN_PROGRESS','AWAITING_INPUT','SUCCEEDED','FAILED','REJECTED','EXPIRED'])).min(1).max(8).optional(),
    from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    lastDays:z.number().int().min(1).max(3650).optional(),
    offset:z.number().int().min(0).max(20000).default(0),
    maxResults:z.number().int().min(1).max(50).default(20),
  });
  const extendedFilters=requestFilters.extend({
    kind:z.enum(['CREATE','UPDATE','DELETE']).optional(),
    olderThanHours:z.number().int().min(1).max(87600).optional(),
    ownerGroup:z.string().regex(/^group:[a-z0-9._-]+\/[a-z0-9._-]+$/i).max(190).optional(),
  });
  server.registerTool('list_visible_requests',{
    description:'READ ONLY. List own and team requests visible to the authenticated caller. For an explicit global admin view use scope=admin; Pluto admin-only access is verified each time. Filter state, date, ownerGroup, olderThanHours (age since creation, not exact waiting duration).',
    inputSchema:extendedFilters.extend({scope:z.enum(['visible','admin']).default('visible')}),
  },async(filters)=>{try{requireUserToken();telemetry.tool('list_visible_requests');return ok(await listVisibleRequests(backstage,filters));}catch(err){return errorResponse(err);}});
  server.registerTool('get_visible_request_status',{
    description:'READ ONLY. Look up a specific ID in the current authorized visible request collection including team requests. Never calls the direct ID endpoint.',
    inputSchema:z.object({requestId:z.number().int().positive().max(2147483647)}),
  },async({requestId})=>{try{requireUserToken();telemetry.tool('get_visible_request_status');return ok(await getVisibleRequestStatus(backstage,requestId));}catch(err){return errorResponse(err);}});
  server.registerTool('get_maintenance_status',{
    description:'READ ONLY. Read current platform maintenance mode, available to authenticated users. Cannot change it.',
    inputSchema:z.object({}),
  },async()=>{try{requireUserToken();telemetry.tool('get_maintenance_status');return ok(await getMaintenanceStatus(backstage));}catch(err){return errorResponse(err);}});
  server.registerTool('get_admin_overview',{
    description:'READ ONLY. Admin-only platform overview: authorized request counts, maintenance state, cleanup registry status counts (not raw cleanup data). Verified by the actual Pluto admin endpoint each call.',
    inputSchema:z.object({}),
  },async()=>{try{requireUserToken();telemetry.tool('get_admin_overview');return ok(await getAdminOverview(backstage));}catch(err){return errorResponse(err);}});
  const operatorPage={offset:z.number().int().min(0).max(20000).optional(),maxResults:z.number().int().min(1).max(50).optional()};
  const operatorQuery=z.string().max(120).optional(),groupRef=z.string().max(190);
  for(const [name,description,inputSchema,fn] of [
    ['list_quota_projects','READ ONLY. List authorized quota projects.',z.object({...operatorPage,query:operatorQuery}),listQuotaProjects],
    ['get_quota_summary','READ ONLY. Project quota limits and recorded usage. Admin scope uses actual protected global quota endpoint; freshness may be unknown.',z.object({...operatorPage,project:z.string().max(90).optional(),scope:z.enum(['project','admin']).optional()}),getQuotaSummary],
    ['list_catalog_identities','READ ONLY. List visible Catalog groups/users; optional verified group membership.',z.object({...operatorPage,query:operatorQuery,kind:z.enum(['group','user']).optional(),groupRef:groupRef.optional()}),listCatalogIdentities],
    ['get_my_access','READ ONLY. Current user identity, ownership groups, verified admin endpoint access.',z.object({}),getMyAccess],
    ['get_team_overview','READ ONLY. Verified group, visible members/resources/requests and project quota when authorized; each partial source is marked unavailable.',z.object({groupRef,scope:z.enum(['visible','admin']).optional()}),getTeamOverview],
  ]) server.registerTool(name,{description,inputSchema},async input=>{try{requireUserToken();telemetry.tool(name);return ok(await fn(backstage,input));}catch(err){return errorResponse(err);}});
  server.registerTool('list_my_requests', {
    description:"READ ONLY. List my requests, filter states and UTC created date, page with offset. Exact matched and per-state counts before paging. Includes approval progress and workflow summary, never raw params or logs.",
    inputSchema:extendedFilters,
  }, async (filters)=>{
    try {requireUserToken();telemetry.tool('list_my_requests');return ok(await listMyRequests(backstage,filters));}
    catch(err){return errorResponse(err);}
  });

  server.registerTool('get_my_request_status',{
    description:'READ ONLY. Answer if one of MY own Requests has completed successfully, failed or needs approval. Never uses the unrestricted /requests/:id API.',
    inputSchema:z.object({requestId:z.number().int().positive().max(2147483647)}),
  },async ({requestId})=>{
    try {requireUserToken();telemetry.tool('get_my_request_status');return ok(await getMyRequestStatus(backstage,requestId));}
    catch(err){return errorResponse(err);}
  });

  server.registerTool('diagnose_failed_request',{
    description:'READ ONLY. Diagnose one of MY failed Pluto requests using sanitized evidence. Never claims direct Argo or Scaffolder access unless verified. No raw errors, logs, params, secrets, or writes.',
    inputSchema:z.object({requestId:z.number().int().positive().max(2147483647)}),
  },async ({requestId})=>{
    try{
      requireUserToken();telemetry.tool('diagnose_failed_request');
      return ok(await diagnoseFailedRequest(backstage,requestId,{deepRead:process.env.MCP_DIAGNOSTICS_DEEP_READ==='1'}));
    }catch(err){return errorResponse(err);}
  });

  server.registerTool('list_actionable_requests',{
    description:'READ ONLY. List Requests awaiting MY approval or workflow input, as authorized by Pluto; this tool cannot approve or resume.',
    inputSchema:extendedFilters,
  },async (filters)=>{
    try {requireUserToken();telemetry.tool('list_actionable_requests');return ok(await listActionableRequests(backstage,filters));}
    catch(err){return errorResponse(err);}
  });

  server.registerTool('list_visible_resources',{
    description:'READ ONLY. List Resource entities visible to the current Backstage user through Catalog permissions. Visibility does NOT imply the user created them.',
    inputSchema:z.object({query:z.string().max(120).default(''),maxResults:z.number().int().min(1).max(50).default(20)}),
  },async ({query,maxResults})=>{
    try {requireUserToken();telemetry.tool('list_visible_resources');return ok(await listVisibleResources(backstage,{query,owner,myTeams,offset,maxResults}));}
    catch(err){return errorResponse(err);}
  });

  server.registerTool('list_my_resources',{
    description:'READ ONLY. Correlate my SUCCEEDED CREATE Requests with Resource entities still visible in Catalog. Explains whether linkage is an exact resultRef or just name/type; does not claim permanent ownership.',
    inputSchema:z.object({maxResults:z.number().int().min(1).max(50).default(20)}),
  },async ({maxResults})=>{
    try {requireUserToken();telemetry.tool('list_my_resources');return ok(await listMyResources(backstage,{maxResults}));}
    catch(err){return errorResponse(err);}
  });

  server.registerTool('get_resource_summary',{
    description:'READ ONLY. Return minimal metadata for a Resource the user may read in Catalog, without spec secrets, annotation values, or operational credentials.',
    inputSchema:z.object({resourceRef:z.string().regex(/^resource:[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i).max(190)}),
  },async ({resourceRef})=>{
    try {requireUserToken();telemetry.tool('get_resource_summary');return ok(await getResourceSummary(backstage,resourceRef));}
    catch(err){return errorResponse(err);}
  });
  return server;
}
