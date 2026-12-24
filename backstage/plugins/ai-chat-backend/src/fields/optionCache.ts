import type { CacheService } from '@backstage/backend-plugin-api';
import { createHash } from 'node:crypto';

/** How long one user's copy of a field's live options stays fresh. */
export const TREE_TTL_MS = 30_000;

export type OptionCache = {
  get(
    userRef: string,
    url: string,
    load: () => Promise<unknown>,
  ): Promise<unknown>;
};

/**
 * Per-user cache for live field options. `load` must resolve to JSON: the store
 * is shared between replicas. Single flight is per process. Without a user there
 * is nothing safe to key an entry by, so the read is neither stored nor shared.
 */
export function createOptionCache(
  cache: CacheService,
  ttlMs = TREE_TTL_MS,
): OptionCache {
  const inFlight = new Map<string, Promise<unknown>>();

  async function read(key: string, load: () => Promise<unknown>) {
    const hit = await cache.get(key);
    if (hit !== undefined) return hit;
    const value = await load();
    await cache.set(key, value as Parameters<CacheService['set']>[1], {
      ttl: ttlMs,
    });
    return value;
  }

  return {
    get(userRef, url, load) {
      if (!userRef) return load();
      const key = `ai-chat:opt:${createHash('sha256')
        .update(`${userRef}\n${url}`)
        .digest('hex')}`;
      let pending = inFlight.get(key);
      if (!pending) {
        pending = read(key, load).finally(() => inFlight.delete(key));
        inFlight.set(key, pending);
      }
      return pending;
    },
  };
}
