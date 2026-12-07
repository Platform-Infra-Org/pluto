import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { CleanupTarget, Request } from '@internal/plugin-platform-common';
import { RequestsStore } from './store';
import { createCleanupBatchController } from './cleanupBatch';
import { ResolvedResource } from './provisioning';

jest.setTimeout(60_000);
const databases = TestDatabases.create({ disableDocker: true });
const targets: CleanupTarget[] = [
  {
    resourceName: 'vm1',
    resourceType: 'linux-vm',
    ownerGroup: 'group:default/cloudcore',
    resourceOwnerRefs: [],
    argoSubmit: { workflowTemplate: 'delete-vm' },
  },
  {
    resourceName: 'vm2',
    resourceType: 'linux-vm',
    ownerGroup: 'group:default/cloudcore',
    resourceOwnerRefs: [],
    argoSubmit: { workflowTemplate: 'delete-vm' },
  },
  {
    resourceName: 'vm3-a',
    resourceType: 'dns-a-record',
    ownerGroup: 'group:default/domain',
    resourceOwnerRefs: [],
    argoSubmit: { workflowTemplate: 'delete-dns' },
  },
];
async function setup() {
  const knex = await databases.init('SQLITE_3');
  const store = await RequestsStore.create(mockServices.database({ knex }));
  const pending = await store.create({
    kind: 'DELETE',
    cleanupKey: 'entry/postgres',
    cleanupTargets: targets,
    resourceName: targets.map(t => t.resourceName).join(', '),
    resourceNames: targets.map(t => t.resourceName),
    resourceType: 'cleanup-batch',
    requester: 'cleanup-registry:argo-workflows/cleanup-registry',
    resourceRequester: 'alice',
    resourceOwnerRefs: ['group:default/dba'],
  });
  const resolveResource = jest.fn<Promise<ResolvedResource>, [string]>(
    async name => ({
      data: { resource_id: name },
      entity: {
        spec: {
          type: targets.find(t => t.resourceName === name)!.resourceType,
        },
      },
    }),
  );
  const submitWorkflow = jest.fn<Promise<void>, [Request]>(async r => {
    await store.setWorkflow(r.id, {
      name: `delete-${r.resourceName}`,
      namespace: 'argo',
    });
  });
  const reconcileChild = jest.fn(async (child: Request) => {
    await store.setState(child.id, 'SUCCEEDED');
    return {
      state: 'SUCCEEDED' as const,
      changed: true,
      reason: 'moved-to-succeeded' as const,
    };
  });
  const controller = createCleanupBatchController({
    store,
    resolveResource,
    submitWorkflow,
    reconcileChild,
  });
  const approve = async () => {
    await store.addApproval(pending.id, {
      approver: 'admin',
      decision: 'approve',
      at: new Date().toISOString(),
    });
    await store.requestCleanup(pending.id, 'alice');
    await store.setState(pending.id, 'APPROVED');
    return (await store.get(pending.id))!;
  };
  return {
    store,
    pending,
    resolveResource,
    submitWorkflow,
    reconcileChild,
    controller,
    approve,
  };
}
it('requires approval and leaves discovery as exactly one pending request', async () => {
  const { store, pending, controller, submitWorkflow } = await setup();
  expect(await store.list()).toHaveLength(1);
  await expect(controller.start(pending)).rejects.toThrow('requested');
  expect(submitWorkflow).not.toHaveBeenCalled();
});
it('one approval creates three linked DELETE requests and dispatches the correct per-type workflow', async () => {
  const { store, pending, controller, approve, submitWorkflow } = await setup();
  const approved = await approve();
  await controller.start(approved);
  const parent = (await store.get(pending.id))!;
  expect(parent.cleanupChildren).toHaveLength(3);
  expect(
    submitWorkflow.mock.calls.map(([r]) => [
      r.resourceName,
      r.argoSubmit?.workflowTemplate,
    ]),
  ).toEqual([
    ['vm1', 'delete-vm'],
    ['vm2', 'delete-vm'],
    ['vm3-a', 'delete-dns'],
  ]);
  for (const child of parent.cleanupChildren!) {
    expect(child).toMatchObject({
      parentCleanupId: pending.id,
      state: 'IN_PROGRESS',
      params: {},
      resourceRequester: 'alice',
    });
    expect(child.approvals).toHaveLength(1);
    expect(child.approvals[0].note).toContain(`cleanup #${pending.id}`);
  }
  await controller.start(approved);
  expect(submitWorkflow).toHaveBeenCalledTimes(3);
  expect(await store.list()).toHaveLength(4);
});
it('refuses the whole dispatch when any linked root cannot be resolved', async () => {
  const {
    store,
    pending,
    controller,
    approve,
    submitWorkflow,
    resolveResource,
  } = await setup();
  resolveResource.mockImplementation(async name =>
    name === 'vm3-a'
      ? { data: {}, error: 'data file unreadable' }
      : { data: { resource_id: name } },
  );
  await expect(controller.start(await approve())).rejects.toThrow('vm3-a');
  expect(submitWorkflow).not.toHaveBeenCalled();
  expect((await store.get(pending.id))?.cleanupChildren).toEqual([]);
});
it('waits for every child, then reports failure with the failed root and preserves successful child outcomes', async () => {
  const {
    store,
    pending,
    controller,
    approve,
    submitWorkflow,
    reconcileChild,
  } = await setup();
  submitWorkflow.mockImplementation(async child => {
    if (child.resourceName === 'vm3-a')
      throw new Error('DNS workflow rejected');
    await store.setWorkflow(child.id, {
      name: `delete-${child.resourceName}`,
      namespace: 'argo',
    });
  });
  await controller.start(await approve());
  await store.setState(pending.id, 'IN_PROGRESS');
  reconcileChild.mockImplementation(async child => ({
    state: child.state as 'SUCCEEDED',
    changed: false,
    reason: 'moved-to-in-progress' as 'moved-to-succeeded',
  }));
  expect(
    (await controller.reconcile((await store.get(pending.id))!)).state,
  ).toBe('IN_PROGRESS');
  const children = (await store.get(pending.id))!.cleanupChildren!;
  for (const child of children.filter(r => r.resourceName !== 'vm3-a'))
    await store.setState(child.id, 'SUCCEEDED');
  expect(
    (await controller.reconcile((await store.get(pending.id))!)).state,
  ).toBe('FAILED');
  const final = (await store.get(pending.id))!;
  expect(final.error).toContain('vm3-a');
  expect(
    final.cleanupChildren?.filter(r => r.state === 'SUCCEEDED'),
  ).toHaveLength(2);
});
it('completes the parent only after all three DELETE requests succeed', async () => {
  const { store, pending, controller, approve } = await setup();
  await controller.start(await approve());
  await store.setState(pending.id, 'IN_PROGRESS');
  expect(
    (await controller.reconcile((await store.get(pending.id))!)).state,
  ).toBe('SUCCEEDED');
});

it('keeps a preflight failure failed when rechecked instead of inventing running child executions', async () => {
  const { store, pending, controller, resolveResource, approve } =
    await setup();
  resolveResource.mockResolvedValue({ data: {}, error: 'Git unavailable' });
  await expect(controller.start(await approve())).rejects.toThrow(
    'Git unavailable',
  );
  await store.setState(pending.id, 'FAILED');
  await store.setWorkflow(pending.id, { error: 'Git unavailable' });
  expect(
    (await controller.reconcile((await store.get(pending.id))!)).state,
  ).toBe('FAILED');
  expect((await store.get(pending.id))?.error).toBe('Git unavailable');
});

it('dispatches every partial root snapshot without requiring catalog entities', async () => {
  const { store, controller, resolveResource, submitWorkflow } = await setup();
  const snapshots = targets.map(target => ({
    ...target,
    requestJson: {
      resource_id: target.resourceName,
      configured: false,
      children: { resource_id: target.resourceName },
    },
  }));
  const row = await store.create({
    kind: 'DELETE',
    cleanupKey: 'canonical/partial',
    cleanupPayloadHash: 'fingerprint',
    cleanupOrigin: { workflowName: 'failed-postgres' },
    cleanupTargets: snapshots,
    resourceName: 'vm1, vm2, vm3-a',
    resourceNames: snapshots.map(target => target.resourceName),
    resourceType: 'cleanup-batch',
    requester: 'importer',
  });
  await store.requestCleanup(row.id, 'project-member');
  await store.addApproval(row.id, {
    approver: 'admin',
    decision: 'approve',
    at: new Date().toISOString(),
  });
  await store.setState(row.id, 'APPROVED');
  resolveResource.mockRejectedValue(new Error('Catalog missing'));
  await controller.start((await store.get(row.id))!);
  expect(resolveResource).not.toHaveBeenCalled();
  expect(submitWorkflow.mock.calls.map(([child]) => child.params)).toEqual(
    snapshots.map(target => target.requestJson),
  );
  expect(
    (await store.get(row.id))?.cleanupChildren?.every(
      child => child.cleanupPayloadHash === 'fingerprint',
    ),
  ).toBe(true);
});
