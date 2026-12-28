import {
  ActionManager,
  type ActionIO,
  UpstreamError,
  MemoryTicketStore,
} from './action-intelligence';

function fixture() {
  const rows = [
    {
      id: 1,
      state: 'PENDING_APPROVAL',
      updatedAt: 'original',
      resourceName: 'demo',
    },
    {
      id: 2,
      state: 'PENDING_APPROVAL',
      updatedAt: 'original',
      resourceName: 'second',
    },
  ];
  const io: ActionIO = {
    principal: 'user:default/admin',
    sessionId: 'session',
    groups: [],
    isAdmin: jest.fn(async () => true),
    mayApprove: jest.fn(async () => true),
    get: jest.fn(async () => rows),
    write: jest.fn(async () => ({ id: 1, state: 'APPROVED' })),
  };
  return { io, rows };
}

describe('human-confirmed AI actions', () => {
  it('prepares without writing, then executes exactly once for the same user/session', async () => {
    const { io } = fixture();
    const manager = new ActionManager(undefined, undefined, false);
    const preview = await manager.prepare(io, {
      action: 'approve',
      requestIds: [1],
    });
    expect(io.write).not.toHaveBeenCalled();
    await expect(
      manager.confirm(
        { ...io, principal: 'user:default/other' },
        preview.challengeId,
        {},
      ),
    ).rejects.toThrow('action_unavailable');
    await expect(
      manager.confirm({ ...io, sessionId: 'other' }, preview.challengeId, {}),
    ).rejects.toThrow('action_unavailable');
    expect(io.write).not.toHaveBeenCalled();
    await expect(
      manager.confirm(io, preview.challengeId, {}),
    ).resolves.toMatchObject({ outcomes: [{ status: 'completed' }] });
    expect(io.write).toHaveBeenCalledWith(
      'platform-requests',
      '/requests/1/approve',
      'POST',
      {},
    );
    await expect(manager.confirm(io, preview.challengeId, {})).rejects.toThrow(
      'action_unavailable',
    );
    expect(io.write).toHaveBeenCalledTimes(1);
  });

  it('rejects revoked authorization and requests outside the visible collection', async () => {
    const { io } = fixture();
    const manager = new ActionManager(undefined, undefined, false);
    await expect(
      manager.prepare(io, { action: 'approve', requestIds: [999] }),
    ).rejects.toThrow('request_not_visible');
    const preview = await manager.prepare(io, {
      action: 'approve',
      requestIds: [1],
    });
    jest.mocked(io.mayApprove).mockResolvedValue(false);
    await expect(manager.confirm(io, preview.challengeId, {})).rejects.toThrow(
      'pluto_approval_permission_required',
    );
    expect(io.write).not.toHaveBeenCalled();
  });

  it('requires a fresh confirmation when the request changes or the ticket expires', async () => {
    const { io, rows } = fixture();
    let now = 1000;
    const manager = new ActionManager(() => now, undefined, false);
    const preview = await manager.prepare(io, {
      action: 'approve',
      requestIds: [1],
    });
    rows[0].updatedAt = 'changed';
    await expect(manager.confirm(io, preview.challengeId, {})).rejects.toThrow(
      'action_changed_reprepare',
    );
    const next = await manager.prepare(io, {
      action: 'approve',
      requestIds: [1],
    });
    now += 300_001;
    await expect(manager.confirm(io, next.challengeId, {})).rejects.toThrow(
      'action_unavailable',
    );
    expect(io.write).not.toHaveBeenCalled();
  });

  it('stops bulk writes when an upstream effect is uncertain', async () => {
    const { io } = fixture();
    const manager = new ActionManager(undefined, undefined, false);
    const preview = await manager.prepare(io, {
      action: 'bulk_approve',
      requestIds: [1, 2],
    });
    jest.mocked(io.write).mockRejectedValue(new UpstreamError(undefined));
    await expect(
      manager.confirm(io, preview.challengeId, {}),
    ).resolves.toMatchObject({
      outcomes: [{ status: 'unknown' }, { status: 'rejected' }],
    });
    expect(io.write).toHaveBeenCalledTimes(1);
  });
});

describe('quota actions with quotas off', () => {
  const input = {
    action: 'set_cpu' as const,
    project: 'team-a',
    value: 4,
  };

  it.each(['set_cpu', 'set_memory', 'set_storage'] as const)(
    'refuses %s without reading anything',
    async action => {
      const { io } = fixture();
      await expect(
        new ActionManager(undefined, undefined, false).prepare(io, {
          ...input,
          action,
        }),
      ).rejects.toThrow('quota_disabled');
      expect(io.get).not.toHaveBeenCalled();
    },
  );

  it('refuses a card prepared while quotas were on', async () => {
    const { io } = fixture();
    jest.mocked(io.get).mockResolvedValue({
      project: 'team-a',
      quotas: [
        {
          location: 'site-a',
          limits: { cpuCores: 2, memoryGib: 2, storageGib: 2 },
        },
      ],
    });
    const tickets = new MemoryTicketStore();
    const preview = await new ActionManager(undefined, tickets, true).prepare(
      io,
      input,
    );
    await expect(
      new ActionManager(undefined, tickets, false).confirm(
        io,
        preview.challengeId,
        {},
      ),
    ).rejects.toThrow('quota_disabled');
    expect(io.write).not.toHaveBeenCalled();
  });
});

it('writes the confirmation card and its result in the chosen language', async () => {
  const HEBREW = /[\u0590-\u05FF]/;
  for (const language of ['en', 'he'] as const) {
    const { io } = fixture();
    const manager = new ActionManager(undefined, undefined, false);
    const chosen = { ...io, language };
    const preview = await manager.prepare(chosen, {
      action: 'approve',
      requestIds: [1],
    });
    const result = await manager.confirm(chosen, preview.challengeId, {});
    for (const text of [preview.title, result.outcomes[0].detail])
      expect(HEBREW.test(text)).toBe(language === 'he');
  }
});

describe('retry is admin only', () => {
  const failed = () => {
    const { io } = fixture();
    jest.mocked(io.get).mockImplementation(async (_plugin, path) =>
      path.endsWith('/workflow')
        ? { requestIdLabel: '3', phase: 'Failed' }
        : [
            {
              id: 3,
              state: 'FAILED',
              updatedAt: 'x',
              resourceName: 'vm',
              workflowName: 'wf-3',
            },
          ],
    );
    return io;
  };

  it.each(['retry', 'bulk_retry'] as const)(
    'refuses %s for a non-admin before any card is shown',
    async action => {
      const io = failed();
      jest.mocked(io.isAdmin).mockResolvedValue(false);
      const manager = new ActionManager(undefined, undefined, false);
      await expect(
        manager.prepare(io, { action, requestIds: [3] }),
      ).rejects.toThrow('admin_required');
      expect(io.write).not.toHaveBeenCalled();
    },
  );

  it('still prepares a retry for an admin', async () => {
    const io = failed();
    const manager = new ActionManager(undefined, undefined, false);
    const preview = await manager.prepare(io, {
      action: 'retry',
      requestIds: [3],
    });
    expect(preview.challengeId).toBeTruthy();
    expect(io.write).not.toHaveBeenCalled();
  });

  it('says so when Argo no longer has the workflow', async () => {
    const io = failed();
    const get = jest.mocked(io.get).getMockImplementation()!;
    jest
      .mocked(io.get)
      .mockImplementation(async (plugin, path) =>
        path.endsWith('/workflow')
          ? { phase: 'Error', nodes: [] }
          : get(plugin, path),
      );
    const manager = new ActionManager(undefined, undefined, false);
    await expect(
      manager.prepare(io, { action: 'retry', requestIds: [3] }),
    ).rejects.toThrow('workflow_no_longer_in_argo_submit_a_new_request');
  });

  it('refuses a confirm from someone who stopped being an admin', async () => {
    const io = failed();
    const manager = new ActionManager(undefined, undefined, false);
    const preview = await manager.prepare(io, {
      action: 'retry',
      requestIds: [3],
    });
    jest.mocked(io.isAdmin).mockResolvedValue(false);
    await expect(
      manager.confirm(io, preview.challengeId, {}),
    ).rejects.toThrow();
    expect(io.write).not.toHaveBeenCalled();
  });
});

describe('a form card on a step that waits for input', () => {
  const waiting = () => {
    const { io } = fixture();
    const row = {
      id: 7,
      state: 'AWAITING_INPUT',
      updatedAt: '2026-12-24T16:00:00.000Z',
      resourceName: 'gate',
      workflowName: 'wf-7',
      ownerGroup: 'group:default/team',
      suspendedNodes: [
        {
          id: 'wf-7-1',
          name: 'approve',
          suppliedOutputs: [
            { name: 'decision', required: true, enum: ['apply', 'skip'] },
          ],
        },
      ],
    };
    jest.mocked(io.get).mockImplementation(async () => [row]);
    jest.mocked(io.write).mockResolvedValue({ resumed: true });
    return { io, row };
  };

  it('still works after the 5-second poll moves updatedAt', async () => {
    const { io, row } = waiting();
    const manager = new ActionManager(undefined, undefined, false);
    const card = await manager.prepare(io, {
      action: 'complete_gate_inputs',
      requestIds: [7],
    });
    row.updatedAt = '2026-12-24T16:00:35.000Z';
    await expect(
      manager.confirm(io, card.challengeId, { decision: 'apply' }),
    ).resolves.toMatchObject({ outcomes: [{ status: 'completed' }] });
  });

  it('is refused when the step itself changed', async () => {
    const { io, row } = waiting();
    const manager = new ActionManager(undefined, undefined, false);
    const card = await manager.prepare(io, {
      action: 'complete_gate_inputs',
      requestIds: [7],
    });
    row.suspendedNodes = [{ ...row.suspendedNodes[0], id: 'wf-7-2' }];
    await expect(
      manager.confirm(io, card.challengeId, { decision: 'apply' }),
    ).rejects.toThrow('action_changed_reprepare');
    expect(io.write).not.toHaveBeenCalled();
  });
});

describe('a reject reason', () => {
  it('may name a sensitive thing, but not give a secret', async () => {
    const { io } = fixture();
    const manager = new ActionManager(undefined, undefined, false);
    await expect(
      manager.prepare(io, {
        action: 'reject',
        requestIds: [1],
        note: 'Rejected: certificate expired',
      }),
    ).resolves.toMatchObject({ kind: 'action-preview' });
    await expect(
      manager.prepare(io, {
        action: 'reject',
        requestIds: [1],
        note: 'use password: hunter2',
      }),
    ).rejects.toThrow('invalid_note');
  });

  it.each(['db token for prod: s3cr3tvalue', 'password for root = hunter2'])(
    'refuses a secret given a few words after its name: %s',
    async note => {
      const { io } = fixture();
      const manager = new ActionManager(undefined, undefined, false);
      await expect(
        manager.prepare(io, { action: 'reject', requestIds: [1], note }),
      ).rejects.toThrow('invalid_note');
    },
  );

  it('accepts a note that only mentions a token', async () => {
    const { io } = fixture();
    const manager = new ActionManager(undefined, undefined, false);
    await expect(
      manager.prepare(io, {
        action: 'reject',
        requestIds: [1],
        note: 'Reason: the token expired, please request a new one',
      }),
    ).resolves.toMatchObject({ kind: 'action-preview' });
  });
});

it('keeps the card usable when reading the request fails before any write', async () => {
  const { io } = fixture();
  const manager = new ActionManager(undefined, undefined, false);
  const preview = await manager.prepare(io, {
    action: 'approve',
    requestIds: [1],
  });
  (io.get as jest.Mock).mockRejectedValueOnce(new Error('timeout'));
  await expect(manager.confirm(io, preview.challengeId, {})).rejects.toThrow();
  expect(io.write).not.toHaveBeenCalled();
  await expect(
    manager.confirm(io, preview.challengeId, {}),
  ).resolves.toMatchObject({ outcomes: [{ status: 'completed' }] });
});

it('two chats confirm cards for the same request at once: only one writes', async () => {
  const { io } = fixture();
  const other = { ...io, sessionId: 'other-tab' };
  const manager = new ActionManager(undefined, undefined, false);
  const approve = await manager.prepare(io, {
    action: 'approve',
    requestIds: [1],
  });
  const reject = await manager.prepare(other, {
    action: 'reject',
    requestIds: [1],
    note: 'not needed',
  });
  const results = await Promise.allSettled([
    manager.confirm(io, approve.challengeId, {}),
    manager.confirm(other, reject.challengeId, {}),
  ]);
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  expect(
    String((results.find(r => r.status === 'rejected') as any)?.reason),
  ).toContain('action_busy');
  expect(io.write).toHaveBeenCalledTimes(1);
});
