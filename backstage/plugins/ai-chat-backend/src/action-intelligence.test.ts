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
