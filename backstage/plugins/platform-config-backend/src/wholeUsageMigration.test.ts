import { resolvePackagePath } from '@backstage/backend-plugin-api';
import { TestDatabases } from '@backstage/backend-test-utils';

describe('0003_whole_usage', () => {
  const databases = TestDatabases.create({ disableDocker: true });

  it.each(databases.eachSupportedId())(
    'rounds stored usage up and leaves unsynced usage alone (%p)',
    async databaseId => {
      const knex = await databases.init(databaseId);
      const directory = resolvePackagePath(
        '@internal/backstage-plugin-platform-config-backend',
        'migrations',
      );
      const loadExtensions = ['.js'];
      await knex.migrate.up({ directory, loadExtensions }); // 0001
      await knex.migrate.up({ directory, loadExtensions }); // 0002
      await knex('config_quotas').insert([
        {
          project: 'p',
          location: 'a',
          used_cpu_cores: 41.2,
          used_memory_gib: 84.5,
          used_storage_gib: 609,
        },
        { project: 'p', location: 'b', used_cpu_cores: null },
      ]);
      await knex.migrate.up({ directory, loadExtensions }); // 0003
      const rows = await knex('config_quotas').orderBy('location');
      expect(rows[0]).toMatchObject({
        used_cpu_cores: 42,
        used_memory_gib: 85,
        used_storage_gib: 609,
      });
      expect(rows[1].used_cpu_cores).toBeNull();
    },
  );
});
