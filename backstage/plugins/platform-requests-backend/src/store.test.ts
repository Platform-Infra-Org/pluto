import {
  mockServices,
  TestDatabaseId,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { RequestsStore } from './store';
import { applyDecision } from './stateMachine';

jest.setTimeout(60_000);

describe('RequestsStore', () => {
  it('adopts owner metadata only for an unsubmitted, unreviewed cleanup and exposes it to the owning group', async () => {
    const store = await createStore('SQLITE_3');
    const create = (key: string) =>
      store.create({
        kind: 'DELETE',
        resourceType: 'vm',
        resourceName: key,
        requester: 'importer',
        cleanupKey: key,
        cleanupPayloadHash: 'old',
      });
    const fresh = await create('fresh');
    expect(
      await store.adoptCleanupRequestGroup(
        fresh.id,
        'group:default/payments',
        'new',
      ),
    ).toBe(true);
    expect((await store.get(fresh.id))?.cleanupRequestGroup).toBe(
      'group:default/payments',
    );
    expect(
      (await store.list({ ownerGroups: ['group:default/payments'] })).map(
        row => row.id,
      ),
    ).toContain(fresh.id);
    expect(
      await store.adoptCleanupRequestGroup(
        fresh.id,
        'group:default/checkout',
        'other',
      ),
    ).toBe(false);
    const submitted = await create('submitted');
    await store.requestCleanup(submitted.id, 'pat');
    expect(
      await store.adoptCleanupRequestGroup(
        submitted.id,
        'group:default/payments',
        'new',
      ),
    ).toBe(false);
    const reviewed = await create('reviewed');
    await store.addApproval(reviewed.id, {
      approver: 'admin',
      decision: 'approve',
      at: new Date().toISOString(),
    });
    expect(
      await store.adoptCleanupRequestGroup(
        reviewed.id,
        'group:default/payments',
        'new',
      ),
    ).toBe(false);
  });

  it('does not expose a historical child to other projects inherited from its parent batch', async () => {
    const store = await createStore('SQLITE_3');
    const targets = [
      {
        resourceName: 'vm-a',
        resourceType: 'vm',
        resourceOwnerRefs: ['group:default/a'],
        argoSubmit: { workflowTemplate: 'delete-vm' },
      },
      {
        resourceName: 'vm-b',
        resourceType: 'vm',
        resourceOwnerRefs: ['group:default/b'],
        argoSubmit: { workflowTemplate: 'delete-vm' },
      },
    ];
    const parent = await store.create({
      kind: 'DELETE',
      cleanupKey: 'batch/legacy-child',
      cleanupTargets: targets,
      resourceType: 'cleanup-batch',
      resourceName: 'vm-a, vm-b',
      requester: 'importer',
      resourceOwnerRefs: [
        'group:default/a',
        'group:default/b',
        'group:default/service',
      ],
    });
    const child = await store.create({
      kind: 'DELETE',
      cleanupKey: `cleanup-child:${parent.id}:vm-a`,
      parentCleanupId: parent.id,
      resourceType: 'vm',
      resourceName: 'vm-a',
      requester: 'importer',
      resourceOwnerRefs: [
        'group:default/a',
        'group:default/b',
        'group:default/service',
      ],
    });
    expect(child.resourceOwnerRefs).toEqual(['group:default/a']);
    expect((await store.get(parent.id))?.resourceOwnerRefs).toEqual([
      'group:default/a',
      'group:default/b',
    ]);
  });

  it('makes cleanup visible to the original requester, resource user/group owners, and Template owning team', async () => {
    const store = await createStore('SQLITE_3');
    const row = await store.create({
      kind: 'DELETE',
      cleanupKey: 'new/owners',
      resourceName: 'parent',
      resourceType: 'vm',
      requester: 'cleanup-registry:argo-workflows/cleanup-registry',
      resourceRequester: 'alice',
      ownerGroup: 'group:default/service',
      resourceOwnerRefs: ['user:default/bob', 'group:default/cloudcore'],
    });
    for (const actor of ['alice', 'bob']) {
      expect((await store.list({ requester: actor })).map(r => r.id)).toContain(
        row.id,
      );
    }
    for (const group of ['group:default/cloudcore', 'group:default/service']) {
      expect(
        (await store.list({ ownerGroups: [group] })).map(r => r.id),
      ).toContain(row.id);
    }
    expect(
      await store.list({
        visibleTo: { requester: 'outsider', ownerGroups: [] },
      }),
    ).toEqual([]);
  });

  it('keeps importer and original requester separate, including personal/team queries', async () => {
    const store = await createStore('SQLITE_3');
    const source = await store.create({
      kind: 'CREATE',
      resourceType: 'virtual-machine',
      resourceName: 'client-portal',
      requester: 'casey',
    });
    await store.setState(source.id, 'SUCCEEDED');
    expect(await store.creationRequests('virtual-machine')).toHaveLength(1);
    const body = {
      kind: 'DELETE' as const,
      cleanupKey: 'registry/client-portal',
      resourceType: 'virtual-machine',
      resourceName: 'client-portal',
      requester: 'admin',
    };
    const pending = await store.create(body);
    const linked = await store.create({
      ...body,
      sourceRequestId: source.id,
      resourceRequester: 'casey',
    });
    expect(linked.id).toBe(pending.id);
    expect(linked.requester).toBe('admin');
    expect(linked.resourceRequester).toBe('casey');
    expect(linked.sourceRequestId).toBe(source.id);
    expect((await store.list({ requester: 'casey' })).map(r => r.id)).toContain(
      linked.id,
    );
    expect(
      (
        await store.list({ visibleTo: { requester: 'casey', ownerGroups: [] } })
      ).map(r => r.id),
    ).toContain(linked.id);
    const unchanged = await store.create({
      ...body,
      sourceRequestId: 999,
      resourceRequester: 'attacker',
    });
    expect(unchanged.sourceRequestId).toBe(source.id);
    expect(unchanged.resourceRequester).toBe('casey');
  });

  it('does not rewrite provenance after an approval has been recorded', async () => {
    const store = await createStore('SQLITE_3');
    const body = {
      kind: 'DELETE' as const,
      cleanupKey: 'registry/reviewed',
      resourceType: 'vm',
      resourceName: 'vm',
      requester: 'admin',
    };
    const row = await store.create(body);
    await store.addApproval(row.id, {
      approver: 'owner',
      decision: 'approve',
      at: new Date().toISOString(),
    });
    const again = await store.create({
      ...body,
      sourceRequestId: 123,
      resourceRequester: 'casey',
    });
    expect(again.resourceRequester).toBeUndefined();
  });

  it('deduplicates concurrent cleanup imports without changing the approved snapshot', async () => {
    const store = await createStore('SQLITE_3');
    const body = {
      kind: 'DELETE' as const,
      resourceType: 'lab-postgres',
      resourceName: 'lab-postgres',
      requester: 'admin',
      cleanupKey: 'lab/registry/key',
      params: { 'state-json': { $: 'lab-postgres' } },
    };
    const results = await Promise.all([store.create(body), store.create(body)]);
    expect(results[0].id).toBe(results[1].id);
    await store.setState(results[0].id, 'REJECTED');
    const again = await store.create({ ...body, params: { changed: true } });
    expect(again.state).toBe('REJECTED');
    expect(again.params).toEqual(body.params);
    expect(await store.list()).toHaveLength(1);
  });

  // ponytail: SQLite only — docker PG/MySQL made the suite 195s and flaky.
  // The store is portable knex (unsigned FK); point this at PG when it matters.
  const databases = TestDatabases.create({ disableDocker: true });

  async function createStore(databaseId: TestDatabaseId) {
    const knex = await databases.init(databaseId);
    const database = mockServices.database({ knex });
    return RequestsStore.create(database);
  }

  it.each(databases.eachSupportedId())(
    'applies concurrent decisions one after the other, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      const decide = async (id: number, who: string) => {
        const base = (await store.get(id))!;
        return store.recordDecision(id, current =>
          applyDecision({ ...base, ...current }, who, 'approve', {
            isAdmin: true,
            approverInGroup: () => false,
          }),
        );
      };
      let request = await store.create({
        kind: 'CREATE',
        resourceType: 'vm',
        resourceName: 'single',
        requester: 'alice',
      });
      // Two approvals at once: exactly one wins, the other sees APPROVED.
      const single = await Promise.allSettled([
        decide(request.id, 'bob'),
        decide(request.id, 'carol'),
      ]);
      expect(single.map(r => r.status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
      expect((await store.get(request.id))?.approvals).toHaveLength(1);

      // Two of two at once: each sees the other's approval, so it completes.
      request = await store.create({
        kind: 'CREATE',
        resourceType: 'vm',
        resourceName: 'two',
        requester: 'alice',
        policy: { mode: 'N_OF_M', n: 2 },
      });
      await Promise.all([
        decide(request.id, 'bob'),
        decide(request.id, 'carol'),
      ]);
      expect((await store.get(request.id))?.state).toBe('APPROVED');
    },
  );

  it.each(databases.eachSupportedId())(
    'round-trips an internal action result, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      const created = await store.create({
        kind: 'CREATE',
        resourceType: 'quota',
        resourceName: 'quota-payments',
        requester: 'alice',
        internalAction: { name: 'quota:set', params: { cpuCores: 4 } },
      });
      expect(created.internalResult).toBeUndefined();
      const before = { cpuCores: 2, memoryGib: 8, storageGib: 50 };
      await store.setInternalResult(created.id, { before });
      expect((await store.get(created.id))!.internalResult).toEqual({ before });
    },
  );

  it.each(databases.eachSupportedId())(
    'round-trips create/get/list/approvals/state/workflow, %p',
    async databaseId => {
      const store = await createStore(databaseId);

      const created = await store.create({
        kind: 'CREATE',
        resourceType: 'bucket',
        resourceName: 'data',
        params: { region: 'eu', size: 10 },
        policy: { mode: 'N_OF_M', n: 2 },
        requester: 'alice',
      });

      expect(created.id).toEqual(expect.any(Number));
      expect(created.state).toBe('PENDING_APPROVAL');
      expect(created.params).toEqual({ region: 'eu', size: 10 });
      expect(created.policy).toEqual({ mode: 'N_OF_M', n: 2 });
      expect(created.approvals).toEqual([]);

      const fetched = await store.get(created.id);
      expect(fetched).toEqual(created);

      // defaults when params/policy absent
      const defaulted = await store.create({
        kind: 'DELETE',
        resourceType: 'bucket',
        resourceName: 'gone',
        requester: 'bob',
      });
      expect(defaulted.params).toEqual({});
      expect(defaulted.policy).toEqual({ mode: 'SINGLE' });

      // list + filters
      expect((await store.list()).map(r => r.id)).toEqual([
        created.id,
        defaulted.id,
      ]);
      expect((await store.list({ requester: 'alice' })).map(r => r.id)).toEqual(
        [created.id],
      );
      expect((await store.list({ state: 'PENDING_APPROVAL' })).length).toBe(2);

      // approvals append + get returns them
      await store.addApproval(created.id, {
        approver: 'carol',
        decision: 'approve',
        note: 'ok',
        at: '2026-02-02T00:00:00.000Z',
      });
      const withApproval = await store.get(created.id);
      expect(withApproval!.approvals).toEqual([
        {
          approver: 'carol',
          decision: 'approve',
          note: 'ok',
          at: '2026-02-02T00:00:00.000Z',
        },
      ]);

      // setState persists
      await store.setState(created.id, 'APPROVED');
      expect((await store.get(created.id))!.state).toBe('APPROVED');

      // setWorkflow persists
      await store.setWorkflow(created.id, {
        name: 'wf-1',
        phase: 'Running',
      });
      const withWorkflow = await store.get(created.id);
      expect(withWorkflow!.workflowName).toBe('wf-1');
      expect(withWorkflow!.workflowPhase).toBe('Running');

      await store.setWorkflow(created.id, { error: 'boom' });
      expect((await store.get(created.id))!.error).toBe('boom');

      // argoSubmit round-trips, and setWorkflow persists the namespace.
      const withSpec = await store.create({
        kind: 'CREATE',
        resourceType: 'demo',
        resourceName: 'thing',
        argoSubmit: {
          namespace: 'team-a',
          workflowTemplate: 'tpl',
          parameters: { request: '${{ paramsJson }}' },
          labels: { owner: '${{ requester }}' },
        },
        requester: 'dave',
      });
      expect(withSpec.argoSubmit).toEqual({
        namespace: 'team-a',
        workflowTemplate: 'tpl',
        parameters: { request: '${{ paramsJson }}' },
        labels: { owner: '${{ requester }}' },
      });
      // absent argoSubmit stays undefined
      expect(created.argoSubmit).toBeUndefined();

      await store.setWorkflow(withSpec.id, {
        name: 'wf-9',
        namespace: 'team-a',
      });
      const routed = await store.get(withSpec.id);
      expect(routed!.workflowName).toBe('wf-9');
      expect(routed!.workflowNamespace).toBe('team-a');

      expect(await store.get(9999)).toBeUndefined();
    },
  );

  it.each(databases.eachSupportedId())(
    'expires stale pending requests and clears their held secret, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      const old = await store.create({
        kind: 'CREATE',
        resourceType: 'postgres',
        resourceName: 'old',
        params: {},
        policy: { mode: 'SINGLE' },
        requester: 'user:default/sam',
        secretEnc: 'cipher-text',
      });
      const fresh = await store.create({
        kind: 'CREATE',
        resourceType: 'postgres',
        resourceName: 'fresh',
        params: {},
        policy: { mode: 'SINGLE' },
        requester: 'user:default/sam',
      });

      await store.testOnlySetUpdatedAt(old.id, '2020-01-01T00:00:00.000Z');

      expect(await store.expireStale('2026-01-01T00:00:00.000Z')).toBe(1);
      expect((await store.get(old.id))!.state).toBe('EXPIRED');
      expect((await store.get(fresh.id))!.state).toBe('PENDING_APPROVAL');
      // The held secret must not outlive the decision.
      expect(await store.getSecretEnc(old.id)).toBeUndefined();
    },
  );

  it.each(databases.eachSupportedId())(
    'deletes terminal requests with their approvals, and nothing else, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      const rejected = await store.create({
        kind: 'CREATE',
        resourceType: 'postgres',
        resourceName: 'gone',
        params: {},
        policy: { mode: 'SINGLE' },
        requester: 'user:default/sam',
      });
      await store.addApproval(rejected.id, {
        approver: 'user:default/admin',
        decision: 'reject',
        at: new Date().toISOString(),
      });
      await store.setState(rejected.id, 'REJECTED');
      await store.testOnlySetUpdatedAt(rejected.id, '2020-01-01T00:00:00.000Z');

      const inProgress = await store.create({
        kind: 'CREATE',
        resourceType: 'postgres',
        resourceName: 'live',
        params: {},
        policy: { mode: 'SINGLE' },
        requester: 'user:default/sam',
      });
      await store.setState(inProgress.id, 'IN_PROGRESS');
      await store.testOnlySetUpdatedAt(
        inProgress.id,
        '2020-01-01T00:00:00.000Z',
      );

      expect(
        await store.deleteTerminalBefore(
          'REJECTED',
          '2026-01-01T00:00:00.000Z',
          500,
        ),
      ).toBe(1);
      expect(await store.get(rejected.id)).toBeUndefined();
      // Same age, different state: untouched.
      expect((await store.get(inProgress.id))!.state).toBe('IN_PROGRESS');
      // The approval went with it.
      expect(await store.testOnlyCountApprovals(rejected.id)).toBe(0);
    },
  );

  it.each(databases.eachSupportedId())(
    'honours the batch limit, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      for (let i = 0; i < 5; i++) {
        const r = await store.create({
          kind: 'CREATE',
          resourceType: 'postgres',
          resourceName: `r${i}`,
          params: {},
          policy: { mode: 'SINGLE' },
          requester: 'user:default/sam',
        });
        await store.setState(r.id, 'REJECTED');
        await store.testOnlySetUpdatedAt(r.id, '2020-01-01T00:00:00.000Z');
      }
      expect(
        await store.deleteTerminalBefore(
          'REJECTED',
          '2026-01-01T00:00:00.000Z',
          2,
        ),
      ).toBe(2);
      expect(
        await store.deleteTerminalBefore(
          'REJECTED',
          '2026-01-01T00:00:00.000Z',
          500,
        ),
      ).toBe(3);
    },
  );

  it.each(databases.eachSupportedId())(
    'clears the failure reason when a request succeeds, %p',
    async databaseId => {
      // A retried workflow reaches SUCCEEDED straight from FAILED. Leaving the
      // old reason on the row is not a UI problem — the API served it too.
      const store = await createStore(databaseId);
      const r = await store.create({
        kind: 'CREATE',
        resourceType: 'bucket',
        resourceName: 'data',
        requester: 'alice',
      });

      await store.setWorkflow(r.id, { error: 'boom' });
      await store.setState(r.id, 'FAILED');
      expect((await store.get(r.id))?.error).toBe('boom');

      await store.setState(r.id, 'SUCCEEDED');
      expect((await store.get(r.id))?.error).toBeUndefined();
    },
  );

  it.each(databases.eachSupportedId())(
    'round-trips a setting and reports absent as undefined, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      expect(await store.getSetting('maintenance')).toBeUndefined();
      await store.setSetting('maintenance', 'true');
      expect(await store.getSetting('maintenance')).toBe('true');
      await store.setSetting('maintenance', 'false');
      expect(await store.getSetting('maintenance')).toBe('false');
    },
  );

  it.each(databases.eachSupportedId())(
    'leaves the failure reason alone on every other transition, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      const r = await store.create({
        kind: 'CREATE',
        resourceType: 'bucket',
        resourceName: 'data',
        requester: 'alice',
      });

      await store.setWorkflow(r.id, { error: 'boom' });
      await store.setState(r.id, 'FAILED');
      await store.setState(r.id, 'IN_PROGRESS');
      expect((await store.get(r.id))?.error).toBe('boom');
    },
  );

  it.each(databases.eachSupportedId())(
    'puts gate teams in team scope, and keeps them there after resume, %p',
    async databaseId => {
      const store = await createStore(databaseId);
      const payments = 'group:default/payments';
      const node = (id: string, approverGroup?: string) => ({
        id,
        name: id,
        approverGroup,
        inputs: [],
        suppliedOutputs: [],
      });
      const gated = await store.create({
        kind: 'CREATE',
        resourceType: 'team-gates',
        resourceName: 'g',
        requester: 'sam',
        ownerGroup: 'group:default/checkout',
      });
      const other = await store.create({
        kind: 'CREATE',
        resourceType: 'team-gates',
        resourceName: 'o',
        requester: 'sam',
        ownerGroup: 'group:default/checkout',
      });
      const ids = (rs: { id: number }[]) => rs.map(r => r.id);

      expect(ids(await store.list({ ownerGroups: [payments] }))).toEqual([]);

      // Named (trimmed, deduped), unannotated and empty-annotated gates:
      // only the named one puts a team in scope.
      await store.setWorkflow(gated.id, {
        suspendedNodes: [
          node('a', ` ${payments} `),
          node('b', payments),
          node('c'),
          node('d', ''),
        ],
      });
      expect(ids(await store.list({ ownerGroups: [payments] }))).toEqual([
        gated.id,
      ]);
      expect(
        ids(
          await store.list({
            visibleTo: { requester: 'pat', ownerGroups: [payments] },
          }),
        ),
      ).toEqual([gated.id]);
      // The owning team still sees both; the gate does not narrow it.
      expect(
        ids(await store.list({ ownerGroups: ['group:default/checkout'] })),
      ).toEqual([gated.id, other.id]);

      // Resumed: the cache empties, the team keeps the request.
      await store.setWorkflow(gated.id, { suspendedNodes: [] });
      expect(ids(await store.list({ ownerGroups: [payments] }))).toEqual([
        gated.id,
      ]);

      // Both delete paths take the gate rows with them (the FK would refuse
      // the request delete otherwise).
      await store.setWorkflow(other.id, {
        suspendedNodes: [node('x', payments)],
      });
      await expect(store.deleteById(gated.id)).resolves.toBe(1);
      await store.setState(other.id, 'SUCCEEDED');
      await store.testOnlySetUpdatedAt(other.id, '2000-01-01T00:00:00.000Z');
      await expect(
        store.deleteTerminalBefore('SUCCEEDED', '2001-01-01T00:00:00.000Z', 10),
      ).resolves.toBe(1);
      expect(ids(await store.list({ ownerGroups: [payments] }))).toEqual([]);
    },
  );
});
