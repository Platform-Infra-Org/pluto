import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { Request } from '@internal/plugin-platform-common';
import { createAncestorGroups } from './groupAncestry';
import { createQuotaSetAction } from './quotaSetAction';

const group = (name: string, parent?: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Group',
  metadata: { name, namespace: 'default' },
  spec: { type: 'team', children: [] },
  relations: parent
    ? [{ type: 'childOf', targetRef: `group:default/${parent}` }]
    : [],
});

const expand = (entities: Entity[]) =>
  createAncestorGroups({
    catalog: catalogServiceMock({ entities }),
    auth: mockServices.auth(),
  });

describe('createAncestorGroups', () => {
  it('adds every ancestor of the direct groups', async () => {
    const withAncestors = expand([
      group('payments'),
      group('payments-team', 'payments'),
      group('payments-oncall', 'payments-team'),
    ]);
    expect(
      (await withAncestors(['group:default/payments-oncall'])).sort(),
    ).toEqual([
      'group:default/payments',
      'group:default/payments-oncall',
      'group:default/payments-team',
    ]);
  });

  it('terminates on a cycle', async () => {
    const withAncestors = expand([group('a', 'b'), group('b', 'a')]);
    expect((await withAncestors(['group:default/a'])).sort()).toEqual([
      'group:default/a',
      'group:default/b',
    ]);
  });

  it('stops after 10 levels', async () => {
    const chain = Array.from({ length: 15 }, (_, i) =>
      group(`g${i}`, i < 14 ? `g${i + 1}` : undefined),
    );
    const refs = await expand(chain)(['group:default/g0']);
    expect(refs).toHaveLength(11);
    expect(refs).not.toContain('group:default/g11');
  });

  it('lets a member of a child group set the parent project quota', async () => {
    const withAncestors = expand([
      group('payments'),
      group('payments-team', 'payments'),
    ]);
    const putQuota = jest.fn().mockResolvedValue(undefined);
    const handler = createQuotaSetAction({
      // Direct memberOf of the requester: only the child group.
      groupsOf: async () => withAncestors(['group:default/payments-team']),
      isAdmin: async () => false,
      getQuota: async () => undefined,
      putQuota,
    });
    await handler({
      id: 7,
      requester: 'ann',
      internalAction: {
        name: 'quota:set',
        params: {
          project: 'payments',
          location: 'eu',
          cpuCores: 1,
          memoryGib: 1,
          storageGib: 1,
        },
      },
    } as unknown as Request);
    expect(putQuota).toHaveBeenCalledTimes(1);
  });
});
