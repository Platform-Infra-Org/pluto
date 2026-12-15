import { createNotifier } from './notifications';

const logger = {
  warn: jest.fn(),
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  child: jest.fn(),
} as any;

const DEFAULT_ADMINS = ['group:default/platform-admins'];

const request = (extra: Record<string, unknown> = {}) =>
  ({
    id: 1,
    kind: 'CREATE',
    resourceType: 'postgres',
    resourceName: 'db-a',
    requester: 'alice',
    ...extra,
  } as any);

const notifierWith = (
  adminGroups = DEFAULT_ADMINS,
  namespace?: string,
  requesterDisplayName?: (requester: string) => Promise<string | undefined>,
  resourceTypeDisplayName?: (
    resourceType: string,
  ) => Promise<string | undefined>,
) => {
  const send = jest.fn().mockResolvedValue(undefined);
  return {
    send,
    notify: createNotifier(
      { send } as any,
      logger,
      adminGroups,
      namespace,
      requesterDisplayName,
      resourceTypeDisplayName,
    ),
  };
};

/** The entityRefs of the single send() call, always as an array. */
const recipientsOf = (send: jest.Mock): string[] => {
  const ref = send.mock.calls[0][0].recipients.entityRef;
  return Array.isArray(ref) ? ref : [ref];
};

beforeEach(() => jest.clearAllMocks());

describe('approvalNeeded recipients', () => {
  it('notifies the default admin group when nothing is configured', async () => {
    const { send, notify } = notifierWith();
    await notify.approvalNeeded(request());
    expect(recipientsOf(send)).toEqual(['group:default/platform-admins']);
  });

  it('notifies the configured admin groups, not the old hardcoded literal', async () => {
    const { send, notify } = notifierWith([
      'group:default/sre',
      'group:default/leads',
    ]);
    await notify.approvalNeeded(request());
    expect(recipientsOf(send)).toEqual([
      'group:default/sre',
      'group:default/leads',
    ]);
    expect(recipientsOf(send)).not.toContain('group:default/platform-admins');
  });

  it('includes the owning team — the people the gate actually lets approve', async () => {
    const { send, notify } = notifierWith();
    await notify.approvalNeeded(
      request({ ownerGroup: 'group:default/team-a' }),
    );
    expect(recipientsOf(send)).toEqual([
      'group:default/platform-admins',
      'group:default/team-a',
    ]);
    expect(send.mock.calls[0][0].payload).toMatchObject({
      title: 'Approval required · Postgres',
      description:
        'Request #1 · Postgres · Requested by Alice · Waiting for Team A',
    });
  });

  it('uses the requester catalog display name in the notification', async () => {
    const { send, notify } = notifierWith(
      DEFAULT_ADMINS,
      undefined,
      async () => 'Alice Example',
    );
    await notify.approvalNeeded(request());
    expect(send.mock.calls[0][0].payload.description).toContain(
      'Requested by Alice Example',
    );
  });

  it('uses the catalog template title instead of the stored resource name', async () => {
    const { send, notify } = notifierWith(
      DEFAULT_ADMINS,
      undefined,
      undefined,
      async () => 'No OS Virtual Machine',
    );
    await notify.approvalNeeded(
      request({
        resourceType: 'no-os-virtual-machine',
        resourceName: 'no-os-virtual-machine-group:default/platform',
        ownerGroup: 'group:default/cloudcore',
      }),
    );
    expect(send.mock.calls[0][0].payload.description).toBe(
      'Request #1 · No OS Virtual Machine · Requested by Alice · Waiting for Cloudcore',
    );
  });

  it('sends once to an owning team that is also an admin group', async () => {
    const { send, notify } = notifierWith(['group:default/team-a']);
    await notify.approvalNeeded(
      request({ ownerGroup: 'group:default/team-a' }),
    );
    expect(send).toHaveBeenCalledTimes(1);
    expect(recipientsOf(send)).toEqual(['group:default/team-a']);
  });

  it('falls back to admins only on an admin-only request', async () => {
    const { send, notify } = notifierWith();
    await notify.approvalNeeded(request({ ownerGroup: undefined }));
    expect(recipientsOf(send)).toEqual(['group:default/platform-admins']);
  });

  it('logs and does not throw when send rejects', async () => {
    const send = jest.fn().mockRejectedValue(new Error('notifications down'));
    const notify = createNotifier({ send } as any, logger, DEFAULT_ADMINS);
    await expect(notify.approvalNeeded(request())).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('notify approvalNeeded failed for 1'),
    );
  });
});

describe('requester recipients honour the configured namespace', () => {
  it('uses the default namespace when none is given', async () => {
    const { send, notify } = notifierWith();
    await notify.finished(request(), true);
    expect(recipientsOf(send)).toEqual(['user:default/alice']);
  });

  it('uses a non-default namespace for decided and finished alike', async () => {
    const { send, notify } = notifierWith(DEFAULT_ADMINS, 'acme');
    await notify.decided(request({ state: 'REJECTED' }));
    expect(recipientsOf(send)).toEqual(['user:acme/alice']);

    send.mockClear();
    await notify.finished(request(), false);
    expect(recipientsOf(send)).toEqual(['user:acme/alice']);
  });

  // An internal action (or a failed submit) ends inside the decision, so the
  // poller never sends `finished` — `decided` must, with the same wording.
  it.each([
    ['SUCCEEDED', true],
    ['FAILED', false],
  ] as const)(
    'a decision that ends %s sends the finished alert once',
    async (state, ok) => {
      const viaDecided = notifierWith();
      await viaDecided.notify.decided(request({ state }));
      const viaFinished = notifierWith();
      await viaFinished.notify.finished(request(), ok);
      expect(viaDecided.send).toHaveBeenCalledTimes(1);
      expect(viaDecided.send.mock.calls[0][0]).toEqual(
        viaFinished.send.mock.calls[0][0],
      );
      expect(recipientsOf(viaDecided.send)).toEqual(['user:default/alice']);
    },
  );

  it('says nothing while a request is still pending', async () => {
    const { send, notify } = notifierWith();
    await notify.decided(request({ state: 'PENDING_APPROVAL' }));
    expect(send).not.toHaveBeenCalled();
  });
});

describe('gateNeeded recipients', () => {
  const node = (name: string, approverGroup?: string) =>
    ({ id: name, name, approverGroup, inputs: [], suppliedOutputs: [] } as any);
  /** recipient -> title, one entry per send. */
  const sends = (send: jest.Mock) =>
    Object.fromEntries(
      send.mock.calls.map(([c]) => [c.recipients.entityRef, c.payload.title]),
    );

  it('tells each gate team only about its own step, and not the owner', async () => {
    const { send, notify } = notifierWith();
    await notify.gateNeeded(request({ ownerGroup: 'group:default/checkout' }), [
      node('approve-cost', 'group:default/payments'),
      node('approve-schema', ' group:default/search '),
    ]);
    expect(sends(send)).toEqual({
      'group:default/platform-admins': 'Input required · Postgres',
      'group:default/payments': 'Input required · Postgres',
      'group:default/search': 'Input required · Postgres',
    });
    expect(send.mock.calls[1][0].payload.description).toBe(
      'Request #1 · Postgres · Step: Approve Cost · Waiting for Payments',
    );
    expect(send.mock.calls[0][0].payload.description).toContain(
      'Waiting for Payments, Search',
    );
  });

  it('sends an unannotated step to the owner and an empty one to admins only', async () => {
    const { send, notify } = notifierWith();
    await notify.gateNeeded(request({ ownerGroup: 'group:default/checkout' }), [
      node('review'),
      node('broken', '  '),
    ]);
    expect(sends(send)).toEqual({
      'group:default/platform-admins': 'Input required · Postgres',
      'group:default/checkout': 'Input required · Postgres',
    });
  });

  it('sends nothing when no gate is new', async () => {
    const { send, notify } = notifierWith();
    await notify.gateNeeded(request(), []);
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps going when one send fails', async () => {
    const { send, notify } = notifierWith();
    send.mockRejectedValueOnce(new Error('down'));
    await notify.gateNeeded(request(), [node('a', 'group:default/payments')]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('notify gateNeeded failed for 1'),
    );
  });
});

it('notifies project owners and admins without disclosing cleanup to the CREATE requester or Template team', async () => {
  const { notify, send } = notifierWith();
  const row = request({
    cleanupKey: 'sync/key',
    requester: 'cleanup-registry:argo-workflows/cleanup-registry',
    resourceRequester: 'alice',
    resourceOwnerRefs: ['group:default/cloudcore'],
    ownerGroup: 'group:default/service',
    state: 'IN_PROGRESS',
  });
  await notify.approvalNeeded(row);
  await notify.decided(row);
  await notify.finished(row, true);
  expect(send).toHaveBeenCalledTimes(3);
  for (const [notification] of send.mock.calls) {
    expect(notification.recipients.entityRef).toEqual(
      expect.arrayContaining([
        'group:default/cloudcore',
        'group:default/platform-admins',
      ]),
    );
    expect(JSON.stringify(notification.recipients)).not.toContain(
      'cleanup-registry',
    );
    expect(JSON.stringify(notification.recipients)).not.toContain(
      'group:default/service',
    );
    expect(JSON.stringify(notification.recipients)).not.toContain(
      'user:default/alice',
    );
  }
});

it('sends submitted cleanup approval notifications only to admins', async () => {
  const { notify, send } = notifierWith();
  await notify.approvalNeeded(
    request({
      cleanupKey: 'submitted/key',
      cleanupRequestedAt: '2026-01-01T00:00:00Z',
      resourceRequester: 'alice',
      ownerGroup: 'group:default/dba',
      resourceOwnerRefs: ['group:default/domain'],
    }),
  );
  expect(recipientsOf(send)).toEqual(DEFAULT_ADMINS);
});
