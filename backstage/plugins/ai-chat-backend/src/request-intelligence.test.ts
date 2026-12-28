import { historyReport, simulationReport } from './conversation-operations';
import { presentSelfServiceView } from './request-intelligence';

const HEBREW = /[\u0590-\u05FF]/;

const request = {
  id: 1,
  state: 'FAILED',
  resourceType: 'vm',
  resourceName: 'demo',
};
const counts = { SUCCEEDED: 2, FAILED: 1 };

const cards: [name: string, payload: Record<string, unknown>][] = [
  [
    'list_my_requests',
    { requests: [request], matched: 1, filter: { lastDays: 7 } },
  ],
  [
    'list_visible_requests',
    { requests: [request], filter: { olderThanHours: 5 } },
  ],
  [
    'diagnose_failed_request',
    { request, diagnosis: { status: 'FAILED', category: 'TIMEOUT' } },
  ],
  [
    'get_team_overview',
    {
      kind: 'team',
      group: { ref: 'group:default/a' },
      scope: 'admin',
      members: { matched: 3, countExact: false },
      requests: { matched: 3, countExact: true, counts },
      quota: { matched: 1, summary: {} },
    },
  ],
  [
    'get_team_overview',
    {
      kind: 'team',
      group: { ref: 'group:default/a' },
      requests: null,
      quota: null,
    },
  ],
  [
    'get_quota_summary',
    {
      kind: 'quota',
      project: 'p',
      matched: 1,
      summary: {},
      items: [
        {
          project: 'p',
          label: 'l',
          freshness: 'stale',
          syncedAt: '2026-01-01T00:00:00Z',
          orphanLocation: true,
          dimensions: {
            cpuCores: { used: 1, limit: 2, status: 'near', remaining: 1 },
          },
        },
      ],
    },
  ],
  [
    'get_quota_summary',
    { kind: 'quota', scope: 'admin', items: [{ project: 'p', label: 'l' }] },
  ],
  ['list_quota_projects', { kind: 'projects', items: [{ project: 'p' }] }],
  [
    'list_catalog_identities',
    { kind: 'directory', entityKind: 'group', items: [] },
  ],
  [
    'list_catalog_identities',
    { kind: 'directory', groupRef: 'group:default/a', items: [] },
  ],
  ['get_my_access', { kind: 'access', userRef: 'user:default/a', admin: 'no' }],
];

describe.each(['en', 'he'] as const)('evidence cards in %s', language => {
  const check = (view: unknown) => {
    expect(view).toBeDefined();
    expect(HEBREW.test(JSON.stringify(view))).toBe(language === 'he');
  };

  // eslint-disable-next-line jest/expect-expect -- check() asserts
  it.each(cards)('%s', (name, payload) => {
    check(presentSelfServiceView(name, payload, language));
  });

  it('keeps request state names as recorded', () => {
    const team = JSON.stringify(
      presentSelfServiceView(cards[3][0], cards[3][1], language),
    );
    expect(team).toContain('SUCCEEDED: 2');
    expect(team).toContain('FAILED: 1');
  });

  // eslint-disable-next-line jest/expect-expect -- check() asserts
  it('writes the history and simulation cards', async () => {
    const io = {
      isAdmin: async () => false,
      get: async (service: string) =>
        service === 'config'
          ? {
              project: 'p',
              quotas: [{ location: 'l', limits: { cpuCores: 4 }, used: {} }],
            }
          : [
              {
                id: 1,
                state: 'APPROVED',
                approvals: [{ decision: 'approve', approver: 'a' }],
              },
            ],
    };
    check((await historyReport(io, 'visible', undefined, language)).card);
    check((await historyReport(io, 'visible', 1, language)).card);
    const input = {
      project: 'p',
      location: 'l',
      metric: 'cpuCores',
      value: 2,
    };
    check((await simulationReport(io, input, language)).card);
  });
});
