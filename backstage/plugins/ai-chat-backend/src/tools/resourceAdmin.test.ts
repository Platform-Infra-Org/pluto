import { BackstageClient } from './backstageClient';
import {
  listVisibleRequests,
  getVisibleRequestStatus,
  listVisibleResources,
  getResourceSummary,
  getMaintenanceStatus,
  getAdminOverview,
} from './selfService';
import { fakeTransport, status } from './testTransport';

const req = (
  id: number,
  state = 'SUCCEEDED',
  more: Record<string, unknown> = {},
) => ({
  id,
  state,
  kind: 'CREATE',
  createdAt: '2026-01-01T00:00:00Z',
  ownerGroup: 'group:default/team-a',
  params: { password: 'LEAK_ME' },
  ...more,
});
const resource = (name: string, owner: string) => ({
  kind: 'Resource',
  metadata: { name, namespace: 'default', annotations: { secret: 'LEAK_ME' } },
  spec: { owner, type: 'database' },
});
function make(initialRole = 'member') {
  let role = initialRole;
  const calls: { path: string; query: Record<string, string> }[] = [];
  const rows = [
    req(1, 'SUCCEEDED', { resultRef: 'resource:default/db-a' }),
    req(2, 'PENDING_APPROVAL'),
    req(3, 'SUCCEEDED', {
      resultRef: 'resource:default/db-a',
      resourceName: 'db-a',
      kind: 'UPDATE',
    }),
    req(4, 'SUCCEEDED', { resourceName: 'db-a', resourceType: 'database' }),
  ];
  const other = req(50, 'FAILED', {
    ownerGroup: 'group:default/team-b',
    error: 'FORBIDDEN LEAK_ME',
  });
  const client = new BackstageClient({
    transport: fakeTransport(url => {
      calls.push({
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
      });
      const admin = role === 'admin';
      if (url.pathname === '/api/platform-requests/cleanup/status')
        return admin
          ? {
              enabled: true,
              entries: [
                { status: 'blocked', key: 'LEAK_ME', reason: 'LEAK_ME' },
                { status: 'tracked' },
              ],
              error: 'LEAK_ME',
            }
          : status(403);
      if (url.pathname === '/api/platform-requests/maintenance')
        return { enabled: false };
      if (url.pathname === '/api/platform-requests/requests')
        return admin ? [...rows, other] : rows;
      if (url.pathname === '/api/auth/v1/userinfo')
        return {
          ownershipEntityRefs: ['group:default/team-a', 'user:default/me'],
        };
      if (url.pathname === '/api/catalog/entities/by-query')
        return {
          items: [
            resource('db-a', 'group:default/team-a'),
            resource('db-b', 'group:default/team-b'),
          ],
          pageInfo: {},
        };
      if (
        url.pathname === '/api/catalog/entities/by-name/resource/default/db-a'
      )
        return resource('db-a', 'group:default/team-a');
      return status(404);
    }),
  });
  return {
    client,
    calls,
    revoke: () => {
      role = 'member';
    },
  };
}
test('admin-only overview and global list use the real admin-only GET before any global collection read', async () => {
  const x = make('admin');
  const o = await getAdminOverview(x.client);
  expect(o.requests.matched).toBe(5);
  expect(o.requests.counts.FAILED).toBe(1);
  expect(o.cleanup.counts).toStrictEqual({
    pending: 0,
    tracked: 1,
    blocked: 1,
  });
  expect(o.cleanup.syncError).toBe(true);
  expect(JSON.stringify(o)).not.toMatch(/LEAK_ME/);
  expect(x.calls[0].path).toBe('/api/platform-requests/cleanup/status');
  const page = await listVisibleRequests(x.client, {
    scope: 'admin',
    state: 'FAILED',
  });
  expect(page.scope).toBe('admin');
  expect(page.requests[0].id).toBe(50);
  x.revoke();
  const before = x.calls.length;
  await expect(getAdminOverview(x.client)).rejects.toThrow(/403|permission/i);
  await expect(
    listVisibleRequests(x.client, { scope: 'admin' }),
  ).rejects.toThrow(/403|permission/i);
  expect(x.calls.slice(before).map(c => c.path)).toStrictEqual([
    '/api/platform-requests/cleanup/status',
    '/api/platform-requests/cleanup/status',
  ]);
});
test('ordinary user cannot use admin tools and sees only collection authorized by Pluto', async () => {
  const x = make();
  await expect(getAdminOverview(x.client)).rejects.toThrow();
  await expect(
    listVisibleRequests(x.client, { scope: 'admin' }),
  ).rejects.toThrow();
  expect(
    x.calls.every(c => c.path === '/api/platform-requests/cleanup/status'),
  ).toBe(true);
  const list = await listVisibleRequests(x.client, {
    olderThanHours: 24,
    ownerGroup: 'group:default/team-a',
  });
  expect(list.scope).toBe('visible');
  expect(list.matched).toBe(4);
  await expect(getVisibleRequestStatus(x.client, 50)).rejects.toThrow(
    /not available/,
  );
  expect((await getVisibleRequestStatus(x.client, 2)).request.id).toBe(2);
  expect(x.calls.every(c => !c.path.includes('/requests/50'))).toBe(true);
  expect((await getMaintenanceStatus(x.client)).enabled).toBe(false);
});
test('owner and query constrain resources; team filter uses current signed-in identity, no widening on error', async () => {
  const x = make();
  const a = await listVisibleResources(x.client, {
    query: 'db',
    myTeams: true,
  });
  expect(a.matched).toBe(1);
  expect(a.resources[0].ref).toBe('resource:default/db-a');
  expect(JSON.stringify(a)).not.toMatch(/LEAK_ME/);
  const b = await listVisibleResources(x.client, {
    query: 'db',
    maxResults: 1,
  });
  expect(b.matched).toBe(2);
  expect(b.nextOffset).toBe(1);
  expect(b.countExact).toBe(true);
  const c = await listVisibleResources(x.client, {
    query: 'db',
    offset: 1,
    maxResults: 1,
  });
  expect(c.resources[0].ref).toBe('resource:default/db-b');
  await expect(
    listVisibleResources(x.client, {
      myTeams: true,
      owner: 'group:default/team-b',
    }),
  ).rejects.toThrow();
});
test('resource linkage is exact successful CREATE resultRef, not name similarity or UPDATE', async () => {
  const x = make();
  const d = await getResourceSummary(x.client, 'resource:default/db-a');
  expect(d.linkageAvailable).toBe(true);
  expect(d.linkedRequests.map(r => r.id)).toStrictEqual([1]);
  expect(JSON.stringify(d)).not.toMatch(/LEAK_ME/);
  expect(d.resource.owner).toBe('group:default/team-a');
});
