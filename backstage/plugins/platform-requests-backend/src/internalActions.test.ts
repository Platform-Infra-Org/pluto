import { Request } from '@internal/plugin-platform-common';
import { runInternalAction } from './internalActions';

const req = (name: string) =>
  ({ id: 1, internalAction: { name, params: {} } } as unknown as Request);

describe('runInternalAction', () => {
  it('fails on a missing handler', async () => {
    expect(await runInternalAction({}, req('x'))).toEqual({
      ok: false,
      error: 'Unknown internal action x',
    });
  });

  it('runs the handler', async () => {
    const handler = jest.fn().mockResolvedValue(undefined);
    expect(await runInternalAction({ x: handler }, req('x'))).toEqual({
      ok: true,
    });
    expect(handler).toHaveBeenCalledWith(req('x'));
  });

  it('turns a throw into an error', async () => {
    const boom = async () => {
      throw new Error('boom');
    };
    expect(await runInternalAction({ x: boom }, req('x'))).toEqual({
      ok: false,
      error: 'boom',
    });
  });

  it('passes the handler result through', async () => {
    const handler = jest.fn().mockResolvedValue({ before: { cpu: 1 } });
    expect(await runInternalAction({ x: handler }, req('x'))).toEqual({
      ok: true,
      result: { before: { cpu: 1 } },
    });
  });
});
