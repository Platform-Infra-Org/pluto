import type { JsonClient } from './backstageClient';
import {
  listMyRequests,
  listActionableRequests,
  getMyRequestStatus,
} from './selfService';

const rows = Array.from({ length: 75 }, (_, i) => ({
  id: i + 1,
  state: i % 3 === 0 ? 'FAILED' : 'PENDING_APPROVAL',
  kind: 'CREATE',
  resourceName: 'private-resource',
  resourceType: 'db',
  createdAt: i < 60 ? '2026-12-18T12:00:00Z' : '2026-12-01T12:00:00Z',
  updatedAt: '2026-12-19T00:00:00Z',
  ownerGroup: 'group:default/team-one',
  policy: { mode: 'N_OF_M', n: 2 },
  approvals: [
    { decision: 'approve', approver: 'private-person', note: 'SECRET_NOTE' },
    { decision: 'approve', approver: 'PRIVATE-PERSON', note: 'SECRET_NOTE' },
  ],
  params: { password: 'DO_NOT_EXPORT' },
  error: 'DO_NOT_EXPORT',
  internalAction: undefined,
  suspendedNodes: [
    {
      approverGroup: 'group:default/finance',
      inputs: [{ name: 'secret', value: 'DO_NOT_EXPORT' }],
      suppliedOutputs: [{ required: true, default: 'DO_NOT_EXPORT' }],
    },
    { approverGroup: '', inputs: [] },
  ],
}));
const calls: { path: string; params?: Record<string, unknown> }[] = [];
const client: JsonClient = {
  json: async (path, params) => {
    calls.push({ path, params });
    expect(path).toBe('/api/platform-requests/requests');
    if (params?.mine === 1) return rows;
    if (params?.scope === 'actionable') return rows.slice(0, 4);
    throw Error('scope violation');
  },
};
test('counts computed before pagination over exact scoped date range and state filter', async () => {
  const r = await listMyRequests(client, {
    from: '2026-12-18',
    to: '2026-12-18',
    maxResults: 7,
    offset: 7,
  });
  expect(r.matched).toBe(60);
  expect(r.counts.FAILED).toBe(20);
  expect(r.counts.PENDING_APPROVAL).toBe(40);
  expect(r.requests.length).toBe(7);
  expect(r.requests[0].id).toBe(53);
  expect(r.nextOffset).toBe(14);
  expect(r.countExact).toBe(true);
  expect(calls.at(-1)?.params).toStrictEqual({ mine: 1 });
  const f = await listMyRequests(client, { states: ['FAILED'], maxResults: 2 });
  expect(f.matched).toBe(25);
  expect(f.counts.PENDING_APPROVAL).toBe(0);
});
test('distinct approvals, role separation and gate scope; secrets/notes/approver identities never exported', async () => {
  const { request: r } = await getMyRequestStatus(client, 1);
  expect(r.approval).toStrictEqual({
    mode: 'N_OF_M',
    required: 2,
    granted: 1,
    remaining: 1,
    rejected: false,
  });
  expect(r.ownerGroup).toBe('group:default/team-one');
  expect(r.gates?.steps[0].group).toBe('group:default/finance');
  expect(r.gates?.steps[1].scope).toBe('admin_only');
  expect(r.gates?.steps[0].requiredInputs).toBe(1);
  expect(JSON.stringify(r)).not.toMatch(
    /DO_NOT_EXPORT|SECRET_NOTE|private-person|PRIVATE-PERSON/,
  );
});
test('action queue uses only authorized scope; absent and out-of-scope IDs never call detail', async () => {
  const q = await listActionableRequests(client, { maxResults: 2 });
  expect(q.scope).toBe('actionable');
  expect(q.matched).toBe(4);
  expect(calls.at(-1)?.params).toStrictEqual({ scope: 'actionable' });
  await expect(getMyRequestStatus(client, 1000)).rejects.toThrow(/not found/);
  expect(calls.at(-1)?.params).toStrictEqual({ mine: 1 });
});
test('invalid date/state/paging rejected rather than widened and missing dates qualify counts', async () => {
  for (const query of [
    { from: '2026-02-30' },
    { lastDays: 7, from: '2026-12-01' },
    { state: 'FAILED', states: ['FAILED'] },
    { offset: -1 },
    { from: '2026-12-19', to: '2026-12-18' },
  ])
    await expect(listMyRequests(client, query)).rejects.toThrow();
  const res = await listMyRequests(
    { json: async () => [{ ...rows[0], createdAt: undefined }, rows[1]] },
    { from: '2026-12-18' },
  );
  expect(res.matched).toBe(1);
  expect(res.countExact).toBe(false);
  expect(res.unknownDates).toBe(1);
});
