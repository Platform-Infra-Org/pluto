/** The AI demo is read-only and limited to these two templates.
 * Authentication uses each request's native Backstage USER token, not an
 * HMAC-scoped credential, shared secret, or service account token.
 */
export const DEMO_TEMPLATE_REFS = [
  'template:default/demo-resource',
  'template:default/coordinate-demo',
] as const;
export const MCP_READ_TOOLS = [
  'discover_templates',
  'get_template_schema',
  'describe_template_form',
  'resolve_dynamic_options',
  'list_my_requests',
  'get_my_request_status',
  'list_actionable_requests',
  'list_visible_resources',
  'list_my_resources',
  'get_resource_summary',
  'diagnose_failed_request',
  'list_visible_requests',
  'get_visible_request_status',
  'get_maintenance_status',
  'get_admin_overview',
  'list_quota_projects',
  'get_quota_summary',
  'list_catalog_identities',
  'get_my_access',
  'get_team_overview',
] as const;
