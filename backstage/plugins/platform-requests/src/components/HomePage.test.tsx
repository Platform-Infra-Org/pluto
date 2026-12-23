import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConfigReader } from '@backstage/config';
import { configApiRef, identityApiRef } from '@backstage/core-plugin-api';
import type { Entity } from '@backstage/catalog-model';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { TestApiProvider } from '@backstage/test-utils';
import { MemoryRouter } from 'react-router-dom';
import { requestsApiRef } from '../api';
import { HomePage } from './HomePage';
import { PLUTO_ICON_SRC } from '@internal/plugin-platform-ui';

function renderHome(
  ownershipEntityRefs?: string[],
  configureOnboarding = true,
  showCleanup = false,
  showWorkCards = false,
  showPluto = false,
) {
  const entities: Record<string, unknown> = {
    'user:default/gaia': {
      kind: 'User',
      metadata: { name: 'gaia' },
      spec: { profile: { displayName: 'גאיה' } },
    },
    // Projects as imported: in namespace default, the display name filled
    // from the AD description.
    'group:default/platform': {
      kind: 'Group',
      metadata: { name: 'platform' },
      spec: { profile: { displayName: 'Platform team infrastructure' } },
    },
    'group:default/checkout': {
      kind: 'Group',
      metadata: { name: 'Checkout' },
      spec: { profile: { displayName: 'Checkout service' } },
    },
  };
  const getEntitiesByRefs = jest.fn(
    async ({ entityRefs }: { entityRefs: string[] }) => ({
      items: entityRefs.map(r => entities[r] as Entity | undefined),
    }),
  );
  const userEntityRef = 'user:default/gaia';
  render(
    <MemoryRouter>
      <TestApiProvider
        apis={[
          [
            configApiRef,
            new ConfigReader({
              platform: {
                cleanup: { enabled: showCleanup },
                home: {
                  sections: [
                    'quickActions',
                    ...(showPluto ? ['pluto'] : []),
                    ...(showWorkCards
                      ? [
                          'standingRequests',
                          'pendingApprovals',
                          'ownedResources',
                        ]
                      : []),
                    ...(showCleanup || showWorkCards
                      ? ['awaitingCleanup']
                      : []),
                  ],
                  ...(configureOnboarding && {
                    joinProjectUrl: '/create/templates/default/join-project',
                    createProjectUrl:
                      '/create/templates/default/create-project',
                  }),
                },
              },
            }),
          ],
          [
            identityApiRef,
            {
              getProfileInfo: async () => ({ displayName: 'Gaia' }),
              getBackstageIdentity: async () => {
                if (!ownershipEntityRefs)
                  throw new Error('Identity unavailable');
                return {
                  type: 'user' as const,
                  userEntityRef,
                  ownershipEntityRefs,
                };
              },
            },
          ],
          [
            requestsApiRef,
            {
              list: async () =>
                showCleanup
                  ? [
                      {
                        id: 7,
                        kind: 'DELETE' as const,
                        resourceName: 'postgres-db',
                        resourceType: 'postgres',
                        requester: 'gaia',
                        ownerGroup: 'group:default/checkout',
                        cleanupKey: 'registry/postgres-db',
                        state: 'PENDING_APPROVAL' as const,
                        params: {},
                        approvals: [],
                        policy: { mode: 'SINGLE' as const },
                        createdAt: '2026-01-01T00:00:00Z',
                        updatedAt: '2026-01-01T00:00:00Z',
                      },
                    ]
                  : [],
            },
          ],
          [
            catalogApiRef,
            {
              getEntities: async () => ({ items: [] }),
              getEntitiesByRefs,
            },
          ],
        ]}
      >
        <HomePage />
      </TestApiProvider>
    </MemoryRouter>,
  );
  return getEntitiesByRefs;
}

it('greets the user, shows their groups in namespace default as projects, and omits the group-list heading', async () => {
  const lookup = renderHome([
    'user:default/gaia',
    'group:default/platform',
    'group:default/checkout',
    'group:default/checkout',
    'group:groups/elsewhere',
  ]);

  const heading = await screen.findByRole('heading', { name: 'Hi גאיה' });
  expect(heading.querySelector('bdi')).toHaveAttribute('dir', 'auto');
  // Groups in namespace default are the projects, whatever their names;
  // groups elsewhere are not.
  expect(lookup).toHaveBeenCalledWith({
    entityRefs: [
      'user:default/gaia',
      'group:default/platform',
      'group:default/checkout',
    ],
  });
  // By name, as quota shows them; the description is not the name.
  expect(screen.getByText('platform')).toBeVisible();
  expect(screen.getByText('Checkout')).toBeVisible();
  expect(screen.queryByText('Platform team infrastructure')).toBeNull();
  expect(
    screen.queryByRole('heading', { name: 'Your platform projects' }),
  ).toBeNull();
  expect(
    screen.queryByRole('link', { name: 'Join an existing project' }),
  ).toBeNull();
});

it('offers the configured onboarding links when the user has no project groups', async () => {
  renderHome(['group:groups/elsewhere']);

  const join = await screen.findByRole<HTMLAnchorElement>('link', {
    name: 'Join an existing project',
  });
  const url = new URL(join.href);
  expect(url.pathname).toBe('/create/templates/default/join-project');
  expect(JSON.parse(url.searchParams.get('formData')!)).toEqual({
    member: 'user:default/gaia',
  });
  expect(
    screen.getByRole('link', { name: 'Create a project' }),
  ).toHaveAttribute('href', '/create/templates/default/create-project');
  expect(
    screen.getByRole('link', { name: 'Create a request' }),
  ).toHaveAttribute('href', '/request-catalog');
  expect(
    screen.getByRole('link', { name: 'View your requests' }),
  ).toHaveAttribute('href', '/requests');
});

it('opens the template list with a text filter for each default project shortcut', async () => {
  renderHome([], false);

  const create = await screen.findByRole<HTMLAnchorElement>('link', {
    name: 'Create a project',
  });
  const join = screen.getByRole<HTMLAnchorElement>('link', {
    name: 'Join an existing project',
  });
  const createUrl = new URL(create.href);
  const joinUrl = new URL(join.href);
  expect(createUrl.pathname).toBe('/create/templates');
  expect(createUrl.searchParams.get('filters[text]')).toBe('platform project');
  expect(joinUrl.pathname).toBe('/create/templates');
  expect(joinUrl.searchParams.get('filters[text]')).toBe('member');
});

it('places the membership disclosure between the no-project heading and the shortcuts', async () => {
  renderHome([], false);

  expect(
    await screen.findByRole('heading', {
      name: 'Not part of a platform project yet',
    }),
  ).toBeVisible();
  const explanation = screen.getByText('How project membership works');
  const create = screen.getByRole('link', { name: 'Create a project' });
  expect(explanation.compareDocumentPosition(create)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
});

it('distinguishes a membership lookup failure from having no projects', async () => {
  renderHome();

  expect(await screen.findByRole('heading', { name: 'Hi Gaia' })).toBeVisible();
  expect(
    screen.getByText(/Couldn’t load your platform projects/),
  ).toBeVisible();
  expect(
    screen.queryByRole('link', { name: 'Join an existing project' }),
  ).toBeNull();
});

it('renders cleanup as a standalone shortcut outside the welcome panel', async () => {
  renderHome(['group:default/platform-admins'], true, true);
  const shortcut = await screen.findByRole('link', {
    name: 'Review cleanup requests',
  });
  expect(shortcut).toHaveAttribute('href', '/requests?tab=cleanup');
  expect(shortcut.closest('.sc-home-grid')).toBeInTheDocument();
  expect(shortcut.closest('.sc-home-welcome')).toBeNull();
});

it('shows the no-open-requests message and hides the other empty work cards', async () => {
  renderHome([], true, false, true);

  const headings = ['Requests for your review', 'Your resources'];
  for (const name of headings)
    expect(screen.getByRole('heading', { name })).toBeVisible();
  await waitFor(() => {
    for (const name of headings)
      expect(screen.queryByRole('heading', { name })).not.toBeInTheDocument();
  });
  expect(
    screen.queryByRole('link', { name: 'Review cleanup requests' }),
  ).not.toBeInTheDocument();
  expect(
    await screen.findByText('You or your teams have no open requests.'),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: 'Create a request' })).toBeVisible();
});

it('keeps the request links visible and expands the guide when requested', () => {
  renderHome(['group:default/platform-admins']);

  expect(screen.getByText('Choose a category and resource')).not.toBeVisible();
  fireEvent.click(screen.getByText('How to create a request'));
  expect(screen.getByText('Choose a category and resource')).toBeVisible();
  expect(screen.getByText('Choose Create or Delete')).toBeVisible();
  expect(screen.getByText('Submit and track it in Requests')).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Create a request' }),
  ).toHaveAttribute('href', '/request-catalog');
  expect(
    screen.getByRole('link', { name: 'View your requests' }),
  ).toHaveAttribute('href', '/requests');
});

it('keeps the original decorative Pluto photograph and bident in the request card', async () => {
  renderHome(['user:default/gaia'], true, false, false, true);
  await screen.findByRole('heading', { name: 'Hi גאיה' });
  const tile = document.querySelector('.sc-home-planet .sc-pluto-home');
  expect(tile).toHaveAttribute('aria-hidden', 'true');
  const photo = tile?.querySelector('img.sc-pluto-disc');
  expect(photo?.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
  expect(photo).not.toHaveAttribute('src', PLUTO_ICON_SRC);
  expect(photo).toHaveAttribute('alt', '');
  expect(tile?.querySelector('svg.sc-pluto-glyph path')).not.toBeNull();
});
