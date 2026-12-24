import { mockServices } from '@backstage/backend-test-utils';
import { status } from '../tools/testTransport';
import { catalogPickersHandler as handler } from './catalogPickers';
import { handlerFor } from './handlers';
import { createOptionCache } from './optionCache';
import { context, spec } from './testContext';

const group = (name: string, extra: Record<string, unknown> = {}) => ({
  kind: 'Group',
  metadata: { name, namespace: 'ops' },
  ...extra,
});
const teamA = { kind: 'Group', metadata: { name: 'team-a' } };
const respond = (items: unknown[]) => () => ({ items, pageInfo: {} });
const filters = (calls: URL[]) => calls.map(u => u.searchParams.get('filter'));
const refs = async (s: ReturnType<typeof spec>, ctx: any) => {
  const result = await handler.choices!(s, ctx);
  if (result.status !== 'ok') throw new Error(result.status);
  return result.choices.map(c => c.value);
};

describe('MyGroupsPicker', () => {
  const my = spec('MyGroupsPicker', { title: 'Groups' });

  it('is the registered handler', () => {
    expect(handlerFor(my)).toBe(handler);
    expect(handler.kind(my)).toBe('entity');
  });

  it("offers the signed-in user's own groups, as full refs", async () => {
    const { ctx, calls } = context(
      respond([
        group('infra', { spec: { profile: { displayName: 'Infra team' } } }),
        group('net', { metadata: { name: 'net', title: 'Network' } }),
        group('db'),
      ]),
    );
    await expect(handler.choices!(my, ctx)).resolves.toEqual({
      status: 'ok',
      truncated: false,
      choices: [
        { value: 'group:ops/infra', label: 'Infra team' },
        { value: 'group:default/net', label: 'Network' },
        { value: 'group:ops/db', label: 'db' },
      ],
    });
    expect(calls[0].pathname).toBe('/api/catalog/entities/by-query');
    expect(filters(calls)).toEqual([
      'kind=group,relations.hasMember=user:ops/dana',
    ]);
    await expect(
      handler.validate(my, 'group:ops/infra', ctx),
    ).resolves.toBeUndefined();
    await expect(handler.validate(my, 'group:ops/other', ctx)).resolves.toMatch(
      /allowed choices/,
    );
  });

  it('gives no choices, not an error, to a user in no groups', async () => {
    const { ctx } = context(respond([]));
    await expect(handler.choices!(my, ctx)).resolves.toEqual({
      status: 'ok',
      choices: [],
      truncated: false,
    });
    await expect(handler.validate(my, 'group:ops/infra', ctx)).resolves.toBe(
      "you aren't a member of any group",
    );
  });

  it('reads every page of results', async () => {
    const { ctx, calls } = context(url =>
      url.searchParams.get('cursor')
        ? { items: [group('b')], pageInfo: {} }
        : { items: [group('a')], pageInfo: { nextCursor: 'c1' } },
    );
    await expect(refs(my, ctx)).resolves.toEqual([
      'group:ops/a',
      'group:ops/b',
    ]);
    expect(calls).toHaveLength(2);
  });

  it('caches per user and URL', async () => {
    const keys: string[] = [];
    const { ctx } = context(respond([]), {
      options: {
        get: (user, url, load) => {
          keys.push(`${user} ${url}`);
          return load();
        },
      },
    });
    await handler.choices!(my, ctx);
    expect(keys[0]).toMatch(/^user:ops\/dana \/api\/catalog\/.*hasMember/);
  });

  it('reads the catalog every time without a signed-in user', async () => {
    const store = new Map<string, unknown>();
    const cache = mockServices.cache.mock({
      get: async (key: string) => store.get(key) as any,
      set: async (key, value) => {
        store.set(key, value);
      },
    });
    const { ctx, calls } = context(respond([teamA]), {
      userEntityRef: '',
      options: createOptionCache(cache),
    });
    await handler.choices!(spec('EntityPicker'), ctx);
    await handler.choices!(spec('EntityPicker'), ctx);
    expect(calls).toHaveLength(2);
    expect(store.size).toBe(0);
  });

  it('says unavailable when the catalog fails', async () => {
    const { ctx } = context(() => status(500));
    await expect(handler.choices!(my, ctx)).resolves.toEqual({
      status: 'unavailable',
      reason: 'choices unavailable right now',
    });
    await expect(handler.validate(my, 'group:ops/a', ctx)).resolves.toBe(
      'choices unavailable right now',
    );
  });

  it('filters by the search text', async () => {
    const { ctx } = context(respond([group('infra'), group('db')]));
    await expect(handler.choices!(my, ctx, 'INF')).resolves.toMatchObject({
      choices: [{ value: 'group:ops/infra' }],
    });
  });
});

describe('entity pickers', () => {
  it('saves the full ref even with defaultKind and defaultNamespace', async () => {
    const s = spec('EntityPicker', {
      defaultKind: 'Group',
      defaultNamespace: 'default',
    });
    const { ctx } = context(respond([teamA]));
    // The real picker's onChange is stringifyEntityRef(entity): never short.
    await expect(refs(s, ctx)).resolves.toEqual(['group:default/team-a']);
    await expect(
      handler.validate(s, 'group:default/team-a', ctx),
    ).resolves.toBeUndefined();
    await expect(handler.validate(s, 'team-a', ctx)).resolves.toBe(
      'write the full reference: group:default/team-a',
    );
    await expect(
      handler.validate(s, 'group:default/nope', ctx),
    ).resolves.toMatch(/allowed choices/);
  });

  it('accepts a typed full ref only with allowArbitraryValues', async () => {
    const s = spec('EntityPicker', {
      allowArbitraryValues: true,
      defaultKind: 'Group',
    });
    const { ctx } = context(respond([]));
    await expect(
      handler.validate(s, 'group:default/new-team', ctx),
    ).resolves.toBeUndefined();
    await expect(handler.validate(s, 'new-team', ctx)).resolves.toMatch(
      /group:default\/new-team/,
    );
    await expect(handler.validate(s, 'a:/', ctx)).resolves.toMatch(/valid/);
  });

  it('turns catalogFilter and allowedKinds into catalog filters', async () => {
    const plain = context();
    await handler.choices!(spec('EntityPicker'), plain.ctx);
    expect(filters(plain.calls)).toEqual([null]);

    const kinds = context();
    await handler.choices!(
      spec('EntityPicker', { allowedKinds: ['System', 'API'] }),
      kinds.ctx,
    );
    expect(filters(kinds.calls)).toEqual(['kind=System,kind=API']);

    const either = context(respond([teamA]));
    const s = spec('EntityPicker', {
      catalogFilter: [
        { kind: 'Group', 'spec.type': 'team' },
        { 'metadata.annotations.x': { exists: true } },
      ],
    });
    await expect(refs(s, either.ctx)).resolves.toEqual([
      'group:default/team-a',
    ]);
    expect(filters(either.calls)).toEqual([
      'kind=Group,spec.type=team',
      'metadata.annotations.x',
    ]);
  });

  it('defaults OwnerPicker to groups and users', async () => {
    const { ctx, calls } = context();
    await handler.choices!(spec('OwnerPicker'), ctx);
    expect(filters(calls)).toEqual(['kind=Group,kind=User']);
  });

  it("limits OwnedEntityPicker to the user's ownership refs", async () => {
    const s = spec('OwnedEntityPicker', { allowedKinds: ['Component'] });
    const { ctx, calls } = context();
    await handler.choices!(s, ctx);
    expect(filters(calls)).toEqual([
      'kind=Component,relations.ownedBy=user:ops/dana,relations.ownedBy=group:ops/infra',
    ]);

    // No ownership refs must not mean no restriction.
    const none = context(respond([teamA]), { ownershipRefs: [] });
    await expect(refs(s, none.ctx)).resolves.toEqual([]);
    expect(none.calls).toHaveLength(0);
  });

  it('checks each MultiEntityPicker entry and the item count', async () => {
    const s = spec('MultiEntityPicker', {}, { type: 'array', maxItems: 1 });
    const { ctx } = context(respond([teamA, group('b')]));
    expect(handler.kind(s)).toBe('entities');
    await expect(
      handler.validate(s, ['group:default/team-a'], ctx),
    ).resolves.toBeUndefined();
    await expect(handler.validate(s, ['group:ops/zzz'], ctx)).resolves.toMatch(
      /allowed choices/,
    );
    await expect(
      handler.validate(s, ['group:default/team-a', 'group:ops/b'], ctx),
    ).resolves.toBe('choose at most 1');
  });
});

describe('EntityTagsPicker', () => {
  const s = spec(
    'EntityTagsPicker',
    { kinds: ['Component'] },
    { type: 'array' },
  );
  const facets = () => ({
    facets: {
      'metadata.tags': [
        { value: 'java', count: 2 },
        { value: 'go', count: 1 },
      ],
    },
  });

  it('offers the existing tags', async () => {
    const { ctx, calls } = context(facets);
    expect(handler.kind(s)).toBe('tags');
    await expect(refs(s, ctx)).resolves.toEqual(['go', 'java']);
    expect(calls[0].pathname).toBe('/api/catalog/entity-facets');
    expect(calls[0].searchParams.get('facet')).toBe('metadata.tags');
    expect(filters(calls)).toEqual(['kind=Component']);
  });

  it('accepts new tags that fit the tag format', async () => {
    const { ctx } = context(facets);
    await expect(
      handler.validate(s, ['java', 'c++', 'a:b-c#'], ctx),
    ).resolves.toBeUndefined();
    for (const bad of ['Java', 'two words', '-x', 'a'.repeat(64)])
      await expect(handler.validate(s, [bad], ctx)).resolves.toMatch(/tag/);
  });
});
