import { LoggerService } from '@backstage/backend-plugin-api';
import { createHash } from 'crypto';
import { Location } from './locations';
import { Limits, QuotaStore } from './quotaStore';

type Coordinates = Pick<Location, 'space' | 'network' | 'region' | 'island'>;

export interface UsageSource {
  /** `limits` is the row's current limit; real sources may ignore it. */
  usage(project: string, at: Coordinates, limits: Limits): Promise<Limits>;
}

/** Dev source: a stable 20-90% of each limit, derived from project + place. */
export function fakeUsageSource(): UsageSource {
  return {
    async usage(project, at, limits) {
      const h = createHash('sha256')
        .update([project, at.space, at.network, at.region, at.island].join('/'))
        .digest();
      const part = (limit: number, i: number) => {
        const fraction = 0.2 + (h[i] / 255) * 0.7;
        return Math.floor(limit * fraction);
      };
      return {
        cpuCores: part(limits.cpuCores, 0),
        memoryGib: part(limits.memoryGib, 1),
        storageGib: part(limits.storageGib, 2),
      };
    },
  };
}

/**
 * Usage is stored like limits: whole and never negative. A partial core still
 * occupies a core, so fractions round up.
 */
const whole = (u: Limits): Limits => ({
  cpuCores: Math.max(0, Math.ceil(u.cpuCores)),
  memoryGib: Math.max(0, Math.ceil(u.memoryGib)),
  storageGib: Math.max(0, Math.ceil(u.storageGib)),
});

/** Pull usage for every quota row; a failing row keeps its previous usage. */
export async function syncUsage(
  store: QuotaStore,
  source: UsageSource,
  logger: LoggerService,
  now: Date = new Date(),
): Promise<{ synced: number; failed: number }> {
  let synced = 0;
  let failed = 0;
  for (const row of await store.list()) {
    const [space, network, region, island] = row.location.split('/');
    try {
      const used = await source.usage(
        row.project,
        { space, network, region, island },
        row.limits,
      );
      await store.setUsage(row.project, row.location, whole(used), now);
      synced++;
    } catch (e) {
      failed++;
      logger.warn(
        `quota usage sync failed for ${row.project} @ ${row.location}: ${e}`,
      );
    }
  }
  return { synced, failed };
}
