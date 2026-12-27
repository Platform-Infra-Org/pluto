import { handlerFor } from './handlers';
import { plutoFieldsHandler as handler } from './plutoFields';
import { standardHandler, unknownHandler } from './standard';
import { context, spec } from './testContext';

const { ctx } = context();
const quota = spec(
  'QuotaLimits',
  {},
  {
    type: 'object',
    required: ['cpuCores'],
    properties: { cpuCores: { type: 'integer', minimum: 0 } },
  },
);

const vm = {
  type: 'object',
  properties: { is_static: { type: 'boolean' } },
  dependencies: {
    is_static: {
      oneOf: [
        {
          properties: {
            is_static: { const: false },
            network: { type: 'string' },
          },
        },
        { properties: { is_static: { const: true }, ip: { type: 'string' } } },
      ],
    },
  },
};

describe('QuotaLimits', () => {
  it('is an object validated by its schema, only with quotas on', async () => {
    expect(handlerFor(quota, { quotaEnabled: true })).toBe(handler);
    expect(handlerFor(quota)).toBe(unknownHandler);
    expect(handler.kind(quota)).toBe('object');
    await expect(
      handler.validate(quota, { cpuCores: 4 }, ctx),
    ).resolves.toBeUndefined();
    await expect(
      handler.validate(quota, { cpuCores: -1 }, ctx),
    ).resolves.toMatch(/at least 0/);
  });
});

describe('PlatformDropHidden', () => {
  const list = spec('PlatformDropHidden', {}, { type: 'array', items: vm });
  const one = spec('PlatformDropHidden', {}, vm);

  it('behaves as the field it wraps', () => {
    expect(handlerFor(list)).toBe(handler);
    expect(handler.kind(list)).toBe(
      standardHandler.kind({ ...list, uiField: undefined }),
    );
  });

  it('refuses the hidden values the form would drop', async () => {
    await expect(
      handler.validate(list, [{ is_static: true, ip: '1' }], ctx),
    ).resolves.toBeUndefined();
    await expect(
      handler.validate(list, [{ is_static: false, ip: '1' }], ctx),
    ).resolves.toBe('remove the hidden values: ip');
    await expect(
      handler.validate(one, { is_static: true, network: 'n' }, ctx),
    ).resolves.toBe('remove the hidden values: network');
    await expect(handler.validate(one, 'x', ctx)).resolves.toMatch(/type/);
  });

  it('keeps unknown keys where the schema admits them', async () => {
    const open = spec(
      'PlatformDropHidden',
      {},
      { ...vm, additionalProperties: true },
    );
    await expect(
      handler.validate(open, { anything: 1 }, ctx),
    ).resolves.toBeUndefined();
  });
});
