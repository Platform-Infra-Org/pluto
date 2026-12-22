import type { JsonClient } from './backstageClient';
import { diagnoseFailedRequest } from './requestDiagnostics';

const rows = [
  {
    id: 6,
    kind: 'CREATE',
    state: 'FAILED',
    resourceType: 'database',
    resourceName: 'orders',
    error: 'TLS network error credential=TOPSECRET',
    createdAt: '2026-11-29T12:00:00Z',
    workflowPhase: 'Failed',
    params: { password: 'TOPSECRET' },
  },
  {
    id: 4,
    kind: 'CREATE',
    state: 'FAILED',
    resourceType: 'bucket',
    resourceName: 'logs',
    error: 'Bearer TOPSECRET server exploded',
    createdAt: '2026-11-29T12:00:00Z',
  },
  {
    id: 3,
    kind: 'CREATE',
    state: 'SUCCEEDED',
    resourceName: 'ok',
    createdAt: '2026-11-29T12:00:00Z',
  },
];
function fake({ live = false, deny = false } = {}) {
  const calls: [string, Record<string, unknown> | undefined][] = [];
  const client: JsonClient & { calls: typeof calls } = {
    calls,
    async json(path, params) {
      calls.push([path, params]);
      if (path === '/api/platform-requests/requests' && params?.mine === 1)
        return rows;
      if (path === '/api/platform-requests/requests/6') {
        if (deny) throw Error('403 Bearer TOPSECRET');
        return rows[0];
      }
      if (path === '/api/platform-requests/requests/6/workflow') {
        if (deny) throw Error('401 Bearer TOPSECRET');
        return live
          ? { workflow: { status: { phase: 'Failed', message: 'TOPSECRET' } } }
          : {};
      }
      throw Error('Unexpected/unscoped path');
    },
  };
  return client;
}
test('diagnosis uses only my Requests and returns sanitized evidence with honest limits', async () => {
  const c = fake();
  const x = await diagnoseFailedRequest(c, 6);
  expect(x.diagnosis.category).toBe('CONNECTIVITY');
  expect(x.sources.argo).toBe('not_checked');
  expect(x.sources.scaffolder).toBe('not_checked');
  expect(c.calls.map(v => v[0])).toStrictEqual([
    '/api/platform-requests/requests',
  ]);
  expect(JSON.stringify(x)).not.toMatch(
    /TOPSECRET|TLS network error|params|password/,
  );
});
test('unknown failure is never asserted as verified root cause', async () => {
  const x = await diagnoseFailedRequest(fake(), 4);
  expect(x.diagnosis.confidence).toBe('low');
  expect(x.diagnosis.category).toBe('UNKNOWN');
  expect(x.limitations.join(' ')).toMatch(/root-cause/);
});
test('non-failed request is not misdiagnosed', async () => {
  const x = await diagnoseFailedRequest(fake(), 3);
  expect(x.diagnosis.status).toBe('NOT_FAILED');
  expect(x.diagnosis.category).toBe(null);
});
test('other users requests cannot be probed through workflow endpoint', async () => {
  const c = fake({ live: true });
  await expect(
    diagnoseFailedRequest(c, 222, { deepRead: true }),
  ).rejects.toThrow(/not found among your own/);
  expect(c.calls.length).toBe(1);
});
test('optional hardened workflow lookup emits only whitelisted states and never text', async () => {
  const c = fake({ live: true });
  const x = await diagnoseFailedRequest(c, 6, { deepRead: true });
  expect(x.sources.argo).toBe('tracked_via_pluto');
  expect(x.evidence.at(-1)?.value).toBe('Failed');
  expect(JSON.stringify(x)).not.toMatch(/TOPSECRET/);
});
test('details authorization and network errors fail safely with no data exposure', async () => {
  const x = await diagnoseFailedRequest(fake({ deny: true }), 6, {
    deepRead: true,
  });
  expect(x.sources.argo).toBe('not_checked');
  expect(x.limitations.join(' ')).toMatch(/unavailable/);
  expect(JSON.stringify(x)).not.toMatch(/TOPSECRET/);
});

test('authorized detail raises confidence category without leaking error content', async () => {
  const client: JsonClient = {
    async json(path, params) {
      if (path === '/api/platform-requests/requests' && params?.mine === 1)
        return rows;
      if (path === '/api/platform-requests/requests/4')
        return { ...rows[1], error: 'Permission denied Bearer TOPSECRET' };
      if (path === '/api/platform-requests/requests/4/workflow')
        return { status: { phase: 'Failed' } };
      throw Error('unknown');
    },
  };
  const x = await diagnoseFailedRequest(client, 4, { deepRead: true });
  expect(x.diagnosis.category).toBe('PERMISSION');
  expect(x.diagnosis.confidence).toBe('medium');
  expect(JSON.stringify(x)).not.toMatch(/TOPSECRET/);
});

test('mismatched deep detail never triggers a workflow lookup', async () => {
  const calls: string[] = [];
  const client: JsonClient = {
    async json(path, params) {
      calls.push(path);
      if (path === '/api/platform-requests/requests' && params?.mine === 1)
        return rows;
      if (path === '/api/platform-requests/requests/6')
        return { id: 999, state: 'FAILED', error: 'permission denied' };
      throw Error('Workflow must not be queried after mismatch');
    },
  };
  const x = await diagnoseFailedRequest(client, 6, { deepRead: true });
  expect(calls).toStrictEqual([
    '/api/platform-requests/requests',
    '/api/platform-requests/requests/6',
  ]);
  expect(x.sources.argo).toBe('not_checked');
  expect(x.diagnosis.category).toBe('CONNECTIVITY');
});
