import type { CacheService } from '@backstage/backend-plugin-api';
import { mockServices } from '@backstage/backend-test-utils';
import { createOptionCache } from './optionCache';

const url = 'http://localhost:7007/api/proxy/tree';

// In-memory store that honours ttl (ms) against the (faked) clock.
function memoryCache(): CacheService {
  const store = new Map<string, { value: string; expires: number }>();
  return mockServices.cache.mock({
    get: async (key: string) => {
      const hit = store.get(key);
      return hit && Date.now() < hit.expires
        ? JSON.parse(hit.value)
        : undefined;
    },
    set: async (key, value, options) => {
      store.set(key, {
        value: JSON.stringify(value),
        expires: Date.now() + (options?.ttl as number),
      });
    },
  });
}

describe('createOptionCache', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shares one load between concurrent identical requests', async () => {
    const options = createOptionCache(memoryCache());
    const load = jest.fn().mockResolvedValue(['a']);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => options.get('user:default/a', url, load)),
    );
    expect(results).toEqual(Array(5).fill(['a']));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('never shares between users', async () => {
    const options = createOptionCache(memoryCache());
    const load = (v: string) => jest.fn().mockResolvedValue(v);
    const a = load('for a');
    const b = load('for b');
    await expect(
      Promise.all([
        options.get('user:default/a', url, a),
        options.get('user:default/b', url, b),
      ]),
    ).resolves.toEqual(['for a', 'for b']);
    await expect(options.get('user:default/b', url, a)).resolves.toBe('for b');
  });

  it('neither stores nor shares a read without a user', async () => {
    const store = memoryCache();
    const options = createOptionCache(store);
    const load = jest.fn().mockResolvedValue(['a']);
    await Promise.all([options.get('', url, load), options.get('', url, load)]);
    expect(load).toHaveBeenCalledTimes(2);
    expect(store.get).not.toHaveBeenCalled();
    expect(store.set).not.toHaveBeenCalled();
  });

  it('expires after 30 seconds', async () => {
    const options = createOptionCache(memoryCache());
    const load = jest.fn().mockResolvedValue(['a']);
    await options.get('user:default/a', url, load);
    jest.advanceTimersByTime(29_999);
    await options.get('user:default/a', url, load);
    expect(load).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    await options.get('user:default/a', url, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not cache errors', async () => {
    const options = createOptionCache(memoryCache());
    const load = jest
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(['a']);
    await expect(options.get('user:default/a', url, load)).rejects.toThrow(
      'boom',
    );
    await expect(options.get('user:default/a', url, load)).resolves.toEqual([
      'a',
    ]);
  });
});
