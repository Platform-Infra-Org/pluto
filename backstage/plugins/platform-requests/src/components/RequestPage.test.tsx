import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ConfigReader } from '@backstage/config';
import { configApiRef, identityApiRef } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { TestApiProvider } from '@backstage/test-utils';
import { Request } from '@internal/plugin-platform-common';
import { requestsApiRef } from '../api';
import { platformConfigApiRef } from '../platformConfigApi';
import { RequestPage } from './RequestPage';

// RequestPage reads its id via useRouteRefParams rather than react-router, so
// the route ref hook is stubbed directly instead of standing up a router.
jest.mock('@backstage/frontend-plugin-api', () => ({
  ...jest.requireActual('@backstage/frontend-plugin-api'),
  useRouteRefParams: () => ({ id: '42' }),
}));

const REQUEST: Request = {
  id: 42,
  kind: 'CREATE',
  resourceType: 'demo-resource',
  resourceName: 'my-resource',
  params: {},
  state: 'SUCCEEDED',
  policy: { mode: 'SINGLE' },
  requester: 'dana',
  approvals: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T01:00:00.000Z',
  // The Metrics card is gated on the workflow having shown up, so the default
  // fixture is a request that ran. Tests that want the other side pass an
  // override.
  workflowName: 'git-ops-abc12',
  workflowNamespace: 'argo',
};

function renderWith(
  config: Record<string, unknown>,
  request: Partial<Request> = {},
  ownershipEntityRefs: string[] = [],
  platformConfigApi: Record<string, unknown> = {
    getQuotaLocations: async () => [],
    getQuotas: async () => [],
  },
) {
  const value = { ...REQUEST, ...request };
  const requestsApi = {
    get: jest.fn().mockResolvedValue(value),
    approve: jest.fn().mockResolvedValue(value),
    requestCleanup: jest.fn().mockResolvedValue({
      ...value,
      cleanupRequestedAt: '2026-11-24T00:00:00.000Z',
    }),
    // ExperienceBar and the Workflow card both poll this once the fixture
    // carries a workflowName; unstubbed it throws inside a passive effect.
    getWorkflow: jest.fn().mockResolvedValue({ nodes: [] }),
  };
  const view = render(
    <MemoryRouter>
      <TestApiProvider
        apis={[
          [requestsApiRef, requestsApi as never],
          [
            identityApiRef,
            {
              getBackstageIdentity: jest.fn().mockResolvedValue({
                ownershipEntityRefs,
                userEntityRef: 'user:default/dana',
              }),
            } as never,
          ],
          [
            catalogApiRef,
            {
              getEntitiesByRefs: jest.fn().mockResolvedValue({ items: [] }),
            } as never,
          ],
          [configApiRef, new ConfigReader(config as never)],
          [platformConfigApiRef, platformConfigApi as never],
        ]}
      >
        <RequestPage />
      </TestApiProvider>
    </MemoryRouter>,
  );
  return { ...view, requestsApi };
}

describe('Request checkpoints', () => {
  it.each([
    ['PENDING_APPROVAL', 'Awaiting approval', [0]],
    ['AWAITING_INPUT', 'Awaiting input', [0, 1]],
    ['SUCCEEDED', 'Completed', [0, 1, 2]],
    ['FAILED', 'Failed', [0, 1]],
    ['REJECTED', 'Rejected', [0]],
    ['EXPIRED', 'Expired', [0]],
  ] as const)('shows actual progress for %s', async (state, label, reached) => {
    renderWith({}, { state, workflowName: undefined });
    const list = await screen.findByRole('list', {
      name: 'Request checkpoints',
    });
    expect(list.querySelector('[aria-current="step"]')).toHaveTextContent(
      label,
    );
    const completed = Array.from(list.children)
      .map((item, index) =>
        item.getAttribute('data-checkpoint') === 'reached' ? index : -1,
      )
      .filter(index => index >= 0);
    expect(completed).toEqual(reached);
  });
});

describe('RequestPage — Metrics card', () => {
  it('shows the dashboard, scoped to the request window, once Grafana is configured', async () => {
    renderWith({
      platform: {
        grafana: {
          baseUrl: 'https://grafana.example.com',
          dashboard: { uid: 'abc123', slug: 'platform-overview' },
        },
      },
    });
    await waitFor(() =>
      expect(screen.getByText('Metrics')).toBeInTheDocument(),
    );
    const frame = document.querySelector('iframe');
    expect(frame).not.toBeNull();
    expect(frame!.getAttribute('src')).toBe(
      'https://grafana.example.com/d/abc123/platform-overview' +
        '?from=1767225600000&to=1767229200000',
    );
  });

  it('has no Metrics card at all when Grafana is not configured', async () => {
    renderWith({});
    // Something else on the page to prove it finished loading, so the absence
    // of "Metrics" below is a real assertion and not a race with the fetch.
    await waitFor(() =>
      expect(screen.getByText('Details')).toBeInTheDocument(),
    );
    expect(screen.queryByText('Metrics')).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();
  });

  const GRAFANA = {
    platform: {
      grafana: {
        baseUrl: 'https://grafana.example.com',
        dashboard: { uid: 'abc123', slug: 'platform-overview' },
      },
    },
  };

  it('stays hidden while the state is live but no workflow exists yet', async () => {
    // Submitted, or approved and not yet submitted, but the 5s poll has not
    // seen a workflow: there is no run to plot.
    renderWith(GRAFANA, { state: 'IN_PROGRESS', workflowName: undefined });
    await waitFor(() =>
      expect(screen.getByText('my-resource')).toBeInTheDocument(),
    );
    expect(screen.queryByText('Metrics')).toBeNull();
  });

  it('stays hidden before a workflow could exist', async () => {
    renderWith(GRAFANA, { state: 'PENDING_APPROVAL', workflowName: undefined });
    await waitFor(() =>
      expect(screen.getByText('my-resource')).toBeInTheDocument(),
    );
    expect(screen.queryByText('Metrics')).toBeNull();
  });

  it('shows for a suspended workflow', async () => {
    // A suspended workflow is a live one, and the old state list dropped the
    // card exactly when someone was looking at a stuck run.
    renderWith(GRAFANA, { state: 'AWAITING_INPUT' });
    await waitFor(() =>
      expect(screen.getByText('Metrics')).toBeInTheDocument(),
    );
  });

  it('shows while running', async () => {
    renderWith(GRAFANA, { state: 'IN_PROGRESS' });
    await waitFor(() =>
      expect(screen.getByText('Metrics')).toBeInTheDocument(),
    );
  });

  it('shows after a failure', async () => {
    renderWith(GRAFANA, { state: 'FAILED' });
    await waitFor(() =>
      expect(screen.getByText('Metrics')).toBeInTheDocument(),
    );
  });

  it('resolves request tokens into the frame src', async () => {
    renderWith({
      platform: {
        grafana: {
          ...GRAFANA.platform.grafana,
          requests: {
            params: {
              'var-wf': '<< workflowName >>',
              'var-req': '<< requestId >>',
              'var-missing': '<< ownerGroup >>',
            },
          },
        },
      },
    });
    await waitFor(() =>
      expect(screen.getByText('Metrics')).toBeInTheDocument(),
    );
    const src = document.querySelector('iframe')!.getAttribute('src')!;
    expect(src).toContain('var-wf=git-ops-abc12');
    expect(src).toContain('var-req=42');
    // ownerGroup is a backend submit token, not one of the six resolved here.
    expect(src).not.toContain('var-missing');
  });

  it('stays hidden when the request dashboard is disabled', async () => {
    renderWith({
      platform: {
        grafana: { ...GRAFANA.platform.grafana, requests: { enabled: false } },
      },
    });
    await waitFor(() =>
      expect(screen.getByText('my-resource')).toBeInTheDocument(),
    );
    expect(screen.queryByText('Metrics')).toBeNull();
  });
});

describe('RequestPage — failure row', () => {
  it('shows no failure row on a succeeded request carrying a stale error', async () => {
    renderWith({}, { state: 'SUCCEEDED', error: 'boom from the previous run' });
    await waitFor(() =>
      expect(screen.getByText('my-resource')).toBeInTheDocument(),
    );
    expect(screen.queryByText(/boom from the previous run/)).toBeNull();
  });

  it('still shows the failure row while failed', async () => {
    renderWith({}, { state: 'FAILED', error: 'boom' });
    await waitFor(() => expect(screen.getByText(/boom/)).toBeInTheDocument());
  });
});

describe('RequestPage — pending approver team', () => {
  it.each(['platform-team', 'cloudcore-team'])(
    'names the owning team (%s) in the pending status',
    async team => {
      renderWith(
        {},
        {
          state: 'PENDING_APPROVAL',
          ownerGroup: `group:default/${team}`,
          workflowName: undefined,
        },
      );
      const name =
        team === 'platform-team' ? 'Platform Team' : 'Cloudcore Team';
      expect(await screen.findByTitle(name)).toBeInTheDocument();
    },
  );

  it('names admins when no owning team is available', async () => {
    renderWith({}, { state: 'PENDING_APPROVAL', workflowName: undefined });
    expect(await screen.findByTitle('Admins')).toBeInTheDocument();
  });
});

describe('RequestPage — suspended input team', () => {
  it('names the workflow step approver in the awaiting-input status', async () => {
    renderWith(
      {},
      {
        state: 'AWAITING_INPUT',
        suspendedNodes: [
          {
            id: 'await-approval',
            name: 'await-approval',
            approverGroup: 'group:default/cloudcore',
            inputs: [],
            suppliedOutputs: [],
          },
        ],
      },
    );
    expect(await screen.findByTitle('Cloudcore')).toBeInTheDocument();
  });
});

describe('RequestPage — cleanup approval', () => {
  it('shows saved state in Parameters without opening the review table', async () => {
    renderWith(
      { platform: { cleanup: { enabled: true } } },
      {
        kind: 'DELETE',
        cleanupKey: 'registry/attempt',
        cleanupTargets: [
          {
            resourceName: 'attempt',
            resourceType: 'postgres',
            resourceOwnerRefs: [],
            argoSubmit: {},
            requestJson: { $: 'delete-postgres', configured: false },
          },
        ],
      },
    );
    const params = (await screen.findByText('state-json')).closest('dd');
    expect(params).toHaveTextContent('delete-postgres');
    expect(params).toHaveTextContent('configured');
    expect(params).toHaveTextContent('false');
  });

  it('requires resource review acknowledgement before DELETE starts cleanup workflows', async () => {
    const adminGroup = 'group:default/platform_platform-admins';
    const { requestsApi } = renderWith(
      {
        platform: {
          cleanup: { enabled: true },
          rbac: { adminGroups: [adminGroup] },
        },
      },
      {
        kind: 'DELETE',
        state: 'PENDING_APPROVAL',
        resourceType: 'cleanup-batch',
        resourceName: 'failed-create-1',
        cleanupKey: 'registry/failed-create-1',
        cleanupRequestGroup: 'group:default/payments',
        resourceOwnerRefs: ['group:default/payments'],
        cleanupRequestedAt: '2026-11-24T00:00:00.000Z',
        cleanupTargets: [
          {
            resourceName: 'payments-db',
            resourceType: 'postgres',
            resourceOwnerRefs: ['group:default/payments'],
            argoSubmit: {},
            requestJson: { resource_id: 'db-123' },
          },
        ],
      },
      [adminGroup],
    );

    fireEvent.click(
      await screen.findByRole('button', { name: 'Approve DELETE' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Confirm cleanup DELETE',
    });
    expect(dialog).toHaveTextContent('payments-db');
    expect(
      screen.getByRole('link', { name: 'Review resource and payload' }),
    ).toHaveAttribute('href', '/#cleanup-target-payments-db');
    const deleteButton = screen.getByRole('button', { name: 'DELETE' });
    expect(deleteButton).toBeDisabled();

    fireEvent.click(
      screen.getByLabelText(
        'I reviewed the resources and their DELETE payloads.',
      ),
    );
    expect(deleteButton).toBeEnabled();
    fireEvent.click(deleteButton);
    await waitFor(() =>
      expect(requestsApi.approve).toHaveBeenCalledWith(42, undefined),
    );
  });

  it('requires a workflow name for manual cleanup before requesting DELETE', async () => {
    const admin = 'group:default/platform-admins';
    const { requestsApi } = renderWith(
      {
        platform: {
          cleanup: { enabled: true },
          rbac: { adminGroups: [admin] },
        },
      },
      {
        kind: 'DELETE',
        state: 'PENDING_APPROVAL',
        cleanupKey: 'manual',
        cleanupTargets: [
          {
            resourceName: 'entry',
            resourceType: 'unknown',
            resourceOwnerRefs: [],
            manualState: { value: [] },
            argoSubmit: {},
          },
        ],
      },
      [admin],
    );
    const choice = await screen.findByText('Choose a DELETE workflow');
    expect(screen.getByText('state-json').closest('dd')).toHaveTextContent('[');
    expect(choice.closest('details')).not.toHaveAttribute('open');
    expect(screen.getByText(/missing or invalid/)).toBeVisible();
    fireEvent.click(choice);
    const field = await screen.findByRole('textbox', {
      name: 'DELETE WorkflowTemplate name',
    });
    const button = screen.getByRole('button', { name: 'Request DELETE' });
    expect(button).toBeDisabled();
    fireEvent.change(field, { target: { value: 'delete-stack' } });
    fireEvent.click(button);
    await waitFor(() =>
      expect(requestsApi.requestCleanup).toHaveBeenCalledWith(
        42,
        'delete-stack',
      ),
    );
  });

  it('places Request DELETE in the page header for a project member', async () => {
    const { requestsApi } = renderWith(
      { platform: { cleanup: { enabled: true } } },
      {
        kind: 'DELETE',
        state: 'PENDING_APPROVAL',
        resourceType: 'cleanup-batch',
        resourceName: 'failed-create-1',
        cleanupKey: 'registry/failed-create-1',
        cleanupRequestGroup: 'group:default/payments',
        resourceOwnerRefs: ['group:default/payments'],
        cleanupTargets: [],
      },
      ['group:default/payments'],
    );
    const button = await screen.findByRole('button', {
      name: 'Request DELETE',
    });
    expect(button.closest('.sc-request-head-actions')).not.toBeNull();
    fireEvent.click(button);
    await waitFor(() =>
      expect(requestsApi.requestCleanup).toHaveBeenCalledWith(42),
    );
  });
});

describe('RequestPage — internal action', () => {
  const INTERNAL: Partial<Request> = {
    internalAction: {
      name: 'quota:set',
      params: { project: 'payments', location: 'core/net/eu/a', cpuCores: 64 },
    },
  };

  it('shows the approver what another action will apply as params', async () => {
    renderWith(
      {},
      {
        internalAction: { name: 'demo:x', params: { size: 64 } },
        state: 'PENDING_APPROVAL',
      },
    );
    await waitFor(() =>
      expect(screen.getByText('Applied on approval')).toBeInTheDocument(),
    );
    expect(screen.getByText('demo:x')).toBeInTheDocument();
    expect(screen.getByText('64')).toBeInTheDocument();
  });

  const QUOTA_SET: Partial<Request> = {
    internalAction: {
      name: 'quota:set',
      params: {
        project: 'payments',
        location: 'core/net/eu/a',
        cpuCores: 32,
        memoryGib: 64,
        storageGib: 600,
      },
    },
  };
  const QUOTA_ON = { platform: { quota: { enabled: true } } };
  const configApi = (getQuotas: jest.Mock) => ({
    getQuotaLocations: async () => [{ label: 'eu › a', path: 'core/net/eu/a' }],
    getQuotas,
  });
  const LIVE = jest.fn(async () => [
    {
      location: 'core/net/eu/a',
      label: 'eu › a',
      limits: { cpuCores: 20, memoryGib: 64, storageGib: 500 },
      used: { cpuCores: 1, memoryGib: 1, storageGib: 1, syncedAt: null },
      usageStale: false,
    },
  ]);
  const row = (name: string) =>
    screen.getByRole('row', { name: new RegExp(`^${name}`) });

  it('quotas off: the request opens without the quota panel', async () => {
    const getQuotas = jest.fn();
    renderWith(
      {},
      { ...QUOTA_SET, state: 'PENDING_APPROVAL' },
      [],
      configApi(getQuotas),
    );
    expect(await screen.findByText('Params')).toBeInTheDocument();
    expect(screen.queryByText('quota:set')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('columnheader', { name: 'Now' }),
    ).not.toBeInTheDocument();
    expect(getQuotas).not.toHaveBeenCalled();
  });

  it('pending: compares the live quota ("Now") with the requested values', async () => {
    renderWith(
      QUOTA_ON,
      { ...QUOTA_SET, state: 'PENDING_APPROVAL' },
      [],
      configApi(LIVE),
    );
    expect(
      await screen.findByRole('columnheader', { name: 'Now' }),
    ).toBeInTheDocument();
    expect(screen.getByText('quota:set').closest('b')).toHaveTextContent(
      'Applied on approval · quota:set',
    );
    expect(screen.getByText('eu › a').closest('.sc-muted')).toHaveTextContent(
      'payments · eu › a',
    );
    expect(LIVE).toHaveBeenCalledWith('payments');
    expect(row('CPU')).toHaveTextContent('20 cores');
    expect(row('CPU')).toHaveTextContent('32 cores');
    expect(row('CPU')).toHaveTextContent('▲ +12');
    expect(row('Memory')).toHaveTextContent('no change');
    expect(row('Storage')).toHaveTextContent('▲ +100');
  });

  it('pending: shows only the requested values when the live quota is unreadable', async () => {
    renderWith(
      QUOTA_ON,
      { ...QUOTA_SET, state: 'PENDING_APPROVAL' },
      [],
      configApi(jest.fn().mockRejectedValue(new Error('config API 403'))),
    );
    expect(
      await screen.findByRole('columnheader', { name: 'After' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('columnheader', { name: 'Now' })).toBeNull(),
    );
    expect(row('CPU')).toHaveTextContent('32 cores');
  });

  it('pending: a decrease against the live quota is flagged, not celebrated', async () => {
    const above = jest.fn(async () => [
      {
        location: 'core/net/eu/a',
        label: 'eu › a',
        limits: { cpuCores: 40, memoryGib: 64, storageGib: 500 },
        used: { cpuCores: 1, memoryGib: 1, storageGib: 1, syncedAt: null },
        usageStale: false,
      },
    ]);
    renderWith(
      QUOTA_ON,
      { ...QUOTA_SET, state: 'PENDING_APPROVAL' },
      [],
      configApi(above),
    );
    expect(
      await screen.findByText(
        'The quota already exceeds the requested limit. Approval will fail.',
      ),
    ).toBeInTheDocument();
    const delta = screen.getByText('▼ -8').closest('span');
    expect(delta).toHaveClass('sc-quota-delta-down');
    expect(delta).not.toHaveClass('sc-quota-delta');
    expect(row('CPU')).not.toHaveClass('sc-quota-change-row');
    expect(row('Storage')).toHaveClass('sc-quota-change-row');
  });

  it('succeeded: compares the recorded "Before" with what was applied', async () => {
    const getQuotas = jest.fn();
    renderWith(
      QUOTA_ON,
      {
        ...QUOTA_SET,
        state: 'SUCCEEDED',
        internalResult: {
          before: { cpuCores: 16, memoryGib: 64, storageGib: 500 },
        },
      },
      [],
      configApi(getQuotas),
    );
    expect(
      await screen.findByRole('columnheader', { name: 'Before' }),
    ).toBeInTheDocument();
    expect(row('CPU')).toHaveTextContent('▲ +16');
    expect(getQuotas).not.toHaveBeenCalled();
  });

  it('rejected: shows only what was requested', async () => {
    const getQuotas = jest.fn();
    renderWith(
      QUOTA_ON,
      { ...QUOTA_SET, state: 'REJECTED' },
      [],
      configApi(getQuotas),
    );
    expect(
      await screen.findByRole('columnheader', { name: 'Requested' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Before' })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Now' })).toBeNull();
    expect(screen.queryByText(/▲/)).toBeNull();
    expect(row('CPU')).toHaveTextContent('32 cores');
    expect(getQuotas).not.toHaveBeenCalled();
  });

  it('offers no Argo re-check on a failed internal request', async () => {
    renderWith({}, { ...INTERNAL, state: 'FAILED', error: 'boom' });
    await waitFor(() => expect(screen.getByText(/boom/)).toBeInTheDocument());
    expect(screen.queryByText('Re-check status')).toBeNull();
  });

  it('still offers the re-check on an ordinary failed request', async () => {
    renderWith({}, { state: 'FAILED', error: 'boom' });
    await waitFor(() =>
      expect(screen.getByText('Re-check status')).toBeInTheDocument(),
    );
  });
});
