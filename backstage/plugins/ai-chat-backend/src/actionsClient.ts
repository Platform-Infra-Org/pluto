/**
 * The chat's tool client: Backstage actions, invoked in process with the
 * signed-in user's credentials. Replaces the HTTP client that sent the user's
 * token to a separate MCP service. The tool allowlist and template gate are the
 * ones that client enforced; permissionScopedMcp (scope.ts) still wraps this.
 */
import type { BackstageCredentials } from '@backstage/backend-plugin-api';
import type { ActionsService } from '@backstage/backend-plugin-api/alpha';
import type { McpClient, ToolDefinition } from './agent';
import { MCP_READ_TOOLS } from './mcp-capability';

const PLUGIN_ID = 'ai-chat';
const approved = new Set<string>(MCP_READ_TOOLS);
/** Tools whose input names a template, which must be visible to the caller. */
const TEMPLATE_TOOLS = new Set([
  'get_template_schema',
  'describe_template_form',
  'resolve_dynamic_options',
]);
const TEMPLATE_REF = /^template:[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * One per plugin instance. Tool schemas do not change at runtime, and listing
 * asks every configured action source, so the list is fetched once.
 */
export function createActionsToolClientFactory(actions: ActionsService) {
  let tools: Promise<ToolDefinition[]> | undefined;
  const listTools = (credentials: BackstageCredentials) => {
    tools ??= actions.list({ credentials }).then(({ actions: all }) =>
      all
        .filter(a => a.pluginId === PLUGIN_ID && approved.has(a.name))
        .map(a => ({
          name: a.name,
          description: a.description,
          inputSchema: a.schema.input as Record<string, unknown>,
        })),
    );
    // A failed listing must not be cached; the next turn retries.
    tools.catch(() => {
      tools = undefined;
    });
    return tools;
  };

  return (opts: {
    credentials: BackstageCredentials;
    mayReadTemplate: (ref: string) => Promise<boolean>;
  }): McpClient => ({
    listTools: () => listTools(opts.credentials),
    async callTool(name, args) {
      if (!approved.has(name)) throw new Error('MCP method/tool not approved');
      if (!isRecord(args)) throw new Error('Invalid MCP tool arguments');
      if (TEMPLATE_TOOLS.has(name)) {
        const ref = args.templateRef;
        let visible = false;
        if (
          typeof ref === 'string' &&
          ref.length <= 180 &&
          TEMPLATE_REF.test(ref) &&
          !ref.includes('..')
        ) {
          try {
            visible = await opts.mayReadTemplate(ref);
          } catch {
            /* fail closed */
          }
        }
        if (!visible) throw new Error('Template unavailable for current user');
      }
      let output: unknown;
      try {
        ({ output } = await actions.invoke({
          id: `${PLUGIN_ID}:${name}`,
          input: args as Parameters<ActionsService['invoke']>[0]['input'],
          credentials: opts.credentials,
        }));
      } catch (e) {
        // Upstream detail can carry identifiers; the model gets a fixed
        // message, and only whether the thing exists for this user.
        throw new Error(
          // Over HTTP it arrives as a ResponseError whose cause is NotFoundError.
          [
            (e as { name?: unknown })?.name,
            (e as { cause?: { name?: unknown } })?.cause?.name,
          ].includes('NotFoundError')
            ? 'MCP not found'
            : 'MCP tool failed',
        );
      }
      if (!isRecord(output)) throw new Error('Malformed MCP tool payload');
      return output;
    },
  });
}
