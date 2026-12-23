import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ConfigReader } from '@backstage/config';
import { configApiRef } from '@backstage/core-plugin-api';
import { TestApiProvider } from '@backstage/test-utils';
import { platformConfigApiRef } from '../../platformConfigApi';
import { QuotaPage } from './QuotaPage';

const LIMITS = { cpuCores: 20, memoryGib: 64, storageGib: 500 };

const QUOTA_ON = new ConfigReader({ platform: { quota: { enabled: true } } });

function renderPage() {
  const api = {
    getQuotaProjects: async () => ['checkout', 'payments'],
    getQuotaLocations: async () => [
      { label: 'us-east › a', path: 'core/net/us-east/a' },
      { label: 'eu-west', path: 'core/net/eu-west/noIsland' },
    ],
    getQuotas: jest.fn(async () => [
      {
        location: 'core/net/us-east/a',
        label: 'us-east › a',
        limits: LIMITS,
        used: {
          cpuCores: 14,
          memoryGib: 30,
          storageGib: 100,
          syncedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
        },
        usageStale: false,
      },
      {
        location: 'core/net/eu-west/noIsland',
        label: 'eu-west',
        limits: { cpuCores: 0, memoryGib: 0, storageGib: 0 },
        used: {
          cpuCores: null,
          memoryGib: null,
          storageGib: null,
          syncedAt: null,
        },
        usageStale: false,
      },
    ]),
  };
  render(
    <TestApiProvider
      apis={
        [
          [platformConfigApiRef, api],
          [configApiRef, QUOTA_ON],
        ] as never
      }
    >
      <MemoryRouter>
        <QuotaPage />
      </MemoryRouter>
    </TestApiProvider>,
  );
  return api;
}

describe('QuotaPage', () => {
  it('announces the initial data-loading state instead of rendering a blank page body', () => {
    const api = {
      getQuotaProjects: () => new Promise<string[]>(() => {}),
      getQuotaLocations: () => new Promise<never[]>(() => {}),
      getQuotas: jest.fn(),
    };
    render(
      <TestApiProvider
        apis={
          [
            [platformConfigApiRef, api],
            [configApiRef, QUOTA_ON],
          ] as never
        }
      >
        <MemoryRouter>
          <QuotaPage />
        </MemoryRouter>
      </TestApiProvider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  });

  it("offers the caller's projects, first project and location selected", async () => {
    const api = renderPage();
    const project = await screen.findByLabelText('Project');
    expect(
      within(project)
        .getAllByRole('option')
        .map(o => o.textContent),
    ).toEqual(['checkout', 'payments']);
    expect(project).toHaveValue('checkout');
    expect(screen.getByLabelText('Location')).toHaveValue('core/net/us-east/a');
    expect(api.getQuotas).toHaveBeenCalledWith('checkout');
  });

  it('draws synced usage as used of limit', async () => {
    renderPage();
    expect(
      await screen.findByRole('img', { name: '14 of 20 cores used' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/synced 5 min ago/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Request a change' }),
    ).toHaveAttribute(
      'href',
      `/create/templates/default/change-quota?formData=${encodeURIComponent(
        JSON.stringify({ project: 'checkout', location: 'core/net/us-east/a' }),
      )}`,
    );
  });

  it('shows unsynced usage as unknown, never as 0 used', async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText('Location'), {
      target: { value: 'core/net/eu-west/noIsland' },
    });
    expect(
      await screen.findByRole('img', { name: 'limit 0 cores, usage unknown' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('usage not synced yet')).toHaveLength(3);
    expect(screen.queryByText(/0 used/)).not.toBeInTheDocument();
    expect(screen.queryByText(/synced .* ago|synced just now/)).toBeNull();
  });

  it('switches the rings to the chosen location, with no heading', async () => {
    renderPage();
    expect(
      await screen.findByRole('img', { name: '14 of 20 cores used' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'us-east › a' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Location'), {
      target: { value: 'core/net/eu-west/noIsland' },
    });
    expect(
      await screen.findByRole('img', { name: 'limit 0 cores, usage unknown' }),
    ).toBeInTheDocument();
  });

  it("clears the old project's numbers while the new one loads", async () => {
    const api = renderPage();
    await screen.findByRole('img', { name: '14 of 20 cores used' });
    api.getQuotas.mockReturnValueOnce(new Promise(() => {}));
    fireEvent.change(screen.getByLabelText('Project'), {
      target: { value: 'payments' },
    });
    expect(api.getQuotas).toHaveBeenLastCalledWith('payments');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByText(/of 20 cores/)).toBeNull();
  });

  it('says so when the location has no quota row', async () => {
    const api = renderPage();
    await screen.findByRole('img', { name: '14 of 20 cores used' });
    api.getQuotas.mockResolvedValueOnce([]);
    fireEvent.change(screen.getByLabelText('Project'), {
      target: { value: 'payments' },
    });
    expect(
      await screen.findByText('No locations configured.'),
    ).toBeInTheDocument();
  });
});

describe('QuotaPage with quotas off', () => {
  it('sends the visitor home without asking for quotas', () => {
    const api = { getQuotaProjects: jest.fn(), getQuotaLocations: jest.fn() };
    render(
      <TestApiProvider
        apis={
          [
            [platformConfigApiRef, api],
            [configApiRef, new ConfigReader({})],
          ] as never
        }
      >
        <MemoryRouter initialEntries={['/quota']}>
          <Routes>
            <Route path="/" element={<div>home page</div>} />
            <Route path="/quota" element={<QuotaPage />} />
          </Routes>
        </MemoryRouter>
      </TestApiProvider>,
    );
    expect(screen.getByText('home page')).toBeInTheDocument();
    expect(api.getQuotaProjects).not.toHaveBeenCalled();
  });
});
