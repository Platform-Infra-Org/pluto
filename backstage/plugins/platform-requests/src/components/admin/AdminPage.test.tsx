import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TestApiProvider } from '@backstage/test-utils';
import { discoveryApiRef } from '@backstage/core-plugin-api';
import { platformConfigApiRef } from '../../platformConfigApi';
import { SEED_NODES } from '../../adminFixtures';
import { AdminPage } from './AdminPage';

function renderAt(
  path: string,
  { nodes = SEED_NODES, projects = ['checkout', 'payments'] } = {},
) {
  const api = {
    getNodes: async () => ({
      nodes,
      naming: nodes.length
        ? [
            {
              level: 'environment',
              name: 'production',
              tokens: { host: 'prd', cname: 'prod' },
            },
            {
              level: 'space',
              name: 'core-infrastructure',
              tokens: 'core.internal',
            },
          ]
        : [],
    }),
    getProjects: async () => projects,
  };
  return render(
    <TestApiProvider
      apis={
        [
          [platformConfigApiRef, api],
          [
            discoveryApiRef,
            { getBaseUrl: async () => 'http://pluto/api/config' },
          ],
        ] as never
      }
    >
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/*" element={<AdminPage />} />
        </Routes>
      </MemoryRouter>
    </TestApiProvider>,
  );
}

describe('AdminPage hub', () => {
  it('groups the admin screens into titled cards of links', () => {
    renderAt('/admin');
    const infra = screen.getByRole('region', { name: 'Infrastructure config' });
    expect(
      within(infra).getByRole('link', { name: 'Coordinates' }),
    ).toHaveAttribute('href', '/admin/coordinates');
    expect(
      within(infra).getByRole('link', { name: 'Naming conventions' }),
    ).toHaveAttribute('href', '/admin/naming');
    expect(
      within(infra).getByRole('link', { name: 'Projects' }),
    ).toHaveAttribute('href', '/admin/projects');
    const platform = screen.getByRole('region', { name: 'Platform' });
    expect(
      within(platform).getByRole('link', { name: 'Maintenance mode' }),
    ).toHaveAttribute('href', '/settings/maintenance');
    const tools = screen.getByRole('region', { name: 'Operator tools' });
    expect(
      within(tools)
        .getAllByRole('link')
        .map(a => a.getAttribute('href')),
    ).toEqual(['/api-docs', '/catalog-import', '/visualizer']);
  });
});

describe('Admin sub-pages', () => {
  it('lists naming tokens per level, string tokens included', async () => {
    renderAt('/admin/naming');
    const row = await screen.findByRole('row', { name: /production/ });
    expect(row).toHaveTextContent('environment');
    expect(row).toHaveTextContent('prd');
    expect(
      screen.getByRole('row', { name: /core-infrastructure/ }),
    ).toHaveTextContent('core.internal');
    expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute(
      'href',
      '/admin',
    );
  });

  it('lists the projects with links to their groups', async () => {
    renderAt('/admin/projects');
    expect(
      await screen.findByRole('link', { name: 'payments' }),
    ).toHaveAttribute('href', '/catalog/default/group/payments');
  });

  it('opens on the first environment and follows the tree', async () => {
    renderAt('/admin/coordinates');
    expect(
      await screen.findByRole('heading', {
        name: 'Resolved config at production',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /production/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    const row = screen.getByRole('row', { name: /cluster_size/ });
    expect(row).toHaveTextContent('20');
    expect(row).toHaveTextContent('overrides island');
    expect(screen.getByRole('row', { name: /^environment/ })).toHaveTextContent(
      'prd',
    );

    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy API query' }));
    expect(
      await screen.findByRole('button', { name: 'Copied' }),
    ).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(
      'http://pluto/api/config/config?space=core-infrastructure&network=backbone-net&region=us-east&island=compute-island-a&environment=production&project=',
    );

    fireEvent.click(screen.getByRole('button', { name: /staging/ }));
    expect(
      screen.getByRole('heading', { name: 'Resolved config at staging' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /cluster_size/ })).toHaveTextContent(
      'island',
    );
  }, 20_000);

  it('filters the tree, keeping the branch above a match', async () => {
    renderAt('/admin/coordinates');
    fireEvent.change(await screen.findByLabelText('Filter'), {
      target: { value: 'stag' },
    });
    const tree = screen.getByRole('navigation', { name: 'Coordinate tree' });
    expect(
      within(tree).getByRole('button', { name: /us-east/ }),
    ).toBeInTheDocument();
    expect(
      within(tree).queryByRole('button', { name: /production/ }),
    ).not.toBeInTheDocument();
  });

  it('explains an empty tree', async () => {
    renderAt('/admin/coordinates', { nodes: [], projects: [] });
    expect(
      await screen.findByText('No coordinates loaded yet'),
    ).toBeInTheDocument();
  });
});
