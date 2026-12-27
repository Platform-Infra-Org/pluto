import { createCleanupBatchController } from './cleanupBatch';
import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { Entity } from '@backstage/catalog-model';
import { RequestsStore } from './store';
import {
  createCleanupRegistrySync,
  createConfigMapReader,
  parentResourceId,
  cleanupRootIds,
} from './cleanupRegistry';

jest.setTimeout(60_000);
const databases = TestDatabases.create({ disableDocker: true });
const entity: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: 'parent-vm' },
  spec: { type: 'linux-vm', owner: 'cloudcore' },
  relations: [{ type: 'ownedBy', targetRef: 'group:default/cloudcore' }],
};

async function setup(
  data: Record<string, string> = {
    parent: JSON.stringify({
      resource_id: 'parent-vm',
      children: [{ resource_id: 'child-disk' }],
    }),
  },
) {
  const knex = await databases.init('SQLITE_3');
  const store = await RequestsStore.create(mockServices.database({ knex }));
  const read = jest.fn(async () => data);
  const getEntityByRef = jest.fn(async (ref: string) => {
    if (ref === 'group:default/payments')
      return {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Group',
        metadata: { name: 'payments' },
      };
    return ref === 'resource:default/parent-vm' ? entity : undefined;
  });
  const verbConfigResolver = jest.fn(async () => ({
    argoSubmit: {
      workflowTemplate: 'mass-delete',
      parameters: { resources: '<< resourcesJson >>' },
    },
  }));
  const onCreated = jest.fn(async () => {});
  const originResolver = jest.fn(async (name: string) => ({
    workflowName: name,
    namespace: 'argo',
    requestId: 50,
    resourceType: 'postgres',
    resourceOwnerRefs: ['group:default/payments'],
  }));
  const provenanceResolver = jest.fn<
    Promise<{ sourceRequestId?: number; resourceRequester?: string }>,
    []
  >(async () => ({ sourceRequestId: 42, resourceRequester: 'alice' }));
  const logger = mockServices.logger.mock();
  const auth = mockServices.auth();
  const sync = createCleanupRegistrySync({
    config: {
      namespace: 'argo-workflows',
      configMap: 'cleanup-registry',
      resourceIdPath: 'resource_id',
    },
    source: 'test-cluster/argo-workflows/cleanup-registry',
    read,
    catalog: { getEntityByRef } as unknown as CatalogService,
    auth,
    logger,
    catalogNamespace: 'default',
    store,
    ownerResolver: async () => 'group:default/vm-service',
    verbConfigResolver,
    provenanceResolver,
    onCreated,
    originResolver,
  });
  return {
    sync,
    logger,
    auth,
    store,
    read,
    getEntityByRef,
    verbConfigResolver,
    onCreated,
    provenanceResolver,
    originResolver,
  };
}

describe('parentResourceId', () => {
  it.each([
    JSON.stringify({
      resource_id: 'parent-vm',
      child: { resource_id: 'child-disk' },
    }),
    JSON.stringify({ 'state-json': { resource_id: 'parent-vm' } }),
    JSON.stringify({
      'state-json': JSON.stringify({ resource_id: 'parent-vm' }),
    }),
  ])('extracts only the explicitly located parent', raw => {
    expect(parentResourceId(raw)).toBe('parent-vm');
  });
  it('supports a configured nested parent path', () => {
    expect(
      parentResourceId(
        '{"state-json":{"parent":{"resource_id":"parent-vm"}}}',
        'parent.resource_id',
      ),
    ).toBe('parent-vm');
  });
  it.each([
    '{}',
    '{"children":{"nested":{"resource_id":"child"}}}',
    '{"resource_id":42}',
    '{"resource_id":"resource:default/x"}',
    '[]',
    'bad-json',
  ])('refuses ambiguous or invalid parent identity %s', raw =>
    expect(() => parentResourceId(raw)).toThrow(),
  );
});

describe('cleanup registry synchronization', () => {
  it('shows the last scan to every replica, not only the one that ran it', async () => {
    const { sync, store } = await setup();
    await sync.sync();
    // Another replica: same database, never ran the scheduled scan.
    const other = createCleanupRegistrySync({
      config: {
        namespace: 'argo-workflows',
        configMap: 'cleanup-registry',
        resourceIdPath: 'resource_id',
      },
      source: 'x',
      read: async () => ({}),
      catalog: {} as CatalogService,
      auth: mockServices.auth(),
      logger: mockServices.logger.mock(),
      catalogNamespace: 'default',
      store,
      ownerResolver: async () => undefined,
      verbConfigResolver: async () => undefined,
      provenanceResolver: async () => ({}),
    });
    expect(other.status().entries).toHaveLength(0);
    const shared = await other.sharedStatus();
    expect(shared.lastSync).toBeDefined();
    expect(shared.entries).toEqual(sync.status().entries);
  });

  it('links CREATE history that becomes available after first discovery, without duplicating the request', async () => {
    const { sync, store, provenanceResolver, onCreated } = await setup();
    provenanceResolver.mockResolvedValueOnce({});
    await sync.sync();
    const [before] = await store.list();
    expect(before.resourceRequester).toBeUndefined();
    await sync.sync();
    const [after] = await store.list();
    expect(after.id).toBe(before.id);
    expect(after.resourceRequester).toBe('alice');
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it('creates one pending cleanup approval with no child requests or payload forwarded', async () => {
    const { sync, store, onCreated } = await setup();
    await sync.sync();
    const rows = await store.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'DELETE',
      state: 'PENDING_APPROVAL',
      resourceName: 'parent-vm',
      resourceType: 'cleanup-batch',
      cleanupTargets: [
        expect.objectContaining({
          resourceName: 'parent-vm',
          resourceType: 'linux-vm',
          argoSubmit: {
            workflowTemplate: 'mass-delete',
            parameters: { resources: '<< resourcesJson >>' },
          },
        }),
      ],
      ownerGroup: 'group:default/vm-service',
      resourceOwnerRefs: expect.arrayContaining(['group:default/cloudcore']),
      resourceRequester: 'alice',
      sourceRequestId: 42,
      params: {},
    });
    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(sync.status().entries[0]).toMatchObject({
      key: 'parent',
      status: 'pending',
      requestId: rows[0].id,
    });
  });
  it('deduplicates repeated and overlapping scans, including after a terminal decision', async () => {
    const { sync, store, onCreated } = await setup();
    await Promise.all([sync.sync(), sync.sync()]);
    await sync.sync();
    const [row] = await store.list();
    await store.setState(row.id, 'REJECTED');
    await sync.sync();
    expect(await store.list()).toHaveLength(1);
    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(sync.status().entries[0].status).toBe('tracked');
  });
  it('does not create another DELETE for a duplicate parent entry', async () => {
    const { sync, store } = await setup({
      a: '{"resource_id":"parent-vm"}',
      b: '{"resource_id":"parent-vm"}',
    });
    await sync.sync();
    expect(await store.list()).toHaveLength(1);
    expect(sync.status().entries[1]).toMatchObject({
      status: 'blocked',
      reason: expect.stringContaining('already exists'),
    });
  });
  it('keeps valid entries moving while malformed, child-only and missing catalog entries are blocked', async () => {
    const { sync, store } = await setup({
      good: '{"resource_id":"parent-vm"}',
      invalid: '{"password":"SECRET",',
      missing: '{"resource_id":"unknown"}',
      child: '{"child":{"resource_id":"parent-vm"}}',
    });
    await sync.sync();
    expect(await store.list()).toHaveLength(1);
    expect(
      sync.status().entries.filter(e => e.status === 'blocked'),
    ).toHaveLength(3);
    expect(JSON.stringify(sync.status())).not.toContain('SECRET');
  });
  it('blocks entries without an explicit DELETE mapping', async () => {
    const { sync, store, verbConfigResolver } = await setup();
    verbConfigResolver.mockResolvedValue(undefined as any);
    await sync.sync();
    expect(await store.list()).toHaveLength(0);
    expect(sync.status().entries[0].reason).toContain('verb-delete');
  });
  it('preserves pending requests during ConfigMap removal or a Kubernetes outage', async () => {
    const { sync, store, read } = await setup();
    await sync.sync();
    read.mockResolvedValue({});
    await sync.sync();
    expect(await store.list()).toHaveLength(1);
    read.mockRejectedValue(new Error('SECRET RESPONSE'));
    await sync.sync();
    expect(sync.status().error).toContain('Cannot read');
    expect(JSON.stringify(sync.status())).not.toContain('SECRET');
    expect((await store.list())[0].state).toBe('PENDING_APPROVAL');
  });
});

it('extracts exactly the two roots in the failed Postgres example, skipping the VM DNS children', () => {
  expect(
    cleanupRootIds(
      JSON.stringify({
        'linux-vm': {
          children: {
            a_record: { children: 'NONE', resource_id: 'vm1-a' },
            cname: { children: 'NONE', resource_id: 'vm1-cname' },
            resource_id: 'vm1',
          },
        },
        a_record: { children: 'NONE', resource_id: 'vm2-a' },
      }),
    ),
  ).toEqual(['vm1', 'vm2-a']);
});
it('supports two complete VMs and one standalone DNS A root using arrays for repeated types', () => {
  expect(
    cleanupRootIds(
      JSON.stringify({
        'linux-vm': [
          { resource_id: 'vm1', children: { a: { resource_id: 'vm1-a' } } },
          { resource_id: 'vm2' },
        ],
        a_record: { children: 'NONE', resource_id: 'vm3-a' },
      }),
    ),
  ).toEqual(['vm1', 'vm2', 'vm3-a']);
});
it('creates one pending request for mixed roots, with one workflow mapping per catalog type', async () => {
  const { sync, store, getEntityByRef, verbConfigResolver, onCreated } =
    await setup({
      postgres: JSON.stringify({
        'linux-vm': {
          children: {
            resource_id: 'parent-vm',
            a_record: { resource_id: 'nested-a' },
          },
        },
        a_record: { resource_id: 'orphan-a', children: 'NONE' },
      }),
    });
  getEntityByRef.mockImplementation(async ref => {
    if (ref.endsWith('/parent-vm')) return entity;
    if (ref.endsWith('/orphan-a'))
      return {
        ...entity,
        metadata: { name: 'orphan-a' },
        spec: { type: 'dns-a-record', owner: 'group:default/domain' },
        relations: [{ type: 'ownedBy', targetRef: 'group:default/domain' }],
      };
    return undefined;
  });
  verbConfigResolver.mockImplementation(async (type?: string) => ({
    argoSubmit: {
      workflowTemplate: type === 'dns-a-record' ? 'delete-dns' : 'delete-vm',
      parameters: { resources: '<< resourcesJson >>' },
    },
  }));
  await sync.sync();
  const rows = await store.list();
  expect(rows).toHaveLength(1);
  expect(rows[0].state).toBe('PENDING_APPROVAL');
  expect(rows[0].resourceNames).toEqual(['parent-vm', 'orphan-a']);
  expect(
    rows[0].cleanupTargets?.map(target => [
      target.resourceName,
      target.argoSubmit.workflowTemplate,
    ]),
  ).toEqual([
    ['parent-vm', 'delete-vm'],
    ['orphan-a', 'delete-dns'],
  ]);
  expect(rows[0].cleanupChildren).toEqual([]);
  expect(onCreated).toHaveBeenCalledTimes(1);
  await sync.sync();
  expect(await store.list()).toHaveLength(1);
});

it('refreshes pending project ownership without changing the approved target configuration', async () => {
  const { sync, store, getEntityByRef } = await setup();
  await sync.sync();
  const [before] = await store.list();
  getEntityByRef.mockResolvedValue({
    ...entity,
    spec: { type: 'linux-vm', owner: 'group:default/payments' },
    relations: [{ type: 'ownedBy', targetRef: 'group:default/payments' }],
  });
  await sync.sync();
  const after = (await store.get(before.id))!;
  expect(after.cleanupTargets?.[0].resourceOwnerRefs).toEqual([
    'group:default/payments',
  ]);
  expect(after.cleanupTargets?.[0].argoSubmit).toEqual(
    before.cleanupTargets?.[0].argoSubmit,
  );
  expect(
    (await store.list({ ownerGroups: ['group:default/payments'] })).map(
      row => row.id,
    ),
  ).toContain(before.id);
  expect(
    await store.list({ ownerGroups: ['group:default/cloudcore'] }),
  ).toEqual([]);
});
it('missing or invalid CREATE history cannot block project-owned cleanup', async () => {
  const { sync, store, provenanceResolver } = await setup();
  provenanceResolver.mockRejectedValue(
    new Error('Source Postgres CREATE failed'),
  );
  await sync.sync();
  const [row] = await store.list();
  expect(row.state).toBe('PENDING_APPROVAL');
  expect(row.resourceRequester).toBeUndefined();
  expect(row.cleanupTargets?.[0].resourceOwnerRefs).toEqual([
    'group:default/cloudcore',
  ]);
});

it('captures canonical registry payloads for uncataloged partial resources and links the failed origin', async () => {
  const vm = {
    children: {
      resource_id: 'partial-vm',
      a_record: { resource_id: 'nested-a' },
    },
    configured: false,
  };
  const dns = { resource_id: 'partial-a', children: 'NONE' };
  const { sync, store, originResolver } = await setup({
    failure: JSON.stringify({
      $: 'create-postgres-abc',
      owner: 'group:default/payments',
      'request-json': { 'linux-vm': vm, 'dns-a-record': dns },
    }),
  });
  await sync.sync();
  const [row] = await store.list();
  expect(row.cleanupOrigin).toMatchObject({
    workflowName: 'create-postgres-abc',
    requestId: 50,
  });
  expect(row.cleanupRegistryEntry).toBe('failure');
  expect(row.cleanupPayloadHash).toHaveLength(64);
  expect(row.cleanupTargets?.map(target => target.requestJson)).toEqual([
    vm,
    dns,
  ]);
  expect(
    row.cleanupTargets?.every(target =>
      target.resourceOwnerRefs.includes('group:default/payments'),
    ),
  ).toBe(true);
  expect(row.cleanupTargets?.[0].argoSubmit).toMatchObject({
    forwardParams: false,
    parameters: { 'request-json': '<< requestJson >>' },
  });
  expect(originResolver).toHaveBeenCalledWith('create-postgres-abc');
  expect(
    await store.list({ ownerGroups: ['group:default/payments'] }),
  ).toHaveLength(1);
  await sync.verify(row);
  await sync.sync();
  expect(await store.list()).toHaveLength(1);
});
it('never rewrites captured payloads and blocks verification after edits or removal', async () => {
  const { sync, store, read } = await setup({
    failure: JSON.stringify({
      $: 'create-postgres-abc',
      owner: 'group:default/payments',
      'request-json': { vm: { resource_id: 'partial-vm', cpu: 2 } },
    }),
  });
  await sync.sync();
  const [row] = await store.list();
  read.mockResolvedValue({
    failure: JSON.stringify({
      $: 'create-postgres-abc',
      owner: 'group:default/payments',
      'request-json': { vm: { resource_id: 'partial-vm', cpu: 8 } },
    }),
  });
  await expect(sync.verify(row)).rejects.toThrow('changed');
  await sync.sync();
  expect(sync.status().entries[0].status).toBe('blocked');
  expect((await store.get(row.id))?.cleanupTargets?.[0].requestJson?.cpu).toBe(
    2,
  );
  expect(await store.list()).toHaveLength(1);
  read.mockResolvedValue({});
  await expect(sync.verify(row)).rejects.toThrow('no longer present');
});
it('unknown origins use validated envelope ownership independently of fields inside the DELETE payload', async () => {
  const { sync, store, originResolver } = await setup({
    failure: JSON.stringify({
      $: 'unknown-origin',
      owner: 'group:default/payments',
      'request-json': {
        vm: { owner: 'group:default/payments', resource_id: 'partial-vm' },
      },
    }),
  });
  originResolver.mockResolvedValue({
    workflowName: 'unknown-origin',
    namespace: 'argo',
    requestId: undefined as any,
    resourceType: '',
    resourceOwnerRefs: [],
  });
  await sync.sync();
  const [row] = await store.list();
  expect(row.cleanupTargets?.[0].resourceOwnerRefs).toEqual([]);
  expect(row.cleanupRequestGroup).toBe('group:default/payments');
});

it('blocks missing ownership metadata for new canonical entries', async () => {
  const { sync, store } = await setup({
    failure: JSON.stringify({
      $: 'create-vm',
      'request-json': { vm: { resource_id: 'partial' } },
    }),
  });
  await sync.sync();
  expect(await store.list()).toHaveLength(0);
  expect(sync.status().entries[0]).toMatchObject({ status: 'blocked' });
});
it('blocks declared groups that conflict with known resource ownership', async () => {
  const { sync, store } = await setup({
    failure: JSON.stringify({
      $: 'create-vm',
      owner: 'payments',
      'request-json': { vm: { resource_id: 'parent-vm' } },
    }),
  });
  await sync.sync();
  expect(await store.list()).toHaveLength(0);
  expect(sync.status().entries[0]).toMatchObject({ status: 'blocked' });
});

describe('cleanup Kubernetes configuration', () => {
  const env = process.env;
  afterEach(() => {
    process.env = env;
  });

  it('ignores a stale kubeconfig and local context inside a pod', () => {
    process.env = {
      ...env,
      KUBERNETES_SERVICE_HOST: '172.30.0.2',
      KUBERNETES_SERVICE_PORT: '443',
      KUBECONFIG: '/missing/config',
    };
    const reader = createConfigMapReader({
      namespace: 'argo',
      configMap: 'registry',
      context: 'dead',
      resourceIdPath: 'resource_id',
    });
    expect(reader.source).toBe('https://172.30.0.2:443/argo/registry');
  });

  it('uses the configured kubeconfig outside a pod', () => {
    process.env = { ...env, KUBECONFIG: '/missing/local-config' };
    delete process.env.KUBERNETES_SERVICE_HOST;
    expect(() =>
      createConfigMapReader({
        namespace: 'argo',
        configMap: 'registry',
        resourceIdPath: 'resource_id',
      }),
    ).toThrow('local-config');
  });
});

it.each([
  [403, { httpStatus: 403 }],
  ['ECONNREFUSED', { errorCode: 'ECONNREFUSED' }],
] as const)(
  'logs ConfigMap failure %s without payloads',
  async (code, fields) => {
    const { sync, read, logger } = await setup();
    read.mockRejectedValueOnce({
      code,
      body: 'sensitive',
      message: 'sensitive',
    });
    await sync.sync();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Cannot read cleanup registry ConfigMap'),
      expect.objectContaining({
        ...fields,
        namespace: 'argo-workflows',
        configMap: 'cleanup-registry',
      }),
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('sensitive');
  },
);

it('distinguishes Backstage credential failures', async () => {
  const { sync, auth } = await setup();
  jest
    .spyOn(auth, 'getOwnServiceCredentials')
    .mockRejectedValueOnce(new Error('sensitive'));
  await sync.sync();
  expect(sync.status().error).toContain('Backstage service credentials');
});

describe('state-json DELETE workflows', () => {
  it('dispatches a single snapshot for an unregistered entry without Git or a CREATE', async () => {
    const state = {
      $: 'delete-stack',
      partial: [{ disk: 'disk-01' }, { vm: null }],
    };
    const data = {
      'failed-stack': JSON.stringify({
        'state-json': state,
        owner: 'untrusted',
        'request-json': { ignored: true },
      }),
    };
    const { sync, store, originResolver, verbConfigResolver } = await setup(
      data,
    );
    verbConfigResolver.mockResolvedValue(undefined as any);
    await sync.sync();
    await sync.sync();
    const rows = await store.list();
    expect(rows).toHaveLength(1);
    const [parent] = rows;
    expect(parent.resourceName).toBe('failed-stack');
    expect(parent.resourceOwnerRefs).toEqual([]);
    expect(parent.cleanupRequestGroup).toBeUndefined();
    expect(parent.cleanupTargets).toHaveLength(1);
    expect(originResolver).not.toHaveBeenCalled();
    expect(verbConfigResolver).toHaveBeenCalledWith('delete-stack', 'DELETE');
    data['failed-stack'] = JSON.stringify({
      'state-json': JSON.stringify(state),
    });
    await sync.verify(parent);
    await store.requestCleanup(parent.id, 'admin');
    await store.addApproval(parent.id, {
      approver: 'admin',
      decision: 'approve',
      at: new Date().toISOString(),
    });
    await store.setState(parent.id, 'APPROVED');
    const submitWorkflow = jest.fn();
    const resolveResource = jest.fn();
    const controller = createCleanupBatchController({
      store,
      submitWorkflow,
      resolveResource,
      reconcileChild: jest.fn(),
    });
    await controller.start((await store.get(parent.id))!);
    expect(resolveResource).not.toHaveBeenCalled();
    expect(submitWorkflow).toHaveBeenCalledTimes(1);
    expect(submitWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({
        resourceName: 'failed-stack',
        params: {},
        requester: 'admin',
        argoSubmit: {
          workflowTemplate: 'delete-stack',
          forwardParams: false,
          parameters: { 'request-json': '<< requestJson >>' },
        },
      }),
      state,
    );
  });

  it('keeps the entry name and uses the registered type’s regular DELETE mapping', async () => {
    const state = { $: 'delete-custom', resource_id: 'parent-vm' };
    const data = { attempt: JSON.stringify({ 'state-json': state }) };
    const { sync, store } = await setup(data);
    await sync.sync();
    const [request] = await store.list();
    expect(request.resourceName).toBe('attempt');
    expect(request.cleanupTargets?.[0]).toMatchObject({
      resourceName: 'parent-vm',
      resourceOwnerRefs: ['group:default/cloudcore'],
      ownerGroup: 'group:default/vm-service',
      argoSubmit: {
        workflowTemplate: 'mass-delete',
        parameters: { resources: '<< resourcesJson >>' },
      },
    });
    data.attempt = JSON.stringify({
      'state-json': { ...state, $: 'delete-other' },
    });
    await expect(sync.verify(request)).rejects.toThrow('changed');
    await sync.sync();
    expect(sync.status().entries[0].status).toBe('blocked');
  });

  it('keeps incomplete entries pending while resolving valid workflows in the same scan', async () => {
    const { sync, store, verbConfigResolver } = await setup({
      bad: JSON.stringify({ 'state-json': { $: '../bad' } }),
      missing: JSON.stringify({ 'state-json': {} }),
      blank: JSON.stringify({ 'state-json': { $: ' ' } }),
      wrongType: JSON.stringify({ 'state-json': { $: null } }),
      good: JSON.stringify({ 'state-json': { $: 'postgres' } }),
    });
    await sync.sync();
    const rows = await store.list();
    expect(rows).toHaveLength(5);
    expect(sync.status().error).toBeUndefined();
    expect(
      sync.status().entries.every(entry => entry.status === 'pending'),
    ).toBe(true);
    expect(verbConfigResolver).toHaveBeenCalledTimes(1);
    expect(verbConfigResolver).toHaveBeenCalledWith('postgres', 'DELETE');
    const good = rows.find(row => row.resourceName === 'good')!;
    expect(good.cleanupTargets![0].manualState).toBeUndefined();
    expect(good.cleanupTargets![0].argoSubmit.workflowTemplate).toBe(
      'mass-delete',
    );
    for (const row of rows.filter(item => item.id !== good.id)) {
      const target = row.cleanupTargets![0];
      expect(target.manualState).toBeDefined();
      expect(target.argoSubmit.workflowTemplate).toBeUndefined();
      expect(await store.requestCleanup(row.id, 'admin')).toBe(false);
    }
  });
});

it('blocks cleanup if the DELETE mapping lookup fails instead of guessing a workflow', async () => {
  const { sync, store, verbConfigResolver } = await setup({
    attempt: JSON.stringify({ 'state-json': { $: 'postgres' } }),
  });
  verbConfigResolver.mockRejectedValueOnce(
    new Error('Cannot resolve catalog DELETE configuration'),
  );
  await sync.sync();
  expect(sync.status().entries[0]).toMatchObject({
    status: 'blocked',
    reason: 'Cannot resolve catalog DELETE configuration',
  });
  expect(await store.list()).toHaveLength(0);
});

it('imports every JSON shape without $ and preserves the selection across scans', async () => {
  const states = [
    { resource_id: 'parent-vm' },
    {},
    [1, null],
    false,
    0,
    'partial',
    null,
  ];
  const data = Object.fromEntries(
    states.map((value, i) => [
      `entry-${i}`,
      JSON.stringify({ 'state-json': value }),
    ]),
  );
  const { store, sync, verbConfigResolver } = await setup(data);
  await sync.sync();
  expect(verbConfigResolver).not.toHaveBeenCalled();
  const rows = await store.list();
  expect(rows).toHaveLength(states.length);
  for (const [i, state] of states.entries()) {
    const row = rows.find(r => r.resourceName === `entry-${i}`)!;
    expect(row.state).toBe('PENDING_APPROVAL');
    expect(row.cleanupTargets?.[0].manualState).toEqual({ value: state });
    expect(row.cleanupTargets?.[0].argoSubmit.workflowTemplate).toBeUndefined();
    await sync.verify(row);
  }
  const row = rows[0];
  expect(await store.requestCleanup(row.id, 'admin')).toBe(false);
  expect(await store.requestCleanup(row.id, 'admin', 'delete-stack')).toBe(
    true,
  );
  expect(await store.requestCleanup(row.id, 'admin', 'delete-other')).toBe(
    false,
  );
  await sync.sync();
  expect(
    (await store.get(row.id))?.cleanupTargets?.[0].argoSubmit.workflowTemplate,
  ).toBe('delete-stack');
  data[row.resourceName] = JSON.stringify({ 'state-json': { changed: true } });
  await expect(sync.verify(row)).rejects.toThrow('changed');
});

it('submits the selected manual workflow with the complete state only after approval', async () => {
  const state = [{ partial: true }, null];
  const { sync, store } = await setup({
    attempt: JSON.stringify({ 'state-json': state }),
  });
  await sync.sync();
  const [row] = await store.list();
  const submitWorkflow = jest.fn();
  const resolveResource = jest.fn();
  const controller = createCleanupBatchController({
    store,
    submitWorkflow,
    resolveResource,
    reconcileChild: jest.fn(),
  });
  await store.requestCleanup(row.id, 'admin', 'delete-stack');
  await expect(controller.start((await store.get(row.id))!)).rejects.toThrow(
    'approved',
  );
  expect(submitWorkflow).not.toHaveBeenCalled();
  await store.addApproval(row.id, {
    approver: 'other-admin',
    decision: 'approve',
    at: new Date().toISOString(),
  });
  await store.setState(row.id, 'APPROVED');
  await controller.start((await store.get(row.id))!);
  expect(resolveResource).not.toHaveBeenCalled();
  expect(submitWorkflow).toHaveBeenCalledWith(
    expect.objectContaining({
      requester: 'admin',
      params: {},
      argoSubmit: {
        workflowTemplate: 'delete-stack',
        forwardParams: false,
        parameters: { 'request-json': '<< requestJson >>' },
      },
    }),
    undefined,
    { value: state },
  );
});
