import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { ConfigStore } from './store';
import { importOnce } from './importOnce';
import { resolvePackagePath } from '@backstage/backend-plugin-api';
import { seedDir as dir } from './testSeed';

jest.setTimeout(60_000);

describe('importOnce', () => {
  const databases = TestDatabases.create({ disableDocker: true });

  async function store() {
    const knex = await databases.init('SQLITE_3');
    return ConfigStore.create(mockServices.database({ knex }));
  }

  it.each(databases.eachSupportedId())(
    'imports once when two replicas start together, %p',
    async id => {
      const knex = await databases.init(id);
      const a = await ConfigStore.create(mockServices.database({ knex }));
      const b = await ConfigStore.create(mockServices.database({ knex }));
      const results = await Promise.all([
        importOnce(a, dir),
        importOnce(b, dir),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await a.loadNodes()).toHaveLength(7);
    },
  );

  it('imports the export files into empty tables', async () => {
    const s = await store();
    expect(await importOnce(s, dir)).toEqual({ nodes: 7, naming: 7 });
    expect(await s.loadNodes()).toHaveLength(7);
  });

  it("imports the dev stack's larger tree", async () => {
    const devDir = resolvePackagePath(
      '@internal/backstage-plugin-platform-config-backend',
      '../../../deploy/dev/config-api',
    );
    expect(await importOnce(await store(), devDir)).toEqual({
      nodes: 32,
      naming: 22,
    });
  });

  it('never touches tables that already hold data', async () => {
    const s = await store();
    await importOnce(s, dir);
    await s.replaceAll([], [{ level: 'space', name: 'kept', tokens: 'k' }]);
    expect(await importOnce(s, dir)).toBeUndefined();
    expect(await s.loadNaming()).toEqual([
      { level: 'space', name: 'kept', tokens: 'k' },
    ]);
  });

  it('throws naming the missing file', async () => {
    const s = await store();
    await expect(importOnce(s, '/nonexistent')).rejects.toThrow(
      /enterprise_configuration\.json/,
    );
  });
});
