import { handlerFor, MAX_CHOICES, type FieldContext } from './handlers';
import type { FieldSpec, Language } from './types';

const spec = (
  raw: Record<string, unknown>,
  extra: Partial<FieldSpec> = {},
): FieldSpec => ({
  path: 'size',
  page: 0,
  pageTitle: 'P',
  title: 'Size',
  declarations: [raw],
  uiField: raw['ui:field'] as string | undefined,
  uiWidget: raw['ui:widget'] as string | undefined,
  uiOptions: {},
  required: true,
  dependsOn: [],
  active: true,
  ...extra,
});
const ctx = (language: Language = 'en') => ({ language } as FieldContext);
const check = (raw: Record<string, unknown>, value: any, language?: Language) =>
  handlerFor(spec(raw)).validate(spec(raw), value, ctx(language));
const choices = async (s: FieldSpec, search?: string) =>
  handlerFor(s).choices?.(s, ctx(), search);

describe('standard field handlers', () => {
  it('labels enum choices with enumNames and filters them by search', async () => {
    const s = spec({
      type: 'string',
      enum: ['s', 'l'],
      enumNames: ['Small', 'Large'],
    });
    expect(handlerFor(s).kind(s)).toBe('choice');
    expect(await choices(s)).toEqual({
      status: 'ok',
      choices: [
        { value: 's', label: 'Small' },
        { value: 'l', label: 'Large' },
      ],
      truncated: false,
    });
    expect(await choices(s, 'lar')).toMatchObject({
      choices: [{ value: 'l', label: 'Large' }],
    });
  });

  it('truncates long choice lists', async () => {
    const s = spec({
      type: 'integer',
      enum: Array.from({ length: MAX_CHOICES + 1 }, (_, i) => i),
    });
    const result = await choices(s);
    expect(result).toMatchObject({ status: 'ok', truncated: true });
    expect((result as { choices: unknown[] }).choices).toHaveLength(
      MAX_CHOICES,
    );
  });

  it.each([
    [{ type: 'string' }, 'text'],
    [{ type: 'string', 'ui:widget': 'textarea' }, 'text'],
    [{ type: 'integer' }, 'number'],
    [{ type: 'boolean' }, 'boolean'],
    [{ type: 'array', items: { type: 'string', enum: ['a'] } }, 'multi-choice'],
    [{ type: 'array', items: { type: 'string' } }, 'tags'],
    [{ type: 'array', items: { type: 'object' } }, 'object'],
    [{ type: 'object' }, 'object'],
  ])('derives the kind of %j', (raw, kind) => {
    expect(handlerFor(spec(raw)).kind(spec(raw))).toBe(kind);
  });

  it('explains a pattern violation in Hebrew and English', async () => {
    const raw = { type: 'string', pattern: '^[a-z]+$' };
    const en = await check(raw, 'A1', 'en');
    const he = await check(raw, 'A1', 'he');
    expect(en).toContain('^[a-z]+$');
    expect(he).toMatch(/[\u0590-\u05ff]/);
    expect(he).not.toBe(en);
    expect(await check(raw, 'abc')).toBeUndefined();
  });

  it.each([
    [{ type: 'string' }, 5],
    [{ type: 'integer', minimum: 2 }, 1],
    [{ type: 'number', maximum: 2 }, 3],
    [{ type: 'string', minLength: 2 }, 'a'],
    [{ type: 'string', maxLength: 1 }, 'ab'],
    [{ type: 'string', enum: ['a'] }, 'b'],
    [
      { type: 'array', items: { type: 'string', enum: ['a'] }, minItems: 1 },
      [],
    ],
    [{ type: 'array', maxItems: 1 }, ['a', 'b']],
    [{ type: 'array', items: { type: 'string', enum: ['a'] } }, ['b']],
  ])('rejects %j with %j', async (raw, value) => {
    for (const language of ['en', 'he'] as const)
      expect(await check(raw, value, language)).toEqual(expect.any(String));
  });

  it('applies every declaration of a field', async () => {
    const s = spec(
      {},
      { declarations: [{ type: 'string' }, { maxLength: 1 }] },
    );
    expect(await handlerFor(s).validate(s, 'ab', ctx())).toBeDefined();
  });

  it('reports a schema it cannot compile instead of throwing', async () => {
    expect(await check({ type: 'string', pattern: '(' }, 'a')).toEqual(
      expect.any(String),
    );
  });

  it('keeps unknown ui:fields schema-only', async () => {
    const s = spec({ type: 'string', 'ui:field': 'BackupPolicyPicker' });
    expect(handlerFor(s).kind(s)).toBe('unknown');
    expect(await choices(s)).toEqual({
      status: 'ok',
      choices: [],
      truncated: false,
    });
    expect(await handlerFor(s).validate(s, 5, ctx())).toBeDefined();
  });

  it('offers nothing and checks nothing for unevaluable fields', async () => {
    const s = spec(
      { type: 'string', enum: ['a'] },
      { uiField: '__unevaluable__' },
    );
    expect(handlerFor(s).kind(s)).toBe('unknown');
    expect(await choices(s)).toMatchObject({ choices: [] });
    expect(await handlerFor(s).validate(s, 'b', ctx())).toBeUndefined();
  });

  const password = {
    properties: {
      password: { type: 'string', 'ui:field': 'PlatformSecret' },
    },
  };
  const items = (schema: Record<string, unknown>) => ({
    type: 'array',
    items: { type: 'object', ...schema },
  });
  const nest = (depth: number): Record<string, unknown> =>
    depth ? items({ properties: { a: nest(depth - 1) } }) : { type: 'string' };

  it.each([
    ['secret', items({ dependencies: { kind: { oneOf: [password] } } })],
    ['secret', items({ dependentSchemas: { kind: password } })],
    ['secret', items({ anyOf: [password] })],
    ['secret', { type: 'object', allOf: [password] }],
    ['secret', items({ if: {}, then: password })],
    ['secret', items({ if: {}, else: password })],
    ['secret', { type: 'object', additionalProperties: password }],
    ['secret', { type: 'object', patternProperties: { '^x': password } }],
    ['secret', { type: 'array', additionalItems: password }],
    ['secret', items({ $ref: '#/definitions/login' })],
    ['secret', nest(20)],
    [
      'file',
      items({ oneOf: [{ properties: { doc: { format: 'data-url' } } }] }),
    ],
    ['secret', { type: 'string', 'ui:field': 'PlatformSecret', enum: ['a'] }],
    ['secret', { type: 'string', 'ui:field': 'SecretInput' }],
    ['secret', { type: 'string', 'ui:widget': 'password' }],
    [
      'secret',
      {
        type: 'array',
        items: { properties: { password: { type: 'string' } } },
      },
    ],
    ['file', { type: 'string', 'ui:field': 'PlatformFile' }],
    ['file', { type: 'array', items: { type: 'string', format: 'data-url' } }],
  ])('keeps %s fields out of the chat: %j', async (kind, raw) => {
    const s = spec(raw);
    expect(handlerFor(s).kind(s)).toBe(kind);
    expect(handlerFor(s).choices).toBeUndefined();
    expect(await handlerFor(s).validate(s, 5, ctx())).toBeUndefined();
  });
});
