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
    requester: 'user:default/ann',
    internalAction: { name: 'quota:set', params: p },
  } as unknown as Request);

function setup(groups: string[], admin = false) {
  const putQuota = jest.fn().mockResolvedValue(undefined);
  const handler = createQuotaSetAction({
    groupsOf: async () => groups,
    isAdmin: async () => admin,
    putQuota,
  });
  return { handler, putQuota };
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
});
