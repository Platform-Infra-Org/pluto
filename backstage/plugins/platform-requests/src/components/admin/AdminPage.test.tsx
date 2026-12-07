import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TestApiProvider } from '@backstage/test-utils';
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
    <TestApiProvider apis={[[platformConfigApiRef, api]] as never}>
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
      within(infra).getByRole('link', { name: 'Coordinates topology' }),
    ).toHaveAttribute('href', '/admin/topology');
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

  it('explains an empty topology', async () => {
    renderAt('/admin/topology', { nodes: [], projects: [] });
    expect(
      await screen.findByText('No coordinates loaded yet'),
    ).toBeInTheDocument();
  });
});
