import { BackstageClient, type JsonClient } from './backstageClient';
import {
  listQuotaProjects,
  getQuotaSummary,
  listCatalogIdentities,
  getMyAccess,
  getTeamOverview,
} from './platformIntelligence';
import { listVisibleRequests } from './selfService';
import { fakeTransport, status } from './testTransport';

const row = (over: Record<string, unknown> = {}) => ({
  project: 'team-a',
  location: 'private/path',
  label: 'Private location',
  limits: { cpuCores: 10, memoryGib: 0, storageGib: 100 },
  used: {
    cpuCores: 8,
    memoryGib: 1,
    storageGib: null,
    syncedAt: '2026-01-01T00:00:00Z',
  },
  usageStale: true,
  updatedBy: 'PRIVATE_ACTOR',
  ...over,
});
const entity = (
  kind: string,
  name: string,
  relations: { type: string; targetRef: string }[] = [],
) => ({
  kind,
  metadata: {
    name,
    namespace: 'default',
    title: name,
    annotations: { secret: 'PRIVATE_SECRET' },
  },
  relations,
  spec: { profile: { email: 'PRIVATE_EMAIL' } },
});
function fixture(admin = false) {
  const calls: { path: string; qs: Record<string, string> }[] = [];
  let denied = false;
  const members = [
    entity('User', 'visible-user', [
      { type: 'memberOf', targetRef: 'group:default/team-a' },
    ]),
    entity('User', 'other-user', [
      { type: 'memberOf', targetRef: 'group:default/team-b' },
    ]),
  ];
  const group = entity('Group', 'team-a', [
    { type: 'hasMember', targetRef: 'user:default/invisible-user' },
  ]);
  const client = new BackstageClient({
    transport: fakeTransport(url => {
      calls.push({
        path: url.pathname,
        qs: Object.fromEntries(url.searchParams),
      });
      const forbid = () => status(403);
      if (url.pathname === '/api/config/quotas/projects')
        return admin
          ? { 'team-a': 'team-a', 'team-b': 'team-b' }
          : { 'team-a': 'team-a' };
      if (url.pathname === '/api/config/quotas') {
        if (denied) return forbid();
        const project = url.searchParams.get('project');
        if (project === null)
          return admin
            ? {
                quotas: [
                  row({ stale: true }),
                  row({ project: 'team-b', location: 'b' }),
                ],
              }
            : forbid();
        if (project !== 'team-a') return forbid();
        return {
          project,
          quotas: [
            row(),
            row({
              location: 'unsynced',
              used: {
                cpuCores: 0,
                memoryGib: null,
                storageGib: null,
                syncedAt: null,
              },
            }),
          ],
        };
      }
      if (url.pathname === '/api/auth/v1/userinfo')
        return {
          userEntityRef: 'user:default/me',
          ownershipEntityRefs: ['group:default/team-a', 'user:default/me'],
        };
      if (url.pathname === '/api/platform-requests/cleanup/status')
        return admin && !denied ? { enabled: true, entries: [] } : forbid();
      if (url.pathname === '/api/catalog/entities/by-name/group/default/team-a')
        return group;
      if (url.pathname === '/api/catalog/entities/by-query') {
        const filter = url.searchParams.get('filter');
        let items: unknown[] = [
          {
            kind: 'Resource',
            metadata: { name: 'db' },
            spec: { owner: 'group:default/team-a' },
          },
        ];
        if (filter === 'kind=user') items = members;
        else if (filter === 'kind=group') items = [group];
        return {
          items,
          pageInfo: {},
        };
      }
      if (url.pathname === '/api/platform-requests/requests')
        return [
          {
            id: 1,
            state: 'FAILED',
            kind: 'CREATE',
            createdAt: '2026-01-01T00:00:00Z',
            ownerGroup: 'group:default/team-a',
            error: 'timeout PRIVATE_SECRET',
            workflowName: 'wf',
            policy: { mode: 'SINGLE' },
            approvals: [{ decision: 'approve', approver: 'user:default/me' }],
          },
          {
            id: 2,
            state: 'PENDING_APPROVAL',
            kind: 'CREATE',
            createdAt: '2026-01-01T00:00:00Z',
            ownerGroup: 'group:default/team-a',
          },
        ];
      return status(404);
    }),
  });
  return {
    client,
    calls,
    revoke: () => {
      denied = true;
    },
  };
}
test('project quota authorized read: recorded usage, missing, zero, exact limits and 80% threshold', async () => {
  const { client } = fixture();
  expect((await listQuotaProjects(client)).items).toStrictEqual([
    { project: 'team-a' },
  ]);
  const d = await getQuotaSummary(client, { project: 'team-a' });
  expect(d.matched).toBe(2);
  expect(d.items[0].dimensions.cpuCores.percent).toBe(80);
  expect(d.items[0].dimensions.cpuCores.status).toBe('near');
  expect(d.items[0].dimensions.memoryGib.status).toBe('over');
  expect(d.items[0].dimensions.memoryGib.percent).toBe(null);
  expect(d.items[0].freshness).toBe('stale');
  expect(d.items[1].dimensions.cpuCores.used).toBe(null);
  expect(d.items[1].freshness).toBe('missing');
  expect(JSON.stringify(d)).not.toMatch(/PRIVATE_ACTOR/);
  await expect(getQuotaSummary(client, { project: 'team-b' })).rejects.toThrow(
    /403/,
  );
  await expect(getQuotaSummary(client, { scope: 'admin' })).rejects.toThrow(
    /403/,
  );
  await expect(getQuotaSummary(client, { project: '' })).rejects.toThrow(
    /Invalid/,
  );
});
test('global quota uses protected endpoint, never mistakes orphan location for usage staleness, revocation effective', async () => {
  const f = fixture(true);
  const d = await getQuotaSummary(f.client, { scope: 'admin', maxResults: 1 });
  expect(d.matched).toBe(2);
  expect(d.nextOffset).toBe(1);
  expect(d.items[0].orphanLocation).toBe(true);
  expect(d.items[0].freshness).toBe('unknown');
  expect(d.summary.unknownFreshness).toBe(2);
  f.revoke();
  await expect(getQuotaSummary(f.client, { scope: 'admin' })).rejects.toThrow(
    /403/,
  );
});
test('directory membership uses visible user entities only; no hidden hasMember references or profiles', async () => {
  const f = fixture();
  const d = await listCatalogIdentities(f.client, {
    kind: 'user',
    groupRef: 'group:default/team-a',
  });
  expect(d.matched).toBe(1);
  expect(d.items[0].ref).toBe('user:default/visible-user');
  expect(JSON.stringify(d)).not.toMatch(/invisible-user|other-user|PRIVATE_/);
  await expect(
    listCatalogIdentities(f.client, {
      kind: 'user',
      groupRef: 'group:default/team-b',
    }),
  ).rejects.toThrow();
  await expect(
    listCatalogIdentities(f.client, {
      kind: 'user',
      groupRef: 'group:default/..',
    }),
  ).rejects.toThrow();
});
test('access rechecks current user/admin and uses 403 only as a denied probe', async () => {
  const f = fixture(true);
  expect((await getMyAccess(f.client)).admin).toBe('yes');
  f.revoke();
  expect((await getMyAccess(f.client)).admin).toBe('no');
  const unknown: JsonClient = {
    json: async path => {
      if (path.includes('userinfo'))
        return { userEntityRef: 'user:default/me', ownershipEntityRefs: [] };
      throw Error('503');
    },
  };
  expect((await getMyAccess(unknown)).admin).toBe('unknown');
});
test('team report combines independent sources and marks quota or admin denial unavailable', async () => {
  const f = fixture();
  const on = { quotaEnabled: true };
  const t = await getTeamOverview(
    f.client,
    { groupRef: 'group:default/team-a' },
    on,
  );
  expect(t.members?.matched).toBe(1);
  expect(t.resources?.matched).toBe(1);
  expect(t.requests?.matched).toBe(2);
  expect(t.quota?.matched).toBe(2);
  f.revoke();
  const partial = await getTeamOverview(
    f.client,
    { groupRef: 'group:default/team-a', scope: 'admin' },
    on,
  );
  expect(partial.quota).toBe(null);
  expect(partial.requests).toBe(null);
  expect(partial.resources?.matched).toBe(1);
});
test('analytics count all filtered rows BEFORE paging and count historical age from creation', async () => {
  const d = await listVisibleRequests(fixture().client, { maxResults: 1 });
  expect(d.requests.length).toBe(1);
  expect(d.analytics.byKind.CREATE).toBe(2);
  expect(d.analytics.ownerGroups[0].group).toBe('group:default/team-a');
  expect(d.analytics.ownerGroups[0].total).toBe(2);
  expect(d.analytics.failedWithWorkflow).toBe(1);
  expect(d.analytics.failedFullyApproved).toBe(1);
  expect(d.analytics.failureCategories.TIMEOUT).toBe(1);
  expect(d.analytics.oldestPendingHours).toBeGreaterThan(24);
});
