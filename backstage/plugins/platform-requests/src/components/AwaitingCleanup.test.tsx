import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import { ConfigReader } from '@backstage/config';
import { MemoryRouter } from 'react-router-dom';
import { configApiRef, identityApiRef } from '@backstage/core-plugin-api';
import { TestApiProvider } from '@backstage/test-utils';
import { Request } from '@internal/plugin-platform-common';
import { requestsApiRef } from '../api';
import { AwaitingCleanup } from './AwaitingCleanup';

jest.mock('../useResourceTitles', () => ({
  useResourceTitles: () => new Map(),
  titleOf: (name: string) => name,
}));
const ROW: Request = {
  id: 7,
  kind: 'DELETE',
  cleanupKey: 'registry/postgres',
  cleanupRequestGroup: 'group:default/payments',
  resourceName: 'orders-postgres',
  resourceType: 'postgres',
  ownerGroup: 'group:default/dba',
  resourceOwnerRefs: ['group:default/payments'],
  requester: 'importer',
  resourceRequester: 'creator',
  state: 'PENDING_APPROVAL',
  cleanupRequestedAt: '2026-01-01T00:00:00Z',
  params: {},
  approvals: [],
  policy: { mode: 'SINGLE' },
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};
function setup({
  groups = ['group:default/platform-admins'],
  actor = 'admin',
  row = ROW,
  result = {},
}: {
  groups?: string[];
  actor?: string;
  row?: Request;
  result?: Partial<Request>;
} = {}) {
  const api = {
    list: jest.fn().mockResolvedValue([row]),
    approve: jest
      .fn()
      .mockResolvedValue({ ...row, state: 'IN_PROGRESS', ...result }),
    requestCleanup: jest.fn().mockResolvedValue({
      ...row,
      cleanupRequestedAt: '2026-01-02T00:00:00Z',
      cleanupRequestedBy: actor,
    }),
  };
  render(
    <MemoryRouter>
      <TestApiProvider
        apis={
          [
            [requestsApiRef, api],
            [
              configApiRef,
              new ConfigReader({ platform: { cleanup: { enabled: true } } }),
            ],
            [
              identityApiRef,
              {
                getBackstageIdentity: async () => ({
                  ownershipEntityRefs: groups,
                  userEntityRef: `user:default/${actor}`,
                }),
              },
            ],
          ] as never
        }
      >
        <AwaitingCleanup />
      </TestApiProvider>
    </MemoryRouter>,
  );
  return api;
}

it.each([
  ['project member', ['group:default/payments']],
  ['platform admin', ['group:default/platform-admins']],
])(
  'shows %s a warning shortcut to cleanup without DELETE actions',
  async (_role, groups) => {
    const api = setup({ groups });
    const link = await screen.findByRole('link', {
      name: 'Review cleanup requests',
    });
    expect(link).toHaveAttribute('href', '/requests?tab=cleanup');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(api.approve).not.toHaveBeenCalled();
    expect(api.requestCleanup).not.toHaveBeenCalled();
  },
);
it.each([
  { actor: 'outsider', groups: [] },
  { actor: 'creator', groups: [] },
  { actor: 'service-owner', groups: ['group:default/dba'] },
])(
  'hides the warning from $actor without project membership',
  async ({ actor, groups }) => {
    const api = setup({ actor, groups });
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  },
);
it('does not count inherited DELETEs', async () => {
  const api = setup({ row: { ...ROW, parentCleanupId: 123 } });
  await waitFor(() => expect(api.list).toHaveBeenCalled());
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});
