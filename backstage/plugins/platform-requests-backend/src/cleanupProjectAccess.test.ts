import {
  mayAccessCleanup,
  cleanupOwnerGroups,
} from '@internal/plugin-platform-common';

const target = (name: string, owners: string[]) => ({
  resourceName: name,
  resourceType: 'vm',
  resourceOwnerRefs: owners,
  argoSubmit: { workflowTemplate: 'delete' },
});
const batch = {
  cleanupKey: 'entry',
  resourceOwnerRefs: ['group:default/old-service'],
  cleanupTargets: [
    target('vm1', ['group:default/payments']),
    target('dns-a', ['group:default/payments']),
  ],
};
it('project members can see cleanup independently of who requested CREATE', () => {
  expect(
    mayAccessCleanup(batch, ['Group:default/Payments'], 'someone-else'),
  ).toBe(true);
});
it('Template owners gain no access', () => {
  expect(
    mayAccessCleanup(batch, ['group:default/old-service'], 'creator'),
  ).toBe(false);
});
it('platform admins can see records with missing ownership', () => {
  expect(mayAccessCleanup({ cleanupKey: 'entry' }, [], 'admin', true)).toBe(
    true,
  );
  expect(mayAccessCleanup({ cleanupKey: 'entry' }, [], 'creator')).toBe(false);
});
it('requires project access to every root in a mixed-project group', () => {
  const mixed = {
    ...batch,
    cleanupTargets: [
      target('vm1', ['group:default/payments']),
      target('vm2', ['group:default/checkout']),
    ],
  };
  expect(mayAccessCleanup(mixed, ['group:default/payments'])).toBe(false);
  expect(
    mayAccessCleanup(mixed, [
      'group:default/payments',
      'group:default/checkout',
    ]),
  ).toBe(true);
  expect(cleanupOwnerGroups(mixed)).toEqual([]);
});
it('notifications include only common project owners, not arbitrary service teams', () => {
  expect(cleanupOwnerGroups(batch)).toEqual(['group:default/payments']);
});

it('declared group visibility excludes other teams and the original individual requester', () => {
  const explicit = { ...batch, cleanupRequestGroup: 'group:default/payments' };
  expect(mayAccessCleanup(explicit, ['payments'])).toBe(true);
  expect(mayAccessCleanup(explicit, ['cloudcore'], 'creator')).toBe(false);
  expect(mayAccessCleanup(explicit, [], 'creator')).toBe(false);
  expect(mayAccessCleanup(explicit, [], 'admin', true)).toBe(true);
  expect(cleanupOwnerGroups(explicit)).toEqual(['group:default/payments']);
});
