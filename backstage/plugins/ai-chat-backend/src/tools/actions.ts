/**
 * The chat's read-only tools, registered as Backstage actions. The chat invokes
 * them in process (see ../actionsClient.ts); outside MCP clients reach the same
 * actions through Backstage's MCP server (mcp-actions-backend). Every call runs
 * with the caller's own credentials; see ./transport.ts for how those reach the
 * plugins the tools read.
 *
 * Names, descriptions and input limits are carried over from the former
 * pluto-universal-mcp service so model prompts and saved conversations keep
 * working.
 */
import type {
  AuthService,
  BackstageCredentials,
  DiscoveryService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import type { ActionsRegistryService } from '@backstage/backend-plugin-api/alpha';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import {
  type DraftAccess,
  needsForm,
  readTemplateSchema,
  shownTitle,
  updateDraft,
} from '../draft';
import { describeTemplate } from '../fields/form';
import { handlerFor } from '../fields/handlers';
import type { Language } from '../fields/types';
import { BackstageClient } from './backstageClient';
import { createToolTransport } from './transport';
import type { OptionCache } from '../fields/optionCache';
import { canonicalTemplateRef } from './templatePolicy';
import { safeSchemaForModel } from './schemaSafety';
import { diagnoseFailedRequest } from './requestDiagnostics';
import {
  getAdminOverview,
  getMaintenanceStatus,
  getMyRequestStatus,
  getResourceSummary,
  getVisibleRequestStatus,
  listActionableRequests,
  listMyRequests,
  listMyResources,
  listVisibleRequests,
  listVisibleResources,
} from './selfService';
import {
  getMyAccess,
  getQuotaSummary,
  getTeamOverview,
  listCatalogIdentities,
  listQuotaProjects,
} from './platformIntelligence';

/** The registry hands schema builders its own zod; this is that zod's type. */
type Zod = Parameters<
  Parameters<ActionsRegistryService['register']>[0]['schema']['input']
>[0];
type Json = Record<string, unknown>;
type Tool = {
  name: string;
  title: string;
  description: string;
  input: (z: Zod) => any;
  run: (client: BackstageClient, input: any) => Promise<unknown>;
};

const STATES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'IN_PROGRESS',
  'AWAITING_INPUT',
  'SUCCEEDED',
  'FAILED',
  'REJECTED',
  'EXPIRED',
] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const GROUP_REF = /^group:[a-z0-9._-]+\/[a-z0-9._-]+$/i;
const FIELD_PATH = /^[a-zA-Z_][a-zA-Z0-9_-]*(\.[a-zA-Z_][a-zA-Z0-9_-]*)*$/;

const requestFilters = (z: Zod) =>
  z.object({
    state: z.enum(STATES).optional(),
    states: z.array(z.enum(STATES)).min(1).max(8).optional(),
    from: z.string().regex(DATE).optional(),
    to: z.string().regex(DATE).optional(),
    lastDays: z.number().int().min(1).max(3650).optional(),
    offset: z.number().int().min(0).max(20000).default(0),
    maxResults: z.number().int().min(1).max(50).default(20),
    kind: z.enum(['CREATE', 'UPDATE', 'DELETE']).optional(),
    olderThanHours: z.number().int().min(1).max(87600).optional(),
    ownerGroup: z.string().regex(GROUP_REF).max(190).optional(),
  });
const requestId = (z: Zod) =>
  z.object({ requestId: z.number().int().positive().max(2147483647) });
const templateRef = (z: Zod) =>
  z.object({
    templateRef: z
      .string()
      .describe(
        'Exact Backstage entity ref, e.g. template:default/demo-resource',
      ),
  });
const operatorPage = (z: Zod) => ({
  offset: z.number().int().min(0).max(20000).optional(),
  maxResults: z.number().int().min(1).max(50).optional(),
});
const empty = (z: Zod) => z.object({});

const language = (z: Zod) => z.enum(['en', 'he']).default('en');
const fieldValues = (z: Zod) =>
  z
    .record(z.string(), z.any())
    .describe('Field values keyed by dotted field path');

/** The draft engine's access, for the signed-in caller only. */
async function draftAccess(
  client: BackstageClient,
  lang: Language,
  quotaEnabled: boolean,
): Promise<DraftAccess> {
  const info = await client
    .json('/api/auth/v1/userinfo')
    .catch(() => undefined);
  if (!info?.userEntityRef)
    throw new NotAllowedError('This action needs a signed-in user');
  return {
    client,
    quotaEnabled,
    ctx: {
      userEntityRef: info.userEntityRef,
      ownershipRefs: info.ownershipEntityRefs ?? [],
      values: {},
      language: lang,
      client,
      options: client.optionCache,
    },
  };
}

/** The caller's mistakes, as errors an MCP client is told about. */
async function explained<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    const message = e instanceof Error ? e.message : '';
    if (/^Template (unavailable|is not enabled)/.test(message))
      throw new NotFoundError(message);
    if (/^(Undeclared|Invalid (field|draft))/.test(message))
      throw new InputError(message);
    throw e;
  }
}

/** The values as a draft would hold them; nothing is stored. */
const check = (access: DraftAccess, ref: string, values: Json) =>
  explained(updateDraft({ ...access, templateRef: ref, values }));

export const QUOTA_TOOLS = ['list_quota_projects', 'get_quota_summary'];

export function toolDefinitions(opts: {
  diagnosticsDeepRead: boolean;
  quotaEnabled: boolean;
}): Tool[] {
  const tools: Tool[] = [
    {
      name: 'discover_templates',
      title: 'Discover templates',
      description:
        'READ ONLY. Discover available Backstage Templates by purpose, title, name, tags, or description; query may be empty to list all visible templates permitted by the configured policy. Use offset to page through matching results. Does not execute any template.',
      input: z =>
        z.object({
          query: z
            .string()
            .max(200)
            .default('')
            .describe('Search terms describing the user request'),
          maxResults: z.number().int().min(1).max(100).default(30),
          offset: z.number().int().min(0).max(2000).default(0),
        }),
      run: (c, i) => c.listTemplates(i),
    },
    {
      name: 'get_template_schema',
      title: 'Get template schema',
      description:
        'READ ONLY. Fetch LIVE Scaffolder parameter schema for an existing template; use this instead of guessing which fields are needed. Returns required and custom UI field metadata.',
      input: templateRef,
      run: async (c, i) =>
        safeSchemaForModel(
          await c.getTemplateSchema(canonicalTemplateRef(i.templateRef)),
        ),
    },
    {
      name: 'describe_template_form',
      title: 'Describe template form',
      description:
        'READ ONLY. Convert a live Scaffolder JSON Schema into a compact questionnaire with nested field paths, required status, defaults, allowed values, and DynamicSelect dependencies. Never executes a template.',
      input: templateRef,
      run: async (c, i) => {
        await draftAccess(c, 'en', opts.quotaEnabled);
        return c.describeTemplateForm(canonicalTemplateRef(i.templateRef));
      },
    },
    {
      name: 'resolve_dynamic_options',
      title: 'Resolve dynamic options',
      description:
        'READ ONLY. Resolve a schema-declared DynamicSelect field. For nested fields use dot paths (metadata.region). For cascading selects provide previously chosen values keyed by field path. Reads lists, alias maps and keyed trees as the form does; unknown shapes fail closed.',
      input: z =>
        z.object({
          templateRef: z.string(),
          fieldName: z.string().regex(FIELD_PATH),
          selectedValues: z
            .record(
              z.string(),
              z.union([z.string(), z.number(), z.record(z.string(), z.any())]),
            )
            .default({}),
        }),
      run: async (c, i) => {
        // Reads run as a signed-in user, never as ai-chat on a service's behalf.
        const access = await draftAccess(c, 'en', opts.quotaEnabled);
        return c.resolveDynamicOptions({
          ...i,
          templateRef: canonicalTemplateRef(i.templateRef),
          userEntityRef: access.ctx.userEntityRef,
        });
      },
    },
    {
      name: 'describe_template_requirements',
      title: 'Describe template requirements',
      description:
        'READ ONLY. Every field a template asks for: page, kind, required, the fields it depends on, and whether it can only be filled in the Backstage form (secrets, files, custom controls). Fields of a conditional branch show required=false until their branch is chosen.',
      input: z => templateRef(z).extend({ language: language(z) }),
      run: async (c, i) => {
        const ref = canonicalTemplateRef(i.templateRef);
        // Refuses a service caller before anything is read with its credential.
        await draftAccess(c, i.language, opts.quotaEnabled);
        const schema = await explained(readTemplateSchema(c, ref));
        const { pages, fields } = describeTemplate(ref, schema, {});
        return {
          pages,
          fields: fields.map(f => {
            const kind = handlerFor(f, opts).kind(f);
            return {
              path: f.path,
              page: f.page,
              title: shownTitle(f),
              kind,
              required: f.required,
              dependsOn: f.dependsOn,
              needsForm: needsForm(f, kind),
            };
          }),
        };
      },
    },
    {
      name: 'list_field_choices',
      title: 'List field choices',
      description:
        'READ ONLY. Live choices for one field of a template, given the values already chosen for the fields it depends on. status is ok, waiting (choose waitingFor first) or unavailable.',
      input: z =>
        templateRef(z).extend({
          field: z.string().regex(FIELD_PATH).max(200),
          values: fieldValues(z).default({}),
          search: z.string().max(200).optional(),
          language: language(z),
        }),
      run: async (c, i) => {
        const ref = canonicalTemplateRef(i.templateRef);
        const access = await draftAccess(c, i.language, opts.quotaEnabled);
        const { values } = await check(access, ref, i.values);
        const schema = await readTemplateSchema(c, ref);
        const spec = describeTemplate(ref, schema, values).fields.find(
          f => f.path === i.field && f.active,
        );
        const handler = spec && handlerFor(spec, opts);
        if (!spec || !handler?.choices)
          throw new InputError('Field has no choices');
        return handler.choices(spec, { ...access.ctx, values }, i.search);
      },
    },
    {
      name: 'check_request_values',
      title: 'Check request values',
      description:
        'READ ONLY. Check values against a template: the state of every field (filled, missing, invalid, optional, needs-form, waiting) with the reason, and whether the request is ready for review. Saves and submits nothing. Never send secrets or files.',
      input: z =>
        templateRef(z).extend({
          values: fieldValues(z),
          language: language(z),
        }),
      run: async (c, i) => {
        const access = await draftAccess(c, i.language, opts.quotaEnabled);
        const { fields, readyForReview } = await check(
          access,
          canonicalTemplateRef(i.templateRef),
          i.values,
        );
        return { fields, readyForReview };
      },
    },
    {
      name: 'list_visible_requests',
      title: 'List visible requests',
      description:
        'READ ONLY. List own and team requests visible to the authenticated caller. For an explicit global admin view use scope=admin; Pluto admin-only access is verified each time. Filter state, date, ownerGroup, olderThanHours (age since creation, not exact waiting duration).',
      input: z =>
        requestFilters(z).extend({
          scope: z.enum(['visible', 'admin']).default('visible'),
        }),
      run: listVisibleRequests,
    },
    {
      name: 'get_visible_request_status',
      title: 'Get visible request status',
      description:
        'READ ONLY. Look up a specific ID in the current authorized visible request collection including team requests. Never calls the direct ID endpoint.',
      input: requestId,
      run: (c, i) => getVisibleRequestStatus(c, i.requestId),
    },
    {
      name: 'get_maintenance_status',
      title: 'Get maintenance status',
      description:
        'READ ONLY. Read current platform maintenance mode, available to authenticated users. Cannot change it.',
      input: empty,
      run: c => getMaintenanceStatus(c),
    },
    {
      name: 'get_admin_overview',
      title: 'Get admin overview',
      description:
        'READ ONLY. Admin-only platform overview: authorized request counts, maintenance state, cleanup registry status counts (not raw cleanup data). Verified by the actual Pluto admin endpoint each call.',
      input: empty,
      run: c => getAdminOverview(c),
    },
    {
      name: 'list_quota_projects',
      title: 'List quota projects',
      description: 'READ ONLY. List authorized quota projects.',
      input: z =>
        z.object({ ...operatorPage(z), query: z.string().max(120).optional() }),
      run: listQuotaProjects,
    },
    {
      name: 'get_quota_summary',
      title: 'Get quota summary',
      description:
        'READ ONLY. Project quota limits and recorded usage. Admin scope uses actual protected global quota endpoint; freshness may be unknown.',
      input: z =>
        z.object({
          ...operatorPage(z),
          project: z.string().max(90).optional(),
          scope: z.enum(['project', 'admin']).optional(),
        }),
      run: getQuotaSummary,
    },
    {
      name: 'list_catalog_identities',
      title: 'List catalog identities',
      description:
        'READ ONLY. List visible Catalog groups/users; optional verified group membership.',
      input: z =>
        z.object({
          ...operatorPage(z),
          query: z.string().max(120).optional(),
          kind: z.enum(['group', 'user']).optional(),
          groupRef: z.string().max(190).optional(),
        }),
      run: listCatalogIdentities,
    },
    {
      name: 'get_my_access',
      title: 'Get my access',
      description:
        'READ ONLY. Current user identity, ownership groups, verified admin endpoint access.',
      input: empty,
      run: c => getMyAccess(c),
    },
    {
      name: 'get_team_overview',
      title: 'Get team overview',
      description: opts.quotaEnabled
        ? 'READ ONLY. Verified group, visible members/resources/requests and project quota when authorized; each partial source is marked unavailable.'
        : 'READ ONLY. Verified group, visible members/resources/requests; each partial source is marked unavailable.',
      input: z =>
        z.object({
          groupRef: z.string().max(190),
          scope: z.enum(['visible', 'admin']).optional(),
        }),
      run: (c, i) => getTeamOverview(c, i, opts),
    },
    {
      name: 'list_my_requests',
      title: 'List my requests',
      description:
        'READ ONLY. List my requests, filter states and UTC created date, page with offset. Exact matched and per-state counts before paging. Includes approval progress and workflow summary, never raw params or logs.',
      input: requestFilters,
      run: listMyRequests,
    },
    {
      name: 'get_my_request_status',
      title: 'Get my request status',
      description:
        'READ ONLY. Answer if one of MY own Requests has completed successfully, failed or needs approval. Never uses the unrestricted /requests/:id API.',
      input: requestId,
      run: (c, i) => getMyRequestStatus(c, i.requestId),
    },
    {
      name: 'diagnose_failed_request',
      title: 'Diagnose failed request',
      description:
        'READ ONLY. Diagnose one of MY failed Pluto requests using sanitized evidence. Never claims direct Argo or Scaffolder access unless verified. No raw errors, logs, params, secrets, or writes.',
      input: requestId,
      run: (c, i) =>
        diagnoseFailedRequest(c, i.requestId, {
          deepRead: opts.diagnosticsDeepRead,
        }),
    },
    {
      name: 'list_actionable_requests',
      title: 'List actionable requests',
      description:
        'READ ONLY. List Requests awaiting MY approval or workflow input, as authorized by Pluto; this tool cannot approve or resume.',
      input: requestFilters,
      run: listActionableRequests,
    },
    {
      name: 'list_visible_resources',
      title: 'List visible resources',
      description:
        'READ ONLY. List Resource entities visible to the current Backstage user through Catalog permissions. Visibility does NOT imply the user created them. Filter by owner group or by the caller’s own teams (not both).',
      // The former service called this with variables it never declared, so
      // every call failed. These are the filters the function supports.
      input: z =>
        z.object({
          query: z.string().max(120).default(''),
          owner: z.string().regex(GROUP_REF).max(190).optional(),
          myTeams: z.boolean().default(false),
          offset: z.number().int().min(0).max(1000).default(0),
          maxResults: z.number().int().min(1).max(50).default(20),
        }),
      run: listVisibleResources,
    },
    {
      name: 'list_my_resources',
      title: 'List my resources',
      description:
        'READ ONLY. Correlate my SUCCEEDED CREATE Requests with Resource entities still visible in Catalog. Explains whether linkage is an exact resultRef or just name/type; does not claim permanent ownership.',
      input: z =>
        z.object({ maxResults: z.number().int().min(1).max(50).default(20) }),
      run: listMyResources,
    },
    {
      name: 'get_resource_summary',
      title: 'Get resource summary',
      description:
        'READ ONLY. Return minimal metadata for a Resource the user may read in Catalog, without spec secrets, annotation values, or operational credentials.',
      input: z =>
        z.object({
          resourceRef: z
            .string()
            .regex(/^resource:[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i)
            .max(190),
        }),
      run: (c, i) => getResourceSummary(c, i.resourceRef),
    },
  ];
  return opts.quotaEnabled
    ? tools
    : tools.filter(t => !QUOTA_TOOLS.includes(t.name));
}

export function registerToolActions(opts: {
  actionsRegistry: ActionsRegistryService;
  auth: AuthService;
  discovery: DiscoveryService;
  userInfo: UserInfoService;
  proxyAllowlist?: string[];
  optionCache?: OptionCache;
  diagnosticsDeepRead: boolean;
  quotaEnabled: boolean;
}) {
  const { actionsRegistry, auth, discovery, userInfo } = opts;
  const clientFor = (credentials: BackstageCredentials) =>
    new BackstageClient({
      transport: createToolTransport({
        auth,
        discovery,
        credentials,
        userInfo,
      }),
      allowedProxyPrefixes: opts.proxyAllowlist,
      optionCache: opts.optionCache,
    });
  for (const tool of toolDefinitions(opts)) {
    actionsRegistry.register({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      attributes: { readOnly: true, destructive: false, idempotent: true },
      schema: {
        input: tool.input,
        // Each tool returns its own sanitised object; shapes vary per tool.
        output: z => z.object({}).passthrough(),
      },
      action: async ({ input, credentials }) => ({
        output: (await tool.run(clientFor(credentials), input)) as Json,
      }),
    });
  }
}
