import type { JsonClient } from './backstageClient';
import { listVisibleRequests, listVisibleResources } from './selfService';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
type Paging = { offset?: number; maxResults?: number };

const nameOK = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^[a-z0-9][a-z0-9._-]{0,89}$/i.test(v) &&
  !v.includes('..');
const refOK = (v: unknown, k: string): v is string =>
  typeof v === 'string' &&
  v.startsWith(`${k}:`) &&
  v.slice(k.length + 1).split('/').length === 2 &&
  v
    .slice(k.length + 1)
    .split('/')
    .every(nameOK);
// Control characters are stripped deliberately: model-facing text must not carry them.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x1f\x7f]/g;
const txt = (v: unknown, n = 180) =>
  typeof v === 'string' ? v.replace(CONTROL, ' ').slice(0, n) : undefined;
const timestamp = (v: unknown) =>
  typeof v === 'string' &&
  /^\d{4}-\d\d-\d\dT/.test(v) &&
  Number.isFinite(Date.parse(v))
    ? new Date(v).toISOString()
    : null;
const num = (v: unknown) =>
  typeof v === 'number' &&
  Number.isFinite(v) &&
  v >= 0 &&
  v <= Number.MAX_SAFE_INTEGER
    ? v
    : null;
const dims = ['cpuCores', 'memoryGib', 'storageGib'];

function page<T>(
  items: T[],
  { offset = 0, maxResults = 20 }: Paging = {},
  exact = true,
) {
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 20000 ||
    !Number.isSafeInteger(maxResults) ||
    maxResults < 1 ||
    maxResults > 50
  )
    throw Error('Invalid page');
  return {
    items: items.slice(offset, offset + maxResults),
    matched: items.length,
    countExact: exact,
    nextOffset: offset + maxResults < items.length ? offset + maxResults : null,
  };
}
function search(query: unknown) {
  if (typeof query !== 'string' || query.length > 120)
    throw Error('Invalid query');
  return query.trim().toLowerCase();
}

export async function listQuotaProjects(
  client: JsonClient,
  { query = '', ...paging }: { query?: string } & Paging = {},
) {
  const q = search(query);
  const body = await client.json('/api/config/quotas/projects');
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw Error('Unexpected project list');
  const names = Object.keys(body);
  const valid = names.filter(k => nameOK(k) && body[k] === k);
  return {
    kind: 'projects',
    ...page(
      valid
        .filter(k => k.toLowerCase().includes(q))
        .sort()
        .map(project => ({ project })),
      paging,
      valid.length === names.length,
    ),
  };
}

type Dimension = {
  limit: number | null;
  used: number | null;
  percent: number | null;
  remaining: number | null;
  status: string;
};
type QuotaRow = NonNullable<ReturnType<typeof quotaRow>>;

function quotaStatus(validLimit: number | null, recorded: number | null) {
  if (validLimit === null || recorded === null) return 'unknown';
  if (recorded > validLimit) return 'over';
  if (validLimit === 0) return 'zero';
  if (recorded === validLimit) return 'full';
  if (recorded / validLimit >= 0.8) return 'near';
  return 'ok';
}
function quotaFreshness(r: Json, syncedAt: string | null, admin: boolean) {
  if (!syncedAt) return 'missing';
  if (admin) return 'unknown';
  if (r.usageStale === true) return 'stale';
  if (r.usageStale === false) return 'not_flagged_stale';
  return 'unknown';
}

function quotaRow(r: Json, project: unknown, admin: boolean) {
  if (
    !r ||
    !nameOK(project) ||
    typeof r.location !== 'string' ||
    !r.location ||
    r.location.length > 400 ||
    !r.limits ||
    !r.used
  )
    return null;
  const syncedAt = timestamp(r.used.syncedAt);
  const dimensions: Record<string, Dimension> = Object.fromEntries(
    dims.map(k => {
      const limit = num(r.limits[k]);
      const used = num(r.used[k]);
      const validLimit =
        limit !== null && Number.isInteger(limit) ? limit : null;
      const recorded = syncedAt !== null ? used : null;
      const percent =
        validLimit !== null && validLimit > 0 && recorded !== null
          ? Math.round((recorded / validLimit) * 1000) / 10
          : null;
      const remaining =
        validLimit !== null && recorded !== null
          ? Math.round((validLimit - recorded) * 1000) / 1000
          : null;
      const status = quotaStatus(validLimit, recorded);
      return [
        k,
        { limit: validLimit, used: recorded, percent, remaining, status },
      ];
    }),
  );
  const freshness = quotaFreshness(r, syncedAt, admin);
  return {
    project,
    location: txt(r.location, 400) as string,
    label: txt(r.label) || txt(r.location, 400),
    syncedAt,
    freshness,
    orphanLocation: admin ? r.stale === true : false,
    dimensions,
  };
}

export async function getQuotaSummary(
  client: JsonClient,
  {
    project,
    scope = 'project',
    ...paging
  }: { project?: string; scope?: string } & Paging = {},
) {
  if (
    !['project', 'admin'].includes(scope) ||
    (scope === 'admin' && project !== undefined) ||
    (scope === 'project' && !nameOK(project))
  )
    throw Error('Invalid quota selection');
  const admin = scope === 'admin';
  // The actual quota router independently authorizes all-project versus project reads.
  const body = await client.json(
    '/api/config/quotas',
    admin ? undefined : { project },
  );
  if (!Array.isArray(body?.quotas) || (!admin && body.project !== project))
    throw Error('Unexpected quota response');
  const rows = (body.quotas as Json[])
    .map(r => quotaRow(r, admin ? r?.project : project, admin))
    .filter(Boolean) as QuotaRow[];
  const impact = (r: QuotaRow) => {
    const statuses = Object.values(r.dimensions).map(d => d.status);
    if (statuses.some(v => v === 'over' || v === 'full')) return 2;
    if (statuses.some(v => v === 'near')) return 1;
    return 0;
  };
  rows.sort(
    (a, b) =>
      impact(b) - impact(a) ||
      a.project.localeCompare(b.project) ||
      a.location.localeCompare(b.location),
  );
  const unique = [
    ...new Map(
      rows.map(r => [JSON.stringify([r.project, r.location]), r]),
    ).values(),
  ];
  return {
    kind: 'quota',
    scope,
    project: admin ? undefined : project,
    ...page(unique, paging, unique.length === body.quotas.length),
    summary: {
      nearOrFull: unique.filter(r => impact(r) > 0).length,
      over: unique.filter(r =>
        Object.values(r.dimensions).some(d => d.status === 'over'),
      ).length,
      missing: unique.filter(
        r =>
          r.freshness === 'missing' ||
          Object.values(r.dimensions).some(d => d.used === null),
      ).length,
      stale: unique.filter(r => r.freshness === 'stale').length,
      unknownFreshness: unique.filter(r => r.freshness === 'unknown').length,
      orphanLocations: unique.filter(r => r.orphanLocation).length,
    },
  };
}

type Identity = {
  ref: string;
  name: string | undefined;
  title: string | undefined;
};

function identity(e: Json, kind: string): Identity | null {
  if (
    String(e?.kind).toLowerCase() !== kind ||
    !nameOK(e.metadata?.name) ||
    !nameOK(e.metadata?.namespace ?? 'default')
  )
    return null;
  const ref = `${kind}:${(
    e.metadata.namespace ?? 'default'
  ).toLowerCase()}/${e.metadata.name.toLowerCase()}`;
  return {
    ref,
    name: txt(e.metadata.name),
    title: txt(e.metadata.title) || txt(e.metadata.name),
  };
}
async function verifiedGroup(client: JsonClient, ref: unknown) {
  if (!refOK(ref, 'group')) throw Error('Invalid group reference');
  const g = identity(
    await client.json(`/api/catalog/entities/by-name/group/${ref.slice(6)}`),
    'group',
  );
  if (!g || g.ref !== ref.toLowerCase()) throw Error('Group unavailable');
  return g;
}

export async function listCatalogIdentities(
  client: JsonClient,
  {
    kind = 'group',
    groupRef,
    query = '',
    ...paging
  }: { kind?: string; groupRef?: string; query?: string } & Paging = {},
) {
  if (
    !['group', 'user'].includes(kind) ||
    (groupRef !== undefined && kind !== 'user')
  )
    throw Error('Invalid directory selection');
  if (groupRef !== undefined) await verifiedGroup(client, groupRef);
  const q = search(query);
  const found = new Map<string, Identity>();
  const cursors = new Set<string>();
  let cursor: string | undefined;
  let exact = true;
  for (let i = 0; i < 10; i++) {
    const b = await client.json(
      '/api/catalog/entities/by-query',
      cursor
        ? { cursor }
        : {
            filter: `kind=${kind}`,
            fields:
              'kind,metadata.name,metadata.namespace,metadata.title,relations',
            limit: 100,
          },
    );
    if (!Array.isArray(b?.items)) throw Error('Unexpected Catalog directory');
    for (const e of b.items) {
      const item = identity(e, kind);
      if (!item) {
        exact = false;
        continue;
      }
      if (groupRef && !Array.isArray(e.relations)) {
        exact = false;
        continue;
      }
      if (
        groupRef &&
        !e.relations.some(
          (r: Json) =>
            r?.type === 'memberOf' &&
            typeof r.targetRef === 'string' &&
            r.targetRef.toLowerCase() === groupRef.toLowerCase(),
        )
      )
        continue;
      if (
        q &&
        ![item.ref, item.name, item.title].some(v =>
          (v as string).toLowerCase().includes(q),
        )
      )
        continue;
      found.set(item.ref, item);
    }
    const next = b.pageInfo?.nextCursor;
    if (!next) break;
    if (typeof next !== 'string' || cursors.has(next) || i === 9) {
      exact = false;
      break;
    }
    cursors.add(next);
    cursor = next;
  }
  return {
    kind: 'directory',
    entityKind: kind,
    groupRef,
    ...page(
      [...found.values()].sort((a, b) => a.ref.localeCompare(b.ref)),
      paging,
      exact,
    ),
  };
}

export async function getMyAccess(client: JsonClient) {
  const id = await client.json('/api/auth/v1/userinfo');
  if (
    !refOK(id?.userEntityRef, 'user') ||
    !Array.isArray(id.ownershipEntityRefs)
  )
    throw Error('Identity unavailable');
  let admin = 'unknown';
  try {
    const c = await client.json('/api/platform-requests/cleanup/status');
    if (typeof c?.enabled === 'boolean' && Array.isArray(c.entries))
      admin = 'yes';
  } catch (caught) {
    const e = caught as Json;
    if (
      e?.status === 403 ||
      /^Backstage returned 403\./.test(String(e?.message))
    )
      admin = 'no';
  }
  return {
    kind: 'access',
    userRef: id.userEntityRef as string,
    groups: [
      ...new Set<string>(
        id.ownershipEntityRefs.filter((v: Json) => refOK(v, 'group')),
      ),
    ].slice(0, 100),
    groupsExact:
      id.ownershipEntityRefs.filter((v: Json) => refOK(v, 'group')).length <=
      100,
    admin,
  };
}

export async function getTeamOverview(
  client: JsonClient,
  { groupRef, scope = 'visible' }: { groupRef?: string; scope?: string } = {},
  { quotaEnabled = true }: { quotaEnabled?: boolean } = {},
) {
  if (!['visible', 'admin'].includes(scope))
    throw Error('Invalid request scope');
  const group = await verifiedGroup(client, groupRef);
  const project = group.ref.startsWith('group:default/')
    ? group.ref.slice(14)
    : null;
  const [requests, resources, quota, members] = await Promise.allSettled([
    listVisibleRequests(client, {
      scope,
      ownerGroup: group.ref,
      maxResults: 1,
    }),
    listVisibleResources(client, { owner: group.ref, maxResults: 1 }),
    quotaEnabled && project
      ? getQuotaSummary(client, { project, maxResults: 20 })
      : Promise.reject(Error('No verified default project mapping')),
    listCatalogIdentities(client, {
      kind: 'user',
      groupRef: group.ref,
      maxResults: 1,
    }),
  ]);
  const count = (
    r: PromiseSettledResult<{ matched: number; countExact: boolean }>,
  ) =>
    r.status === 'fulfilled'
      ? { matched: r.value.matched, countExact: r.value.countExact }
      : null;
  return {
    kind: 'team',
    group,
    scope,
    requests:
      requests.status === 'fulfilled'
        ? {
            ...count(requests),
            counts: requests.value.counts,
            analytics: requests.value.analytics,
          }
        : null,
    resources: count(resources),
    members: count(members),
    // Absent (not null) with quotas off: null means "could not be read".
    ...(quotaEnabled
      ? { quota: quota.status === 'fulfilled' ? quota.value : null }
      : {}),
  };
}
