import {
  mockServices,
  TestDatabaseId,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { QuotaStore } from './quotaStore';

jest.setTimeout(60_000);

describe('QuotaStore', () => {
  const databases = TestDatabases.create({ disableDocker: true });

  async function createStore(databaseId: TestDatabaseId) {
    const knex = await databases.init(databaseId);
    return QuotaStore.create(mockServices.database({ knex }));
  }

  const limits = { cpuCores: 8, memoryGib: 32, storageGib: 500 };
  const used = { cpuCores: 2.5, memoryGib: 10, storageGib: 120.5 };
  const at = new Date('2026-12-09T10:00:00.000Z');

  it.each(databases.eachSupportedId())(
    'setLimits then list, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      await store.setLimits('payments', 'eu', limits, 'user:default/a');
      const rows = await store.list();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        project: 'payments',
        location: 'eu',
        limits,
        used: {
          cpuCores: null,
          memoryGib: null,
          storageGib: null,
          syncedAt: null,
        },
        updatedBy: 'user:default/a',
      });
    },
  );

  it.each(databases.eachSupportedId())(
    'setUsage on a row with no limits, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      await store.setUsage('payments', 'eu', used, at);
      const [row] = await store.list();
      expect(row.limits).toEqual({ cpuCores: 0, memoryGib: 0, storageGib: 0 });
      expect(row.used).toEqual({ ...used, syncedAt: at.toISOString() });
    },
  );

  it.each(databases.eachSupportedId())(
    'limits and usage do not reset each other, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      await store.setLimits('payments', 'eu', limits, 'u');
      await store.setUsage('payments', 'eu', used, at);
      let [row] = await store.list();
      expect(row.limits).toEqual(limits);
      expect(row.used.cpuCores).toBe(2.5);

      await store.setLimits('payments', 'eu', { ...limits, cpuCores: 16 }, 'u');
      [row] = await store.list();
      expect(row.limits.cpuCores).toBe(16);
      expect(row.used).toEqual({ ...used, syncedAt: at.toISOString() });
    },
  );

  it.each(databases.eachSupportedId())(
    'list filters by project, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      await store.setLimits('payments', 'eu', limits, 'u');
      await store.setLimits('payments', 'us', limits, 'u');
      await store.setLimits('search', 'eu', limits, 'u');
      const rows = await store.list({ project: 'payments' });
      expect(rows.map(r => r.location).sort()).toEqual(['eu', 'us']);
      expect(rows.every(r => r.project === 'payments')).toBe(true);
    },
  );
});
