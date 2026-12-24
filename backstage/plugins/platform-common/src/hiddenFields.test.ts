import { formCanSubmit, hiddenKind, sensitiveField } from './hiddenFields';

describe('hiddenKind', () => {
  it.each([
    ['disks.password', {}, 'secret'],
    ['pin', { 'ui:widget': 'password' }, 'secret'],
    ['pin', { format: 'password' }, 'secret'],
    ['pin', { writeOnly: true }, 'secret'],
    ['pin', { 'ui:field': 'Secret' }, 'secret'],
    ['key', { 'ui:field': 'PlatformFile' }, 'file'],
    ['key', { 'ui:widget': 'file' }, 'file'],
    ['key', { format: 'data-url' }, 'file'],
    ['name', { type: 'string' }, undefined],
  ])('%s %j is %s', (path, raw, kind) => {
    expect(hiddenKind(path, raw)).toBe(kind);
  });

  it('keeps the name rule on the whole dotted path', () => {
    expect(sensitiveField('api_key', {})).toBe(true);
    expect(sensitiveField('vm.size', {})).toBe(false);
  });
});

describe('formCanSubmit', () => {
  it('lets the form take secrets and files in any state, nothing else', () => {
    const f = (kind: string, state: string) => ({ kind, state });
    expect(
      formCanSubmit([f('text', 'filled'), f('secret', 'needs-form')]),
    ).toBe(true);
    expect(formCanSubmit([f('file', 'missing'), f('text', 'optional')])).toBe(
      true,
    );
    expect(formCanSubmit([f('choice', 'waiting')])).toBe(false);
  });
});
