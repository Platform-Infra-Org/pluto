/** Restrict every MCP read to Backstage templates visible to the authenticated user.
 * This guards model-facing data. It is NOT a permission to create a request.
 */
import type { McpClient } from './agent';
import { QUOTA_TOOLS } from './tools/actions';

export type TemplateAccessCheck = (templateRef: string) => Promise<boolean>;

export function permissionScopedMcp(
  mcp: McpClient,
  mayReadTemplate: TemplateAccessCheck,
  quotaEnabled: boolean,
): McpClient {
  async function permitted(ref: string): Promise<boolean> {
    if (
      ref.length > 180 ||
      !/^template:[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i.test(ref) ||
      ref.includes('..')
    )
      return false;
    try {
      return await mayReadTemplate(ref);
    } catch {
      return false;
    }
  }
  return {
    listTools: () => mcp.listTools(),
    async callTool(name, args) {
      if (name === 'discover_templates') {
        // Discover with the caller's user token, then recheck each entity.
        // Never forward denied rows, unfiltered counts or arbitrary metadata.
        const result = await mcp.callTool(name, args);
        const list = Array.isArray(result.templates) ? result.templates : [];
        const filtered: Record<string, unknown>[] = [];
        const seen = new Set<string>();
        for (let i = 0; i < list.length; i += 4) {
          const batch = await Promise.all(
            list.slice(i, i + 4).map(async (item: unknown) => {
              if (!item || typeof item !== 'object' || Array.isArray(item))
                return undefined;
              const row = item as Record<string, unknown>;
              return typeof row.ref === 'string' && (await permitted(row.ref))
                ? row
                : undefined;
            }),
          );
          for (const row of batch) {
            if (!row) continue;
            const key = String(row.ref).toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            filtered.push(row);
          }
        }
        const offset =
          typeof result.offset === 'number' &&
          Number.isSafeInteger(result.offset) &&
          result.offset >= 0
            ? result.offset
            : 0;
        const nextOffset =
          typeof result.nextOffset === 'number' &&
          Number.isSafeInteger(result.nextOffset) &&
          result.nextOffset > offset &&
          result.nextOffset <= 2000
            ? result.nextOffset
            : null;
        return {
          templates: filtered,
          matched: filtered.length,
          offset,
          nextOffset,
          truncated: result.truncated === true || nextOffset !== null,
          scanTruncated: result.scanTruncated === true,
          scope:
            result.scope === 'catalog_visible'
              ? 'catalog_visible'
              : 'ai_approved_and_visible',
        };
      }
      if (
        [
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
          ...(quotaEnabled ? QUOTA_TOOLS : []),
          'list_catalog_identities',
          'get_my_access',
          'get_team_overview',
        ].includes(name)
      )
        return mcp.callTool(name, args);
      if (
        ![
          'get_template_schema',
          'describe_template_form',
          'resolve_dynamic_options',
        ].includes(name)
      ) {
        throw new Error('MCP tool is not approved');
      }
      const templateRef = args.templateRef;
      if (typeof templateRef !== 'string' || !(await permitted(templateRef))) {
        throw new Error('Template unavailable for the current user');
      }
      return mcp.callTool(name, args);
    },
  };
}
