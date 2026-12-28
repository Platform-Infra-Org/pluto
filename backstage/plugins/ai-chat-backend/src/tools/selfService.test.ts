import type { JsonClient } from './backstageClient';
import {
  listMyRequests,
  reasonOf,
  getMyRequestStatus,
  listActionableRequests,
  listVisibleResources,
  listMyResources,
  getResourceSummary,
} from './selfService';

const reqs = [
  {
    id: 3,
    kind: 'CREATE',
    resourceType: 'bucket',
    resourceName: 'mine',
    resultRef: 'resource:default/mine',
    state: 'SUCCEEDED',
    createdAt: '2026-11-20T12:00:00Z',
    workflowPhase: 'Succeeded',
    params: { secret: 'DO_NOT_LEAK' },
    secretEnc: 'DO_NOT_LEAK',
    error: 'Bearer DO_NOT_LEAK',
  },
  {
    id: 4,
    kind: 'CREATE',
    resourceType: 'database',
    resourceName: 'faildb',
    state: 'FAILED',
    error: 'Connection refused to password=DO_NOT_LEAK',
    createdAt: '2026-11-21T12:00:00Z',
  },
  {
    id: 5,
    kind: 'DELETE',
    resourceType: 'bucket',
    resourceName: 'other',
    state: 'PENDING_APPROVAL',
    createdAt: '2026-11-22T12:00:00Z',
  },
];
const inventory = {
  items: [
    {
      kind: 'Resource',
      metadata: {
        name: 'mine',
        namespace: 'default',
        annotations: {
          'platform.io/resource-type': 'bucket',
          secret: 'DO_NOT_LEAK',
        },
      },
      spec: {
        owner: 'group:default/team',
        type: 'storage',
        secret: 'DO_NOT_LEAK',
      },
    },
    {
      kind: 'Resource',
      metadata: { name: 'unrelated', namespace: 'default' },
      spec: { owner: 'group:default/other', type: 'database' },
    },
  ],
  pageInfo: {},
};
const calls: { path: string; params?: Record<string, unknown> }[] = [];
const client: JsonClient = {
  async json(path, params) {
    calls.push({ path, params });
    if (path === '/api/platform-requests/requests') {
      if (params?.mine === 1) return reqs;
      if (params?.scope === 'actionable') return [reqs[2]];
      throw new Error('MUST scope request reads');
    }
    if (path === '/api/catalog/entities/by-query') return inventory;
    if (path === '/api/catalog/entities/by-name/resource/default/mine')
      return inventory.items[0];
    throw new Error(`Unknown endpoint ${path}`);
  },
};

test('my requests are scoped to mine=1 and never return raw secrets or params', async () => {
  calls.length = 0;
  const result = await listMyRequests(client, { maxResults: 20 });
  expect(result.requests.length).toBe(3);
  expect(calls.map(x => x.params)).toStrictEqual([{ mine: 1 }]);
  expect(JSON.stringify(result)).not.toContain('DO_NOT_LEAK');
  expect(JSON.stringify(result)).not.toContain('params');
});
test('status returns broad failure category but not untrusted failure text', async () => {
  const result = await getMyRequestStatus(client, 4);
  expect(result.request.failureCategory).toBe('CONNECTIVITY');
  expect(JSON.stringify(result)).not.toContain('DO_NOT_LEAK');
  expect(result.request.outcome).toBe('unsuccessful');
});
test('status lookups cannot call insecure request-by-id endpoint', async () => {
  calls.length = 0;
  await expect(getMyRequestStatus(client, 999)).rejects.toThrow(
    /not found among your own/,
  );
  expect(calls.length).toBe(1);
  expect(calls[0].path).toBe('/api/platform-requests/requests');
});
test('approvals only use authorized scope=actionable and have no action methods', async () => {
  const result = await listActionableRequests(client, { maxResults: 5 });
  expect(result.requests[0].state).toBe('PENDING_APPROVAL');
  expect(calls.at(-1)?.params?.scope).toBe('actionable');
});
test('visible inventory is Catalog-filtered, not guessed from task history', async () => {
  const result = await listVisibleResources(client, {
    query: 'mine',
    maxResults: 5,
  });
  expect(result.resources.length).toBe(1);
  expect(result.resources[0].ref).toBe('resource:default/mine');
  expect(JSON.stringify(result)).not.toContain('DO_NOT_LEAK');
});
test('created inventory requires both successful CREATE request and current Catalog match', async () => {
  const result = await listMyResources(client, { maxResults: 5 });
  expect(result.resources.length).toBe(1);
  expect(result.resources[0].linkedRequestId).toBe(3);
  expect(result.resources[0].linkage).toBe('request_result_ref');
  expect(result.resources[0].name).toBe('mine');
});
test('direct resource summary uses fixed resource path and strips all spec and annotations secrets', async () => {
  const data = await getResourceSummary(client, 'resource:default/mine');
  expect(data.resource.owner).toBe('group:default/team');
  expect(JSON.stringify(data)).not.toContain('DO_NOT_LEAK');
  await expect(
    getResourceSummary(client, 'resource:../../secret'),
  ).rejects.toThrow(/Expected resource/);
});
test('my resources do not claim deleted/nonexistent resources are present', async () => {
  const empty: JsonClient = {
    json: async path =>
      path.includes('/requests') ? reqs : { items: [], pageInfo: {} },
  };
  const data = await listMyResources(empty, {});
  expect(data.resources.length).toBe(0);
});
test('catalog page cursor loops are bounded and report truncation', async () => {
  let count = 0;
  const paged: JsonClient = {
    json: async () => {
      count++;
      return { ...inventory, pageInfo: { nextCursor: 'same' } };
    },
  };
  const data = await listVisibleResources(paged, {});
  expect(data.truncated).toBe(true);
  expect(count).toBeLessThanOrEqual(3);
});
test('an empty filtered page still says how many there are in all', async () => {
  const result = await listMyRequests(client, { states: ['EXPIRED'] });
  expect(result.requests.length).toBe(0);
  expect(result.totalBeforeFilters).toBe(3);
});

describe('unusual platform states (mocked)', () => {
  const at = '2026-12-01T10:00:00.000Z';
  const odd = [
    {
      id: 1,
      kind: 'CREATE',
      state: 'SOMETHING_NEW',
      createdAt: at,
      updatedAt: at,
    },
    { id: 2, kind: 'CREATE', state: 'FAILED' },
    {
      id: 3,
      kind: 'CREATE',
      state: 'FAILED',
      createdAt: at,
      updatedAt: at,
      resourceName: 'x'.repeat(300),
    },
    ...Array.from({ length: 497 }, (_, i) => ({
      id: 10 + i,
      kind: 'CREATE',
      state: 'PENDING_APPROVAL',
      createdAt: at,
      updatedAt: at,
    })),
  ];
  const oddClient: JsonClient = { json: async () => odd };
  it('counts every state, an unknown one included, and pages a big list', async () => {
    const r: any = await listMyRequests(oddClient, { maxResults: 20 });
    expect(r.requests.length).toBe(20);
    expect(r.totalBeforeFilters).toBe(500);
    expect(JSON.stringify(r)).not.toContain('x'.repeat(300));
  });
  it('reads a request with missing metadata', async () => {
    const r: any = await getMyRequestStatus(oddClient, 2);
    expect(r.request.state).toBe('FAILED');
  });
});

test.each([
  [
    'timed out waiting for the condition: failed to put file: Get "http://minio:9000/b": dial tcp 10.0.0.1:9000: connect: connection refused',
    'CONNECTIVITY',
  ],
  ['connection timed out', 'TIMEOUT'],
  ['context deadline exceeded', 'TIMEOUT'],
])('names the cause over the wait it led to: %s', (raw, category) => {
  expect(reasonOf(raw)).toBe(category);
});
