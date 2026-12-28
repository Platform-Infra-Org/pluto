import { repeatList } from './draft';

const form = (machine: object, extra: object) => ({
  steps: [
    { schema: { properties: { space: { type: 'string' } } } },
    { schema: { properties: { ...machine, extra } } },
  ],
});
const cpu = { cpu: { type: 'integer' }, os: { type: 'string' } };

describe('repeatList', () => {
  it('finds a list whose items repeat the form’s own fields', () => {
    expect(
      repeatList(
        form(cpu, {
          type: 'array',
          items: { type: 'object', properties: cpu },
        }),
      ),
    ).toEqual({ path: 'extra', keys: ['cpu', 'os'] });
  });

  it('ignores lists of other things and plain lists', () => {
    const disks = { size: { type: 'integer' } };
    expect(
      repeatList(
        form(cpu, {
          type: 'array',
          items: { type: 'object', properties: disks },
        }),
      ),
    ).toBeUndefined();
    expect(
      repeatList(form(cpu, { type: 'array', items: { type: 'string' } })),
    ).toBeUndefined();
  });
});
