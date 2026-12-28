/**
 * User-scoped, read-only platform queries. No raw DTOs ever reach an LLM:
 * Request.params, secrets, approvals' notes, workflow nodes and raw errors are
 * never returned. The caller uses the SAME Backstage USER authorization for every GET.
 * No stored tokens, no durable chat, no global service credential.
 */
import { NotFoundError } from '@backstage/errors';
import type { JsonClient } from './backstageClient';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const STATES = new Set([
  'PENDING_APPROVAL',
  'APPROVED',
  'IN_PROGRESS',
  'AWAITING_INPUT',
  'SUCCEEDED',
  'FAILED',
  'REJECTED',
  'EXPIRED',
]);
const KIND = new Set(['CREATE', 'UPDATE', 'DELETE']);
// Control characters are stripped deliberately: model-facing text must not carry them.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x1f\x7f]/g;
const TEXT = (v: unknown, limit = 140) =>
  typeof v === 'string' ? v.slice(0, limit).replace(CONTROL, ' ') : undefined;
const REF = /^resource:([a-z0-9][a-z0-9._-]*)\/([a-z0-9][a-z0-9._-]*)$/i;

function refOf(entity: Json) {
  const name = entity?.metadata?.name;
  const ns = entity?.metadata?.namespace || 'default';
  if (
    !/^[a-z0-9][a-z0-9._-]*$/i.test(name || '') ||
    !/^[a-z0-9][a-z0-9._-]*$/i.test(ns)
  )
    return null;
  return `resource:${ns.toLowerCase()}/${name.toLowerCase()}`;
}
function validDate(v: unknown) {
  return typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v)
    ? v.slice(0, 35)
    : undefined;
}
function phase(v: unknown) {
  return typeof v === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(v)
    ? v
    : null;
}

export function reasonOf(raw: unknown) {
  // Error text is untrusted and may contain tokens, credentials or sensitive
  // resource values: expose only an established broad failure category.
  if (typeof raw !== 'string' || !raw) return null;
  // Before TIMEOUT: a wait often times out because of one of these, and the
  // message then holds both.
  if (/refused|unreachable|no such host/i.test(raw)) return 'CONNECTIVITY';
  if (/timeout|timed? out|deadline/i.test(raw)) return 'TIMEOUT';
  if (/unauthoriz|forbidden|permission|denied|\b(401|403)\b/i.test(raw))
    return 'PERMISSION';
  if (/connection|network|refused|unreachable|dns|tls|certificate/i.test(raw))
    return 'CONNECTIVITY';
  if (/quota|capacity|resource exhausted|too many/i.test(raw))
    return 'CAPACITY';
  if (/validation|invalid|bad request/i.test(raw)) return 'VALIDATION';
  if (/not found|\b404\b/i.test(raw)) return 'NOT_FOUND';
  return 'UNKNOWN';
}
function statusOf(state: string) {
  if (state === 'SUCCEEDED') return 'success';
  if (['FAILED', 'REJECTED', 'EXPIRED'].includes(state)) return 'unsuccessful';
  if (state === 'AWAITING_INPUT') return 'waiting_for_input';
  if (state === 'PENDING_APPROVAL') return 'waiting_for_approval';
  return 'in_progress';
}
function groupRef(v: unknown) {
  return typeof v === 'string' &&
    /^group:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(v) &&
    v.length <= 190
    ? v
    : undefined;
}
function approvalInfo(r: Json) {
  const mode = r.policy?.mode;
  let required: number | undefined;
  if (mode === 'SINGLE') required = 1;
  else if (
    mode === 'N_OF_M' &&
    Number.isSafeInteger(r.policy.n) &&
    r.policy.n > 0
  )
    required = r.policy.n;
  if (required === undefined || !Array.isArray(r.approvals)) return undefined;
  const approvals = r.approvals.filter((a: Json) => a?.decision === 'approve');
  if (
    approvals.some(
      (a: Json) => typeof a.approver !== 'string' || !a.approver.trim(),
    )
  )
    return undefined;
  const granted = new Set(
    approvals.map((a: Json) => a.approver.trim().toLowerCase()),
  ).size;
  return {
    mode,
    required,
    granted,
    remaining: Math.max(0, required - granted),
    rejected: r.approvals.some((a: Json) => a?.decision === 'reject'),
  };
}
function gateScope(declared: boolean, group: string | undefined) {
  if (!group) return 'admin_only';
  return declared ? 'step_group' : 'owner_group';
}
function gateInfo(r: Json) {
  if (!Array.isArray(r.suspendedNodes)) return undefined;
  return {
    count: r.suspendedNodes.length,
    steps: r.suspendedNodes.slice(0, 20).map((n: Json, i: number) => {
      const declared = n?.approverGroup !== undefined;
      const group = groupRef(declared ? n.approverGroup : r.ownerGroup);
      return {
        index: i + 1,
        name: TEXT(n?.name, 100),
        group,
        scope: gateScope(declared, group),
        requiredInputs: Array.isArray(n?.suppliedOutputs)
          ? n.suppliedOutputs.filter((o: Json) => o?.required === true).length
          : undefined,
      };
    }),
  };
}

type SafeRequest = NonNullable<ReturnType<typeof safeRequest>>;

function approvalScopeOf(r: Json) {
  if (r.parentCleanupId) return 'parent_cleanup';
  if (r.cleanupKey || r.internalAction) return 'admin_only';
  return 'owner_group_or_admin';
}

function safeRequest(r: Json) {
  if (!r || !Number.isSafeInteger(r.id) || r.id < 1 || !STATES.has(r.state))
    return null;
  return {
    id: r.id as number,
    state: r.state as string,
    outcome: statusOf(r.state),
    kind: KIND.has(r.kind) ? (r.kind as string) : undefined,
    resourceType: TEXT(r.resourceType, 100),
    resourceName: TEXT(r.resourceName, 130),
    resourceNames: Array.isArray(r.resourceNames)
      ? r.resourceNames
          .slice(0, 30)
          .map((v: Json) => TEXT(v, 130))
          .filter(Boolean)
      : undefined,
    resultRef:
      typeof r.resultRef === 'string' &&
      /^resource:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(r.resultRef)
        ? (r.resultRef.toLowerCase() as string)
        : undefined,
    workflowPhase: phase(r.workflowPhase),
    hasWorkflow: typeof r.workflowName === 'string' && !!r.workflowName,
    internalAction: !!r.internalAction,
    ownerGroup: groupRef(r.ownerGroup),
    approval: approvalInfo(r),
    gates: gateInfo(r),
    approvalScope: approvalScopeOf(r),
    terminal: ['SUCCEEDED', 'FAILED', 'REJECTED', 'EXPIRED'].includes(r.state),
    createdAt: validDate(r.createdAt),
    updatedAt: validDate(r.updatedAt),
    ...(r.state === 'FAILED' ? { failureCategory: reasonOf(r.error) } : {}),
  };
}

type SafeResource = NonNullable<ReturnType<typeof safeResource>>;

function safeResource(r: Json) {
  if (!r || String(r.kind).toLowerCase() !== 'resource') return null;
  const ref = refOf(r);
  if (!ref) return null;
  const annotations = r.metadata?.annotations ?? {};
  return {
    ref,
    name: TEXT(r.metadata.name, 130),
    title: TEXT(r.metadata.title, 140),
    type: TEXT(r.spec?.type, 80),
    owner: TEXT(r.spec?.owner, 140),
    resourceType: TEXT(annotations['platform.io/resource-type'], 100),
  };
}
function byTimeDesc(a: SafeRequest, b: SafeRequest) {
  const date = (r: SafeRequest) =>
    Number.isFinite(Date.parse(r.createdAt as string))
      ? Date.parse(r.createdAt as string)
      : -Infinity;
  return date(b) - date(a) || b.id - a.id;
}
async function requests(
  client: JsonClient,
  {
    mine = false,
    actionable = false,
    visible = false,
  }: { mine?: boolean; actionable?: boolean; visible?: boolean } = {},
): Promise<Json[]> {
  // NEVER call /requests/:id: the current Pluto route authenticates but does
  // not independently check that the user can see that particular ID.
  let params = {};
  if (mine) params = { mine: 1 };
  else if (actionable) params = { scope: 'actionable' };
  if (!mine && !actionable && !visible)
    throw new Error('Request query must be scoped');
  const result = await client.json('/api/platform-requests/requests', params);
  if (!Array.isArray(result))
    throw new Error('Unexpected platform Requests response');
  if (result.length > 20000)
    throw new Error('Too many Requests; use the Pluto UI');
  return result;
}

export type RequestQuery = {
  state?: string;
  states?: string[];
  from?: string;
  to?: string;
  lastDays?: number;
  offset?: number;
  maxResults?: number;
  olderThanHours?: number;
  ownerGroup?: string;
  kind?: string;
};

// Filter and count the entire authorized collection BEFORE slicing the page.
// A UTC day is explicit; lastDays means a rolling N*24h interval.
function queryPage(
  rows: Json[],
  {
    state,
    states,
    from,
    to,
    lastDays,
    offset = 0,
    maxResults = 20,
    olderThanHours,
    ownerGroup,
    kind,
  }: RequestQuery = {},
  now = Date.now(),
) {
  if (kind !== undefined && !KIND.has(kind))
    throw new Error('Invalid request kind');
  if (state !== undefined && !STATES.has(state))
    throw new Error('Invalid request state');
  if (
    states !== undefined &&
    (!Array.isArray(states) ||
      !states.length ||
      states.some(v => !STATES.has(v)))
  )
    throw new Error('Invalid request states');
  if (state !== undefined && states !== undefined)
    throw new Error('Use state or states, not both');
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 20000 ||
    !Number.isSafeInteger(maxResults) ||
    maxResults < 1 ||
    maxResults > 50
  )
    throw new Error('Invalid page');
  function day(v: unknown) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v))
      throw new Error('Expected YYYY-MM-DD UTC');
    const ms = Date.parse(`${v}T00:00:00.000Z`);
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== v)
      throw new Error('Invalid calendar date');
    return ms;
  }
  if (
    lastDays !== undefined &&
    (!Number.isSafeInteger(lastDays) ||
      lastDays < 1 ||
      lastDays > 3650 ||
      from !== undefined ||
      to !== undefined)
  )
    throw new Error('Invalid rolling date range');
  let lower = -Infinity;
  let upper = Infinity;
  if (lastDays !== undefined) {
    lower = now - lastDays * 86400000;
    upper = now + 1;
  } else {
    if (from !== undefined) lower = day(from);
    if (to !== undefined) upper = day(to) + 86400000;
  }
  if (lower >= upper) throw new Error('Invalid date range');
  if (
    olderThanHours !== undefined &&
    (!Number.isSafeInteger(olderThanHours) ||
      olderThanHours < 1 ||
      olderThanHours > 87600)
  )
    throw new Error('Invalid olderThanHours');
  if (ownerGroup !== undefined && !groupRef(ownerGroup))
    throw new Error('Invalid owner group');
  const all = rows.map(safeRequest).filter(Boolean) as SafeRequest[];
  const unique = [...new Map(all.map(r => [r.id, r])).values()];
  // If any timestamp is missing while filtering by date, the total is not exact.
  const dateFilter =
    Number.isFinite(lower) ||
    Number.isFinite(upper) ||
    olderThanHours !== undefined;
  const created = (r: SafeRequest) => Date.parse(r.createdAt as string);
  const unknownDates = dateFilter
    ? unique.filter(r => !Number.isFinite(created(r))).length
    : 0;
  const filtered = unique
    .filter(
      r =>
        (!state || state === r.state) &&
        (!states || states.includes(r.state)) &&
        (!kind || r.kind === kind) &&
        (!ownerGroup ||
          r.ownerGroup?.toLowerCase() === ownerGroup.toLowerCase()) &&
        (!dateFilter || (created(r) >= lower && created(r) < upper)) &&
        (olderThanHours === undefined ||
          created(r) <= now - olderThanHours * 3600000),
    )
    .sort(byTimeDesc);
  const counts = Object.fromEntries(
    [...STATES].map(v => [v, filtered.filter(r => r.state === v).length]),
  );
  const failed = filtered.filter(r => r.state === 'FAILED');
  const pending = filtered.filter(r => r.state === 'PENDING_APPROVAL');
  const ages = pending
    .map(created)
    .filter(t => Number.isFinite(t) && t <= now)
    .map(t => Math.floor((now - t) / 3600000));
  const ownerGroups = new Map<
    string,
    {
      group: string;
      total: number;
      failed: number;
      pending: number;
      succeeded: number;
    }
  >();
  for (const r of filtered) {
    if (!r.ownerGroup) continue;
    const key = r.ownerGroup.toLowerCase();
    const a = ownerGroups.get(key) ?? {
      group: key,
      total: 0,
      failed: 0,
      pending: 0,
      succeeded: 0,
    };
    a.total++;
    if (r.state === 'FAILED') a.failed++;
    if (r.state === 'PENDING_APPROVAL') a.pending++;
    if (r.state === 'SUCCEEDED') a.succeeded++;
    ownerGroups.set(key, a);
  }
  const knownDates = filtered.map(created).filter(t => Number.isFinite(t));
  const analytics = {
    ownerGroups: [...ownerGroups.values()]
      .sort((a, b) => b.total - a.total || a.group.localeCompare(b.group))
      .slice(0, 25),
    ownerGroupsTruncated: ownerGroups.size > 25,
    ownerGroupMissing: filtered.filter(r => !r.ownerGroup).length,
    earliestCreation: knownDates.length
      ? new Date(Math.min(...knownDates)).toISOString()
      : null,
    latestCreation: knownDates.length
      ? new Date(Math.max(...knownDates)).toISOString()
      : null,
    byKind: Object.fromEntries(
      [...KIND].map(k => [k, filtered.filter(r => r.kind === k).length]),
    ),
    failureCategories: Object.fromEntries(
      [
        'TIMEOUT',
        'PERMISSION',
        'CONNECTIVITY',
        'CAPACITY',
        'VALIDATION',
        'NOT_FOUND',
        'UNKNOWN',
      ].map(k => [
        k,
        failed.filter(r => (r.failureCategory || 'UNKNOWN') === k).length,
      ]),
    ),
    failedWithWorkflow: failed.filter(r => r.hasWorkflow).length,
    failedWithoutWorkflow: failed.filter(r => !r.hasWorkflow).length,
    failedFullyApproved: failed.filter(
      r => r.approval?.remaining === 0 && !r.approval.rejected,
    ).length,
    pendingOlderThan24h: ages.filter(h => h >= 24).length,
    pendingAgeKnown: ages.length,
    oldestPendingHours: ages.length ? Math.max(...ages) : null,
  };
  const end = offset + maxResults;
  return {
    requests: filtered.slice(offset, end),
    matched: filtered.length,
    counts,
    analytics,
    offset,
    nextOffset: end < filtered.length ? end : null,
    truncated: end < filtered.length,
    countExact:
      all.length === rows.length &&
      unique.length === all.length &&
      unknownDates === 0,
    unknownDates,
    filter: {
      state,
      states,
      from,
      to,
      lastDays,
      olderThanHours,
      ownerGroup,
      kind,
    },
    asOf: new Date(now).toISOString(),
  };
}

export async function listMyRequests(
  client: JsonClient,
  query: RequestQuery = {},
) {
  const all = await requests(client, { mine: true });
  return {
    ...queryPage(all, query),
    // An empty filtered page is not "no requests at all".
    totalBeforeFilters: all.length,
    scope: 'mine',
    note: "Only requests submitted by this authenticated user. Dates use UTC. Counts refer to the filtered collection; totalBeforeFilters counts all of this user's requests. Workflow state is tracked by Pluto; no live Argo read.",
  };
}
export async function getMyRequestStatus(
  client: JsonClient,
  requestId: number,
) {
  if (!Number.isSafeInteger(requestId) || requestId < 1)
    throw new Error('Invalid requestId');
  const all = await requests(client, { mine: true });
  const item = all.find(r => r?.id === requestId);
  if (!item)
    throw new NotFoundError('Request not found among your own Requests');
  const status = safeRequest(item);
  if (!status) throw new Error('Request state unavailable');
  return {
    request: status,
    note: 'Workflow status from Pluto tracking, not a direct live query to Argo. Raw failure details are intentionally withheld from the model.',
  };
}
export async function listActionableRequests(
  client: JsonClient,
  query: RequestQuery = {},
) {
  return {
    ...queryPage(await requests(client, { actionable: true }), query),
    scope: 'actionable',
    note: 'Pluto actionable queue; the actual action endpoint may enforce further permission, approval and live-node checks. No approval or resume action is exposed.',
  };
}
// The default collection applies Pluto's server-side own/team/admin scoping.
export async function listVisibleRequests(
  client: JsonClient,
  query: RequestQuery & { scope?: string } = {},
) {
  const { scope = 'visible', ...filters } = query;
  if (scope !== 'visible' && scope !== 'admin')
    throw new Error('Invalid scope');
  if (scope === 'admin') await readAdminCleanup(client); // real admin-only endpoint; no client-provided role
  const all = await requests(client, { visible: true });
  return {
    ...queryPage(all, filters),
    totalBeforeFilters: all.length,
    scope,
    note:
      scope === 'admin'
        ? 'Admin collection authorized by Pluto at read time.'
        : 'All requests currently visible to your identity, not necessarily every platform request.',
  };
}
export async function getVisibleRequestStatus(
  client: JsonClient,
  requestId: number,
) {
  if (!Number.isSafeInteger(requestId) || requestId < 1)
    throw new Error('Invalid requestId');
  const item = (await requests(client, { visible: true })).find(
    r => r?.id === requestId,
  );
  const status = safeRequest(item);
  if (!status) throw new NotFoundError('Request not available to this user');
  return {
    request: status,
    note: 'Authorized visible collection; no direct ID endpoint or raw errors.',
  };
}
async function readAdminCleanup(client: JsonClient) {
  // Actual Pluto router /cleanup/status uses allow:['user'] and principalResolver.isAdmin.
  // Status is rechecked on EVERY admin tool call; missing or denied route fails closed.
  const data = await client.json('/api/platform-requests/cleanup/status');
  if (
    !data ||
    typeof data.enabled !== 'boolean' ||
    !Array.isArray(data.entries)
  )
    throw new Error('Admin status unavailable');
  return data;
}
export async function getMaintenanceStatus(client: JsonClient) {
  const data = await client.json('/api/platform-requests/maintenance');
  if (!data || typeof data.enabled !== 'boolean')
    throw new Error('Maintenance status unavailable');
  return { enabled: data.enabled as boolean };
}
export async function getAdminOverview(client: JsonClient) {
  const cleanup = await readAdminCleanup(client);
  const [rows, maintenance] = await Promise.all([
    requests(client, { visible: true }),
    getMaintenanceStatus(client),
  ]);
  const page = queryPage(rows, { maxResults: 1 });
  const cleanupCounts = Object.fromEntries(
    ['pending', 'tracked', 'blocked'].map(k => [
      k,
      cleanup.entries.filter((e: Json) => e?.status === k).length,
    ]),
  );
  return {
    scope: 'admin',
    requests: {
      matched: page.matched,
      countExact: page.countExact,
      counts: page.counts,
      analytics: page.analytics,
    },
    maintenance: maintenance.enabled,
    cleanup: {
      enabled: cleanup.enabled,
      counts: cleanupCounts,
      countExact:
        Object.values(cleanupCounts).reduce((a, b) => a + b, 0) ===
        cleanup.entries.length,
      lastSync: validDate(cleanup.lastSync),
      syncError: typeof cleanup.error === 'string' && !!cleanup.error,
    },
    asOf: page.asOf,
    note: 'Current authorized counts and maintenance/cleanup status; no raw registry entries or error strings.',
  };
}
async function resources(client: JsonClient) {
  const found: SafeResource[] = [];
  const seen = new Set<string>();
  let cursor: Json;
  let truncated = false;
  for (let page = 0; page < 10; page++) {
    const body = await client.json(
      '/api/catalog/entities/by-query',
      cursor ? { cursor } : { filter: 'kind=resource', limit: 100 },
    );
    if (!Array.isArray(body?.items))
      throw new Error('Unexpected Catalog resource response');
    for (const entity of body.items) {
      const resource = safeResource(entity);
      if (resource && !seen.has(resource.ref)) {
        found.push(resource);
        seen.add(resource.ref);
      } else if (!resource) truncated = true;
    }
    const next = body.pageInfo?.nextCursor;
    if (!next) break;
    if (next === cursor || page === 9) {
      truncated = true;
      break;
    }
    cursor = next;
  }
  return { found, truncated };
}
export async function listVisibleResources(
  client: JsonClient,
  {
    query = '',
    owner,
    myTeams = false,
    offset = 0,
    maxResults = 20,
  }: {
    query?: string;
    owner?: string;
    myTeams?: boolean;
    offset?: number;
    maxResults?: number;
  } = {},
) {
  if (typeof query !== 'string' || query.length > 120)
    throw new Error('Invalid query');
  if (owner !== undefined && !groupRef(owner))
    throw new Error('Invalid owner filter');
  if (typeof myTeams !== 'boolean' || (owner && myTeams))
    throw new Error('Use owner or myTeams, not both');
  let teams: Set<string> | undefined;
  if (myTeams) {
    // Auth plugin returns identity ownership refs for the same signed-in user.
    const identity = await client.json('/api/auth/v1/userinfo');
    if (!Array.isArray(identity?.ownershipEntityRefs))
      throw new Error('Current team memberships unavailable');
    teams = new Set(
      identity.ownershipEntityRefs
        .map(groupRef)
        .filter(Boolean)
        .map((v: string) => v.toLowerCase()),
    );
  }
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 1000 ||
    !Number.isSafeInteger(maxResults) ||
    maxResults < 1 ||
    maxResults > 50
  )
    throw new Error('Invalid page');
  const { found, truncated } = await resources(client);
  const q = query.trim().toLowerCase();
  const normalizedOwner = (r: SafeResource) => {
    if (!r.owner) return null;
    const lowered = r.owner.toLowerCase();
    if (lowered.includes(':')) return lowered;
    return r.owner.includes('/')
      ? `group:${lowered}`
      : `group:default/${lowered}`;
  };
  const matched = found.filter(
    r =>
      (!owner || normalizedOwner(r) === owner.toLowerCase()) &&
      (!teams || teams.has(normalizedOwner(r) as string)) &&
      (!q ||
        [r.name, r.ref, r.title, r.resourceType, r.type, r.owner].some(v =>
          String(v || '')
            .toLowerCase()
            .includes(q),
        )),
  );
  return {
    resources: matched.slice(offset, offset + maxResults),
    matched: matched.length,
    offset,
    nextOffset:
      offset + maxResults < matched.length ? offset + maxResults : null,
    countExact: !truncated,
    truncated: truncated || offset + maxResults < matched.length,
    note: 'These are Catalog Resources readable by this user; being visible does not imply creation or ownership.',
  };
}
export async function listMyResources(
  client: JsonClient,
  { maxResults = 20 }: { maxResults?: number } = {},
) {
  const [own, inventory] = await Promise.all([
    requests(client, { mine: true }),
    resources(client),
  ]);
  const created = own.filter(
    r => r?.state === 'SUCCEEDED' && r.kind === 'CREATE',
  );
  const found: (SafeResource & { linkedRequestId: Json; linkage: string })[] =
    [];
  const seen = new Set<string>();
  for (const request of created.sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
  )) {
    for (const resource of inventory.found) {
      const exact =
        typeof request.resultRef === 'string' &&
        request.resultRef.toLowerCase() === resource.ref;
      const nameAndType =
        resource.name?.toLowerCase() ===
          String(request.resourceName || '').toLowerCase() &&
        resource.resourceType &&
        resource.resourceType.toLowerCase() ===
          String(request.resourceType || '').toLowerCase();
      if ((!exact && !nameAndType) || seen.has(resource.ref)) continue;
      found.push({
        ...resource,
        linkedRequestId: request.id,
        linkage: exact ? 'request_result_ref' : 'matching_name_and_type',
      });
      seen.add(resource.ref);
    }
  }
  return {
    resources: found.slice(0, maxResults),
    matched: found.length,
    truncated: inventory.truncated || found.length > maxResults,
    note: 'Only successful CREATE Requests linked to currently visible Catalog Resources. Name/type linkage is suggestive, not proof that the current object is the original. Deleted/unregistered resources will be absent.',
  };
}
export async function getResourceSummary(
  client: JsonClient,
  resourceRef: string,
) {
  if (typeof resourceRef !== 'string' || resourceRef.length > 190)
    throw new Error('Invalid resource ref');
  const m = REF.exec(resourceRef);
  if (!m || m[1].includes('..') || m[2].includes('..'))
    throw new Error('Expected resource:<namespace>/<name>');
  const entity = await client.json(
    `/api/catalog/entities/by-name/resource/${m[1]}/${m[2]}`,
  );
  const resource = safeResource(entity);
  if (!resource || resource.ref !== resourceRef.toLowerCase())
    throw new NotFoundError('Resource not visible to this user');
  let linkedRequests: { id: number; state: string; createdAt?: string }[] = [];
  let linkageAvailable = false;
  try {
    const rows = await requests(client, { visible: true });
    linkedRequests = (rows.map(safeRequest).filter(Boolean) as SafeRequest[])
      .filter(
        r =>
          r.state === 'SUCCEEDED' &&
          r.kind === 'CREATE' &&
          r.resultRef === resource.ref,
      )
      .sort(byTimeDesc)
      .slice(0, 10)
      .map(r => ({ id: r.id, state: r.state, createdAt: r.createdAt }));
    linkageAvailable = true;
  } catch {
    /* Catalog metadata is still available; do not guess the link. */
  }
  return {
    resource,
    linkedRequests,
    linkageAvailable,
    note: 'Catalog metadata and exact resultRef matches in the authorized retained request collection. A match is a recorded relation, not proof of current provenance; no live Kubernetes status.',
  };
}
