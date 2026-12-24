import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TestApiProvider } from '@backstage/test-utils';
import { ConfigReader } from '@backstage/config';
import { configApiRef, discoveryApiRef } from '@backstage/core-plugin-api';
import { platformConfigApiRef } from '../../platformConfigApi';
import { SEED_NODES } from '../../adminFixtures';
import { AdminPage } from './AdminPage';

const QUOTAS = [
  {
    project: 'checkout',
    location: 'eu/fra',
    limits: { cpuCores: 16, memoryGib: 64, storageGib: 500 },
    used: { cpuCores: 4, memoryGib: null, storageGib: 100, syncedAt: null },
    updatedBy: null,
    updatedAt: null,
    label: 'Frankfurt',
    stale: false,
  },
  {
    project: 'payments',
    location: 'old/path',
    limits: { cpuCores: 1, memoryGib: 1, storageGib: 1 },
    used: { cpuCores: null, memoryGib: null, storageGib: null, syncedAt: null },
    updatedBy: null,
    updatedAt: null,
    label: null,
    stale: true,
  },
];
const setQuota = jest.fn().mockResolvedValue({});

async function rowOf(project: string, label: string) {
  await screen.findAllByRole('cell', { name: label });
  return screen
    .getAllByRole('row')
    .find(
      r =>
        within(r).queryByRole('cell', { name: project }) &&
        within(r).queryByRole('cell', { name: label }),
    )!;
}

function renderAt(
  path: string,
  {
    nodes = SEED_NODES,
    projects = ['checkout', 'payments'],
    quota = true,
  } = {},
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
    getAllQuotas: async () => QUOTAS,
    getQuotaProjects: async () => ['checkout', 'payments'],
    getQuotaLocations: async () => [{ label: 'Frankfurt', path: 'eu/fra' }],
    setQuota,
  };
  return render(
    <TestApiProvider
      apis={
        [
          [platformConfigApiRef, api],
          [
            configApiRef,
            new ConfigReader({ platform: { quota: { enabled: quota } } }),
          ],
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
      within(infra).getByRole('link', { name: 'Quota management' }),
    ).toHaveAttribute('href', '/admin/quotas');
    expect(
      within(infra).queryByRole('link', { name: /Naming/ }),
    ).not.toBeInTheDocument();
    expect(
      within(infra).queryByRole('link', { name: 'Projects' }),
    ).not.toBeInTheDocument();
    const platform = screen.getByRole('region', { name: 'Platform' });
    expect(
      within(platform).getByRole('link', { name: 'Maintenance mode' }),
    ).toHaveAttribute('href', '/admin/maintenance');
    const tools = screen.getByRole('region', { name: 'Operator tools' });
    expect(
      within(tools)
        .getAllByRole('link')
        .map(a => a.getAttribute('href')),
    ).toEqual(['/api-docs', '/catalog-import', '/admin/visualizer']);
  });
});

describe('AdminPage with quotas off', () => {
  it('offers no quota management link', () => {
    renderAt('/admin', { quota: false });
    expect(
      screen.getByRole('link', { name: 'Coordinates' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Quota management' }),
    ).not.toBeInTheDocument();
  });

  it('redirects /admin/quotas to the hub', () => {
    renderAt('/admin/quotas', { quota: false });
    expect(
      screen.getByRole('region', { name: 'Infrastructure config' }),
    ).toBeInTheDocument();
  });
});

describe('Admin sub-pages', () => {
  beforeEach(() => setQuota.mockClear());

  it('links back to the hub and titles each sub-page with one visible h1', async () => {
    renderAt('/admin/coordinates');
    expect(
      screen.getByRole('link', { name: 'Back to admin settings' }),
    ).toHaveAttribute('href', '/admin');
    const titles = screen.getAllByRole('heading', { level: 1 });
    expect(titles).toHaveLength(1);
    expect(titles[0]).toHaveTextContent('Coordinates');
  });

  it('opens on the first environment and follows the tree', async () => {
    renderAt('/admin/coordinates');
    expect(
      await screen.findByText('Resolved config at production'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /production/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    const row = screen.getByRole('row', { name: /cluster_size/ });
    expect(row).toHaveTextContent('20');
    expect(row).toHaveTextContent('overrides island');
    // The space's token is its domain, shown on its own line above the table.
    const domain = screen.getByRole('group', { name: 'Domain' });
    expect(domain).toHaveTextContent('core.internal');
    expect(domain).toHaveTextContent('core-infrastructure');
    expect(
      screen.queryByRole('row', { name: /core\.internal/ }),
    ).not.toBeInTheDocument();
    // Every other level: one row, its name, then host and cname in columns.
    const env = screen.getByRole('row', { name: /environment production/ });
    expect(
      within(env)
        .getAllByRole('cell')
        .map(c => c.textContent),
    ).toEqual(['Eenvironment', 'production', 'prd', 'prod']);
    expect(screen.getAllByRole('columnheader').map(h => h.textContent)).toEqual(
      expect.arrayContaining(['Level', 'Name', 'host', 'cname']),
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
    expect(screen.getByText('Resolved config at staging')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /cluster_size/ })).toHaveTextContent(
      'island',
    );
  }, 20_000);

  it('collapses and expands branches of the tree', async () => {
    renderAt('/admin/coordinates');
    const tree = await screen.findByRole('navigation', {
      name: 'Coordinate tree',
    });
    const toggle = within(tree).getByRole('button', {
      name: 'Collapse compute-island-a',
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggle);
    expect(
      within(tree).queryByRole('button', { name: /staging/ }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      within(tree).getByRole('button', { name: 'Expand compute-island-a' }),
    );
    expect(
      within(tree).getByRole('button', { name: /staging/ }),
    ).toBeInTheDocument();
  });

  it('filters the tree, keeping the branch above a match', async () => {
    renderAt('/admin/coordinates');
    fireEvent.change(await screen.findByLabelText('Filter'), {
      target: { value: 'stag' },
    });
    const tree = screen.getByRole('navigation', { name: 'Coordinate tree' });
    expect(
      within(tree).getByRole('button', { name: 'Collapse us-east' }),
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

  it('edits and saves a quota row', async () => {
    renderAt('/admin/quotas');
    const row = await rowOf('checkout', 'Frankfurt');
    expect(row).toHaveTextContent('used 4');
    expect(row).toHaveTextContent('used —');
    fireEvent.change(within(row).getByLabelText('CPU limit'), {
      target: { value: '32' },
    });
    fireEvent.click(within(row).getByRole('button', { name: 'Save' }));
    expect(setQuota).toHaveBeenCalledWith({
      project: 'checkout',
      location: 'eu/fra',
      cpuCores: 32,
      memoryGib: 64,
      storageGib: 500,
    });
    expect(
      await within(row).findByRole('button', { name: '✓ Saved' }),
    ).toBeInTheDocument();
  });

  it('keeps both outcomes when two saves resolve together', async () => {
    const pending: Array<(v: object) => void> = [];
    const hold = () => new Promise<object>(resolve => pending.push(resolve));
    setQuota.mockImplementationOnce(hold).mockImplementationOnce(hold);
    renderAt('/admin/quotas');
    const fra = await rowOf('checkout', 'Frankfurt');
    const old = screen.getByText('old/path').closest('tr')!;
    fireEvent.change(within(fra).getByLabelText('CPU limit'), {
      target: { value: '32' },
    });
    fireEvent.change(within(old).getByLabelText('CPU limit'), {
      target: { value: '2' },
    });
    fireEvent.click(within(fra).getByRole('button', { name: 'Save' }));
    fireEvent.click(within(old).getByRole('button', { name: 'Save' }));
    await act(async () => {
      pending[0]({ limits: { cpuCores: 32, memoryGib: 64, storageGib: 500 } });
      pending[1]({ limits: { cpuCores: 2, memoryGib: 1, storageGib: 1 } });
    });
    expect(
      within(fra).getByRole('button', { name: '✓ Saved' }),
    ).toBeInTheDocument();
    expect(
      within(old).getByRole('button', { name: '✓ Saved' }),
    ).toBeInTheDocument();
    expect(within(fra).getByLabelText('CPU limit')).toHaveValue(32);
  });

  it('marks a row whose location was removed', async () => {
    renderAt('/admin/quotas');
    const row = (await screen.findByText('old/path')).closest('tr')!;
    expect(row).toHaveTextContent('location removed');
  });

  it.each(['-1', '2.7', '1e3'])(
    'ignores %p, which is not a whole number',
    async bad => {
      renderAt('/admin/quotas');
      const row = await rowOf('checkout', 'Frankfurt');
      const cpu = within(row).getByLabelText('CPU limit');
      const before = (cpu as HTMLInputElement).value;
      fireEvent.change(cpu, { target: { value: bad } });
      expect(cpu).toHaveValue(Number(before));
    },
  );

  it('shows a limit below what is in use under that input, and blocks Save', async () => {
    renderAt('/admin/quotas');
    const row = await rowOf('checkout', 'Frankfurt');
    const cpu = within(row).getByLabelText('CPU limit');
    fireEvent.change(cpu, { target: { value: '3' } });
    expect(within(row).getByText('min 4 · 4 in use')).toBeInTheDocument();
    expect(cpu).toHaveAttribute('aria-invalid', 'true');
    const save = within(row).getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(setQuota).not.toHaveBeenCalled();
    fireEvent.change(cpu, { target: { value: '4' } });
    expect(within(row).queryByText(/in use/)).toBeNull();
    expect(within(row).getByText('used 4')).toBeInTheDocument();
    expect(save).toBeEnabled();
  });

  it('keeps a draft while the filter hides its row', async () => {
    renderAt('/admin/quotas');
    const cell = await rowOf('checkout', 'Frankfurt');
    fireEvent.change(within(cell).getByLabelText('CPU limit'), {
      target: { value: '99' },
    });
    fireEvent.change(screen.getByLabelText('Filter'), {
      target: { value: 'zzz' },
    });
    expect(screen.queryAllByRole('cell', { name: 'Frankfurt' })).toHaveLength(
      0,
    );
    fireEvent.change(screen.getByLabelText('Filter'), {
      target: { value: '' },
    });
    const back = await rowOf('checkout', 'Frankfurt');
    expect(within(back).getByLabelText('CPU limit')).toHaveValue(99);
  });

  it('shows a 0 limit as a placeholder and saves an empty box as 0', async () => {
    renderAt('/admin/quotas');
    const row = await rowOf('payments', 'Frankfurt');
    const cpu = within(row).getByLabelText('CPU limit');
    expect(cpu).toHaveValue(null);
    expect(cpu).toHaveAttribute('placeholder', '0');
    fireEvent.change(cpu, { target: { value: '5' } });
    fireEvent.click(within(row).getByRole('button', { name: 'Save' }));
    expect(setQuota).toHaveBeenCalledWith({
      project: 'payments',
      location: 'eu/fra',
      cpuCores: 5,
      memoryGib: 0,
      storageGib: 0,
    });
  });

  it('lists every project and location, unsaved ones at 0', async () => {
    renderAt('/admin/quotas');
    const row = await rowOf('payments', 'Frankfurt');
    expect(row).toHaveTextContent('used —');
    fireEvent.change(screen.getByLabelText('Project'), {
      target: { value: 'payments' },
    });
    expect(screen.getAllByRole('cell', { name: 'Frankfurt' })).toHaveLength(1);
  });
});
