import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { quotaPrincipalOf } from './quotaPrincipal';

const principalOf = quotaPrincipalOf({
  auth: mockServices.auth(),
  userInfo: mockServices.userInfo({
    ownershipEntityRefs: ['group:default/platform-admins'],
  }),
  adminGroups: ['group:default/platform-admins'],
});

describe('quotaPrincipalOf', () => {
  it('lets the requests plugin read and write every quota', async () => {
    expect(
      await principalOf(mockCredentials.service('plugin:platform-requests')),
    ).toEqual({ isAdmin: true, canWrite: true, groups: [] });
  });

  it.each(['external:read-only-dashboard', 'plugin:catalog'])(
    'lets %s read but not write',
    async subject => {
      expect(await principalOf(mockCredentials.service(subject))).toEqual({
        isAdmin: true,
        canWrite: false,
        groups: [],
      });
    },
  );

  it('an admin user writes', async () => {
    expect(
      await principalOf(mockCredentials.user('user:default/admin')),
    ).toMatchObject({ isAdmin: true, canWrite: true });
  });
});
