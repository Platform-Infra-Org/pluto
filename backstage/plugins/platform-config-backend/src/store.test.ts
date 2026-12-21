import {
  mockServices,
  TestDatabaseId,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { ConfigStore } from './store';
import { mongoToRows } from './mongoImport';
import { seedEnterprise, seedNaming } from './testSeed';

jest.setTimeout(60_000);

describe('ConfigStore', () => {
  const databases = TestDatabases.create({ disableDocker: true });

  async function createStore(databaseId: TestDatabaseId) {
    const knex = await databases.init(databaseId);
    return ConfigStore.create(mockServices.database({ knex }));
  }

  it.each(databases.eachSupportedId())(
    'round-trips the tree and naming, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      expect(await store.isEmpty()).toBe(true);

      const { nodes, naming } = mongoToRows(seedEnterprise, seedNaming);
      await store.replaceAll(nodes, naming);
      expect(await store.isEmpty()).toBe(false);

      const rows = await store.loadNodes();
      expect(rows).toHaveLength(7);
      const byName = new Map(rows.map(r => [r.name, r]));
      const root = rows.find(r => r.level === 'root')!;
      expect(root.parentId).toBeNull();
      expect(root.config).toEqual({
        global_timeout_ms: 3000,
        monitoring_provider: 'datadog',
      });
      const island = byName.get('compute-island-a')!;
      expect(byName.get('staging')!.parentId).toBe(island.id);
      expect(byName.get('production')!.parentId).toBe(island.id);
      expect(byName.get('core-infrastructure')!.parentId).toBe(root.id);

      const loadedNaming = await store.loadNaming();
      expect(loadedNaming).toContainEqual({
        level: 'space',
        name: 'tenant-alpha',
        tokens: 'alpha.tenant.com',
      });
    },
  );

  it.each(databases.eachSupportedId())(
    'replaces everything on a second import, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      const { nodes, naming } = mongoToRows(seedEnterprise, seedNaming);
      await store.replaceAll(nodes, naming);
      await store.replaceAll(nodes.slice(0, 2), naming.slice(0, 1));
      expect(await store.loadNodes()).toHaveLength(2);
      expect(await store.loadNaming()).toHaveLength(1);
    },
  );
});
