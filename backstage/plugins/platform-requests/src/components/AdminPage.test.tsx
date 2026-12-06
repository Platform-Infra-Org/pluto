import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TestApiProvider } from '@backstage/test-utils';
import { platformConfigApiRef } from '../platformConfigApi';
import { SEED_NODES } from '../adminFixtures';
import { AdminPage } from './AdminPage';

function renderWith(nodes = SEED_NODES, projects = ['checkout', 'payments']) {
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
          ]
        : [],
    }),
    getProjects: async () => projects,
  };
  return render(
    <TestApiProvider apis={[[platformConfigApiRef, api]] as never}>
      <MemoryRouter>
        <AdminPage />
      </MemoryRouter>
    </TestApiProvider>,
  );
}

describe('AdminPage', () => {
  it('walks the tree to a node and shows its resolved config', async () => {
    renderWith();
    fireEvent.click(
      await screen.findByRole('button', { name: /core-infrastructure/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: /backbone-net/ }));
    fireEvent.click(screen.getByRole('button', { name: /us-east/ }));
    fireEvent.click(screen.getByRole('button', { name: /compute-island-a/ }));
    fireEvent.click(screen.getByRole('button', { name: /production/ }));

    const row = screen.getByRole('row', { name: /cluster_size/ });
    expect(row).toHaveTextContent('20');
    expect(row).toHaveTextContent('environment');
    expect(row).toHaveTextContent(/overrides/i);
    expect(screen.getByText(/prd/)).toBeInTheDocument();
  });

  it('marks expandable nodes for assistive tech', async () => {
    renderWith();
    const space = await screen.findByRole('button', {
      name: /core-infrastructure/,
    });
    expect(space).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(space);
    expect(space).toHaveAttribute('aria-expanded', 'true');
  });

  it('lists the projects with links to their groups', async () => {
    renderWith();
    const link = await screen.findByRole('link', { name: 'payments' });
    expect(link).toHaveAttribute('href', '/catalog/default/group/payments');
  });

  it('explains an empty tree', async () => {
    renderWith([], []);
    expect(
      await screen.findByText(/No coordinates loaded yet/),
    ).toBeInTheDocument();
  });
});
