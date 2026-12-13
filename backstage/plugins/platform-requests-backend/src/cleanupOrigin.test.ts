import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { RequestsStore } from './store';
import { createCleanupOriginResolver } from './cleanupOrigin';

const databases = TestDatabases.create({ disableDocker: true });
jest.setTimeout(60_000);
async function setup() {
  const knex = await databases.init('SQLITE_3');
  const store = await RequestsStore.create(mockServices.database({ knex }));
  const source = await store.create({
    kind: 'CREATE',
    resourceType: 'postgres',
    resourceName: 'failed-db',
    requester: 'pat',
    params: { owner: 'payments' },
  });
  await store.setWorkflow(source.id, {
    name: 'create-postgres-abc',
    namespace: 'argo',
  });
  await store.setState(source.id, 'FAILED');
  const getEntityByRef = jest.fn(async (ref: string) =>
    ref === 'group:default/payments'
      ? {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Group',
          metadata: { name: 'payments' },
        }
      : undefined,
  );
  const workflow = jest.fn(async () => ({
    workflowName: 'create-postgres-abc',
    namespace: 'argo',
    uid: 'origin-uid',
    requestId: source.id,
  }));
  const resolve = createCleanupOriginResolver({
    store,
    catalog: { getEntityByRef } as unknown as CatalogService,
    auth: mockServices.auth(),
    namespace: 'argo',
    catalogNamespace: 'default',
    projectOwnerPath: 'owner',
    workflow,
  });
  return { source, store, workflow, resolve, getEntityByRef };
}
it('links failed composite CREATEs and their project ownership, regardless of child resource types', async () => {
  const { source, resolve } = await setup();
  expect(await resolve('create-postgres-abc')).toMatchObject({
    requestId: source.id,
    uid: 'origin-uid',
    resourceType: 'postgres',
    resourceOwnerRefs: ['group:default/payments'],
  });
});
it('uses stored workflow correlation after Argo TTL removes the source workflow', async () => {
  const { source, workflow, resolve } = await setup();
  workflow.mockResolvedValue(undefined as any);
  expect(await resolve('create-postgres-abc')).toMatchObject({
    requestId: source.id,
    resourceOwnerRefs: ['group:default/payments'],
  });
});
it('unknown origins and unverified project groups grant no project access', async () => {
  const { workflow, resolve, getEntityByRef } = await setup();
  workflow.mockResolvedValue(undefined as any);
  expect((await resolve('unknown-origin')).resourceOwnerRefs).toEqual([]);
  getEntityByRef.mockResolvedValue(undefined);
  expect((await resolve('create-postgres-abc')).resourceOwnerRefs).toEqual([]);
});
