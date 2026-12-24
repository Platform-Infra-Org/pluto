import type { CacheService } from '@backstage/backend-plugin-api';
import { mockServices } from '@backstage/backend-test-utils';
import { BackstageClient } from '../tools/backstageClient';
import { fakeTransport, status } from '../tools/testTransport';
import { dynamicSelectHandler, sourceUrl } from './dynamicSelect';
import { type FieldContext, handlerFor, MAX_CHOICES } from './handlers';
import { createOptionCache } from './optionCache';
import type { DraftValues, FieldSpec } from './types';

const TREE = {
  coordinates: {
    prod: {
      core: { 'eu-west': { mgmt: ['dev'] }, 'us-east': { lab: ['qa'] } },
    },
    lab: { edge: { cork: { a: ['sandbox'] } } },
  },
};

const field = (
  uiOptions: Record<string, unknown>,
  extra: Partial<FieldSpec> = {},
  raw: Record<string, unknown> = { type: 'string' },
): FieldSpec => ({
  path: 'f',
  page: 0,
  pageTitle: 'P',
  title: 'F',
  declarations: [{ ...raw, 'ui:field': 'DynamicSelect' }],
  uiField: 'DynamicSelect',
  uiOptions,
  required: true,
  dependsOn: [],
  active: true,
  ...extra,
});

const linux = (path: string, dependsOn: string[] = []) =>
  field(
    { proxyPath: '/infra/tree', treePath: 'coordinates' },
    { path, dependsOn },
  );

function memoryCache(): CacheService {
  const store = new Map<string, any>();
  return mockServices.cache.mock({
    get: async (key: string) => store.get(key),
    set: async (key, value) => {
      store.set(key, value);
    },
  });
}

let calls: string[] = [];
function context(
  values: DraftValues = {},
  {
    respond = () => TREE as unknown,
    allowlist,
    options = createOptionCache(memoryCache()),
  }: {
    respond?: (url: URL) => unknown;
    allowlist?: string[];
    options?: FieldContext['options'];
  } = {},
): FieldContext {
  return {
    userEntityRef: 'user:default/dana',
    ownershipRefs: [],
    values,
    language: 'en',
    options,
    client: new BackstageClient({
      allowedProxyPrefixes: allowlist,
      transport: fakeTransport(url => {
        calls.push(url.pathname + url.search);
        return respond(url);
      }),
    }),
  };
}

const list = async (spec: FieldSpec, ctx: FieldContext, search?: string) => {
  const r = await dynamicSelectHandler.choices!(spec, ctx, search);
  if (r.status !== 'ok') throw new Error(JSON.stringify(r));
  return r.choices.map(c => c.value);
};

const unavailable = {
  status: 'unavailable',
  reason: 'choices unavailable right now',
};

beforeEach(() => {
  calls = [];
});

it('is the handler for DynamicSelect fields', () => {
  expect(handlerFor(linux('space'))).toBe(dynamicSelectHandler);
  expect(dynamicSelectHandler.kind(linux('space'))).toBe('choice');
  expect(dynamicSelectHandler.kind(field({}, {}, { type: 'array' }))).toBe(
    'multi-choice',
  );
});

describe('trees', () => {
  it('lists the root, waits for parents, then walks them', async () => {
    expect(await list(linux('space'), context())).toEqual(['prod', 'lab']);
    expect(
      await dynamicSelectHandler.choices!(
        linux('network', ['space']),
        context(),
      ),
    ).toEqual({ status: 'waiting', waitingFor: ['space'] });
    expect(
      await list(
        linux('region', ['space', 'network']),
        context({ space: 'prod', network: 'core' }),
      ),
    ).toEqual(['eu-west', 'us-east']);
  });

  it('never crosses into a sibling branch', async () => {
    expect(
      await dynamicSelectHandler.choices!(
        linux('region', ['space', 'network']),
        context({ space: 'lab', network: 'core' }),
      ),
    ).toEqual({ status: 'waiting', waitingFor: ['space', 'network'] });
  });

  it('resolves a pluginPath without the proxy', async () => {
    const spec = field({
      pluginPath: 'config/coordinates/tree',
      treePath: 'coordinates',
    });
    expect(await list(spec, context())).toEqual(['prod', 'lab']);
    expect(calls).toEqual(['/api/config/coordinates/tree']);
  });

  it('reads the tree once for five fields in one turn', async () => {
    const ctx = context({
      space: 'lab',
      network: 'edge',
      region: 'cork',
      island: 'a',
    });
    const names = ['space', 'network', 'region', 'island', 'environment'];
    const all = await Promise.all(
      names.map((name, i) => list(linux(name, names.slice(0, i)), ctx)),
    );
    expect(all[4]).toEqual(['sandbox']);
    expect(calls).toEqual(['/api/proxy/infra/tree']);
  });

  it.each([true, { other: 1 }])(
    'is unavailable for an unsupported body %p',
    async body => {
      expect(
        await dynamicSelectHandler.choices!(
          linux('space'),
          context({}, { respond: () => body }),
        ),
      ).toEqual(unavailable);
    },
  );

  it('does not follow prototype keys in treePath', async () => {
    const spec = field({ proxyPath: '/infra/tree', treePath: '__proto__' });
    expect(await dynamicSelectHandler.choices!(spec, context())).toEqual(
      unavailable,
    );
  });
});

describe('flat lists', () => {
  it('reads a list or an alias map as the form does, keeping the query', async () => {
    const map = field({ url: '/api/config/quotas/locations?all=1' });
    const ctx = context({}, { respond: () => ({ Ireland: 'eu-west-1' }) });
    expect(await dynamicSelectHandler.choices!(map, ctx)).toEqual({
      status: 'ok',
      choices: [{ value: 'eu-west-1', label: 'Ireland' }],
      truncated: false,
    });
    expect(calls).toEqual(['/api/config/quotas/locations?all=1']);
  });

  it('bounds and searches long lists', async () => {
    const many = Array.from({ length: MAX_CHOICES + 50 }, (_, i) => `v${i}`);
    const ctx = context({}, { respond: () => many });
    const spec = field({ proxyPath: '/x/y' });
    const r = await dynamicSelectHandler.choices!(spec, ctx);
    expect(r).toMatchObject({ status: 'ok', truncated: true });
    expect((r as { choices: unknown[] }).choices).toHaveLength(MAX_CHOICES);
    expect(await list(spec, ctx, 'V249')).toEqual(['v249']);
    // Validation sees past the bound.
    expect(
      await dynamicSelectHandler.validate(spec, 'v249', ctx),
    ).toBeUndefined();
  });
});

describe('without a signed-in user', () => {
  it('reads every time and never writes the cache', async () => {
    const cache = memoryCache();
    const ctx = {
      ...context({}, { options: createOptionCache(cache) }),
      userEntityRef: '',
    };
    await list(linux('space'), ctx);
    await list(linux('space'), ctx);
    expect(calls).toHaveLength(2);
    expect(cache.set).not.toHaveBeenCalled();
  });
});

describe('unreadable flat bodies', () => {
  const spec = field({ proxyPath: '/x/y' });
  const read = (body: unknown) =>
    dynamicSelectHandler.choices!(spec, context({}, { respond: () => body }));

  it.each([
    [[{ value: 'a', label: 'A' }]],
    [['a', null]],
    [{ options: ['a'] }],
    [null],
    ['a'],
    [7],
    [true],
  ])('are unavailable: %j', async body => {
    expect(await read(body)).toEqual(unavailable);
  });

  it('still reads scalar lists and maps', async () => {
    expect(await read(['a', 2])).toMatchObject({
      choices: [{ value: 'a' }, { value: '2' }],
    });
    expect(await read({ Two: 2 })).toMatchObject({
      choices: [{ value: '2', label: 'Two' }],
    });
    expect(await read([])).toMatchObject({ status: 'ok', choices: [] });
  });
});

describe('where choices may come from', () => {
  it('applies the allowlist only when set', () => {
    const spec = linux('space');
    expect(() => sourceUrl(spec, ['/demo-options/'])).toThrow(
      /not in aiChat.tools.proxyAllowlist/,
    );
    expect(sourceUrl(spec)).toBe('/api/proxy/infra/tree');
    for (const sneaky of [
      { url: '/api/proxy/infra/tree' },
      { pluginPath: 'proxy/infra/tree' },
    ])
      expect(() => sourceUrl(field(sneaky), ['/demo-options/'])).toThrow(
        /proxyAllowlist/,
      );
  });

  it.each([
    { url: 'https://evil.example/x' },
    { url: '//evil.example/api/x' },
    { url: '/api/secrets/x' },
    { proxyPath: '/demo-options/../admin' },
    { proxyPath: '/demo-options/%2e%2e/admin' },
    { proxyPath: 'x/y' },
    { pluginPath: 'kubernetes/clusters' },
    {},
  ])('refuses %p', async opts => {
    expect(() => sourceUrl(field(opts))).toThrow();
    expect(await dynamicSelectHandler.choices!(field(opts), context())).toEqual(
      unavailable,
    );
    expect(calls).toEqual([]);
  });

  it('is unavailable when the transport rejects', async () => {
    for (const respond of [
      () => status(502),
      () => {
        throw new Error('Backstage response exceeded the safety limit');
      },
    ])
      expect(
        await dynamicSelectHandler.choices!(
          linux('space'),
          context({}, { respond }),
        ),
      ).toEqual(unavailable);
  });

  it('gives up on a read that never settles', async () => {
    jest.useFakeTimers();
    try {
      const result = dynamicSelectHandler.choices!(
        linux('space'),
        context({}, { respond: () => new Promise(() => {}) }),
      );
      await jest.advanceTimersByTimeAsync(10_000);
      expect(await result).toEqual(unavailable);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('validate', () => {
  const tree = () => context({ space: 'prod' });
  const network = linux('network', ['space']);

  it('accepts only a live value for the current parents', async () => {
    const ok = dynamicSelectHandler.validate;
    expect(await ok(network, 'core', tree())).toBeUndefined();
    expect(await ok(network, 'edge', tree())).toMatch(/allowed choices/);
    expect(await ok(network, 'core', context())).toBe('choose space first');
  });

  it('checks each item of a multi-select', async () => {
    const spec = field({ proxyPath: '/x/y' }, {}, { type: 'array' });
    const ctx = context({}, { respond: () => ['a', 'b'] });
    const { validate } = dynamicSelectHandler;
    expect(await validate(spec, ['a', 'b'], ctx)).toBeUndefined();
    expect(await validate(spec, ['a', 'z'], ctx)).toMatch(/allowed choices/);
    expect(await validate(spec, 'a', ctx)).toMatch(/type array/);
  });

  it('says why in the chosen language when choices cannot be read', async () => {
    const ctx = context({}, { respond: () => status(500) });
    expect(
      await dynamicSelectHandler.validate(linux('space'), 'prod', {
        ...ctx,
        language: 'he',
      }),
    ).toBe('האפשרויות אינן זמינות כרגע');
  });
});
