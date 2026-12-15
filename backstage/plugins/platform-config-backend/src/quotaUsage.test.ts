import {
  mockServices,
  TestDatabaseId,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { QuotaStore } from './quotaStore';
import { fakeUsageSource, syncUsage } from './quotaUsage';

jest.setTimeout(60_000);

describe('quota usage', () => {
  const databases = TestDatabases.create({ disableDocker: true });
  const limits = { cpuCores: 8, memoryGib: 32, storageGib: 500 };
  const a = 'space/net/eu/isl';
  const b = 'space/net/us/noIsland';
  const now = new Date('2026-12-09T10:00:00.000Z');

  async function seeded(databaseId: TestDatabaseId) {
    const knex = await databases.init(databaseId);
    const store = await QuotaStore.create(mockServices.database({ knex }));
    await store.setLimits('p', a, limits, 'u');
    await store.setLimits('p', b, limits, 'u');
    return store;
  }

  it.each(databases.eachSupportedId())(
    'writes usage and syncedAt for every row, %p',
    async databaseId => {
      const store = await seeded(databaseId);
      const source = {
        usage: jest.fn(async () => ({
          cpuCores: 1,
          memoryGib: 2,
          storageGib: 3,
        })),
      };
      const logger = mockServices.logger.mock();
      expect(await syncUsage(store, source, logger, now)).toEqual({
        synced: 2,
        failed: 0,
      });
      for (const r of await store.list()) {
        expect(r.used).toEqual({
          cpuCores: 1,
          memoryGib: 2,
          storageGib: 3,
          syncedAt: now.toISOString(),
        });
      }
      expect(source.usage).toHaveBeenCalledWith(
        'p',
        { space: 'space', network: 'net', region: 'eu', island: 'isl' },
        limits,
      );
    },
  );

  it.each(databases.eachSupportedId())(
    'keeps a failing row as it was, %p',
    async databaseId => {
      const store = await seeded(databaseId);
      const logger = mockServices.logger.mock();
      const ok = {
        usage: async () => ({ cpuCores: 1, memoryGib: 1, storageGib: 1 }),
      };
      await syncUsage(store, ok, logger, new Date('2026-12-08T00:00:00.000Z'));
      const bad = {
        usage: async (_p: string, at: { region: string }) => {
          if (at.region === 'us') throw new Error('boom');
          return { cpuCores: 5, memoryGib: 5, storageGib: 5 };
        },
      };
      expect(await syncUsage(store, bad, logger, now)).toEqual({
        synced: 1,
        failed: 1,
      });
      const rows = await store.list();
      expect(rows.find(r => r.location === a)!.used.cpuCores).toBe(5);
      expect(rows.find(r => r.location === b)!.used).toMatchObject({
        cpuCores: 1,
        syncedAt: '2026-12-08T00:00:00.000Z',
      });
      expect(logger.warn).toHaveBeenCalledTimes(1);
    },
  );

  it.each(databases.eachSupportedId())(
    'stores whole, non-negative usage whatever the source returns (%p)',
    async databaseId => {
      const store = await seeded(databaseId);
      const odd = {
        usage: async () => ({ cpuCores: 13.2, memoryGib: -3, storageGib: 7 }),
      };
      await syncUsage(store, odd, mockServices.logger.mock(), now);
      expect((await store.list())[0].used).toMatchObject({
        cpuCores: 14,
        memoryGib: 0,
        storageGib: 7,
      });
    },
  );

  it('fake source is deterministic and within the limit', async () => {
    const at = { space: 'space', network: 'net', region: 'eu', island: 'isl' };
    const src = fakeUsageSource();
    const first = await src.usage('p', at, limits);
    expect(await src.usage('p', at, limits)).toEqual(first);
    expect(first.cpuCores).toBeLessThanOrEqual(limits.cpuCores);
    expect(first.memoryGib).toBeLessThanOrEqual(limits.memoryGib);
    expect(first.storageGib).toBeLessThanOrEqual(limits.storageGib);
    for (const v of Object.values(first))
      expect(Number.isInteger(v)).toBe(true);
    expect(
      await src.usage('p', at, { cpuCores: 0, memoryGib: 0, storageGib: 0 }),
    ).toEqual({ cpuCores: 0, memoryGib: 0, storageGib: 0 });
  });
});
