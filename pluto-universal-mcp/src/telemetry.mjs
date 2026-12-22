/** Technical counters only. Never store requests, token values, chat messages or user IDs. */
const statuses=['200','400','401','403','404','405','411','413','415','429','500','503'];
const tools=['discover_templates','get_template_schema','describe_template_form','resolve_dynamic_options','list_my_requests','get_my_request_status','list_actionable_requests','list_visible_resources','list_my_resources','get_resource_summary','diagnose_failed_request','list_visible_requests','get_visible_request_status','get_maintenance_status','get_admin_overview','list_quota_projects','get_quota_summary','list_catalog_identities','get_my_access','get_team_overview'];
const statusCounter=new Map(statuses.map(s=>[s,0]));
const toolCounter=new Map(tools.map(t=>[t,0]));
let inflight=0;
export const telemetry={
  request(status){const s=String(status);if(statusCounter.has(s))statusCounter.set(s,statusCounter.get(s)+1);},
  tool(name){if(toolCounter.has(name))toolCounter.set(name,toolCounter.get(name)+1);},
  entered(){inflight++;}, left(){inflight=Math.max(0,inflight-1);}, get inflight(){return inflight;},
  prometheus(){return [
    '# HELP platform_mcp_http_requests_total Total HTTP requests by status (without user labels).',
    '# TYPE platform_mcp_http_requests_total counter',
    ...[...statusCounter].map(([s,n])=>`platform_mcp_http_requests_total{status="${s}"} ${n}`),
    '# HELP platform_mcp_tool_calls_total Total tool calls by name (without arguments).',
    '# TYPE platform_mcp_tool_calls_total counter',
    ...[...toolCounter].map(([s,n])=>`platform_mcp_tool_calls_total{tool="${s}"} ${n}`),
    '# TYPE platform_mcp_http_inflight gauge',
    `platform_mcp_http_inflight ${inflight}`,'',
  ].join('\n');}
};
