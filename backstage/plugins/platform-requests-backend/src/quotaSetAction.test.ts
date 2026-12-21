import { Request } from '@internal/plugin-platform-common';
import { createQuotaSetAction } from './quotaSetAction';

const params = {
  project: 'payments',
  location: 'eu',
  cpuCores: 4,
  memoryGib: 8,
  storageGib: 100,
};
const req = (p: unknown = params) =>
  ({
    id: 7,
    requester: 'ann',
    internalAction: { name: 'quota:set', params: p },
  } as unknown as Request);

const CURRENT = { cpuCores: 2, memoryGib: 8, storageGib: 50 };

function setup(
  groups: string[],
  admin = false,
  current: typeof CURRENT | null = CURRENT,
) {
  const putQuota = jest.fn().mockResolvedValue(undefined);
  // null = no row: the dep answers undefined.
  const getQuota = jest.fn().mockResolvedValue(current ?? undefined);
  const handler = createQuotaSetAction({
    groupsOf: async () => groups,
    isAdmin: async () => admin,
    getQuota,
    putQuota,
  });
  return { handler, putQuota, getQuota };
}

describe('quota:set', () => {
  it('applies a change for a member', async () => {
    const { handler, putQuota } = setup(['group:default/payments']);
    await handler(req());
    expect(putQuota).toHaveBeenCalledTimes(1);
    expect(putQuota).toHaveBeenCalledWith({
      ...params,
      updatedBy: 'request:7',
    });
  });

  it('refuses a non-member non-admin', async () => {
    const { handler, putQuota } = setup(['group:default/other']);
    await expect(handler(req())).rejects.toThrow(
      'requester is not a member of payments',
    );
    expect(putQuota).not.toHaveBeenCalled();
  });

  it('allows an admin for any project', async () => {
    const { handler, putQuota } = setup([], true);
    await handler(req());
    expect(putQuota).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid params', async () => {
    const { handler, putQuota } = setup(['group:default/payments']);
    await expect(handler(req({ ...params, cpuCores: -2 }))).rejects.toThrow();
    expect(putQuota).not.toHaveBeenCalled();
  });

  it('rethrows putQuota failures', async () => {
    const { handler, putQuota } = setup(['group:default/payments']);
    putQuota.mockRejectedValue(new Error('unknown location'));
    await expect(handler(req())).rejects.toThrow('unknown location');
  });

  it('refuses a decrease, naming every lowered resource, without writing', async () => {
    const { handler, putQuota } = setup(['group:default/payments']);
    await expect(
      handler(req({ ...params, cpuCores: 1, storageGib: 10 })),
    ).rejects.toThrow(
      "CPU can't go below the current 2 cores; Storage can't go below the current 50 GiB",
    );
    expect(putQuota).not.toHaveBeenCalled();
  });

  it('applies an equal-or-higher change and returns the replaced limits', async () => {
    const { handler, putQuota, getQuota } = setup(['group:default/payments']);
    const result = await handler(req({ ...params, memoryGib: 8 }));
    expect(getQuota).toHaveBeenCalledWith('payments', 'eu');
    expect(putQuota).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ before: CURRENT });
  });

  it('treats a missing quota row as all zeros', async () => {
    const { handler, putQuota } = setup(
      ['group:default/payments'],
      false,
      null,
    );
    expect(await handler(req())).toEqual({
      before: { cpuCores: 0, memoryGib: 0, storageGib: 0 },
    });
    expect(putQuota).toHaveBeenCalledTimes(1);
  });
});
