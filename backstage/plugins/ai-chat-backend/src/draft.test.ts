import {
  draftSnapshot,
  SECRET_ENTERED,
  updateDraft,
  upgradeStoredDraft,
  type RequestDraft,
} from './draft';
import { context } from './fields/testContext';
import {
  type Backend,
  filled,
  LINUX,
  linuxBackend,
  linuxSchema,
  USER,
} from './testDraft';
import { status } from './tools/testTransport';

function setup(backend: Backend = {}, respond = linuxBackend(backend)) {
  const { ctx, calls } = context(respond, {
    userEntityRef: USER,
    ownershipRefs: [USER],
  });
  const edit = (
    args: {
      current?: RequestDraft;
      values?: Record<string, unknown>;
      clearFields?: string[];
      fromForm?: boolean;
    } = {},
  ) => updateDraft({ client: ctx.client, ctx, templateRef: LINUX, ...args });
  return { edit, calls };
}
const field = (draft: RequestDraft, path: string) =>
  draft.fields.find(f => f.path === path)!;

describe('updateDraft', () => {
  it('saves a draft with an unknown field and a required secret, not ready', async () => {
    const { edit } = setup();
    const draft = await edit({ values: filled });
    expect(field(draft, 'console')).toMatchObject({
      kind: 'unknown',
      state: 'needs-form',
      reason: 'fill this in the form',
    });
    expect(field(draft, 'adminPassword')).toMatchObject({
      kind: 'secret',
      state: 'needs-form',
    });
    expect(draft.readyForReview).toBe(false);
    expect(draft.needsBrowserSubmit).toBe(true);
    expect(draft.values).toMatchObject(filled);
    // Only the form fills it; the chat would be guessing.
    const guessed = await edit({ current: draft, values: { console: 'c-1' } });
    expect(guessed.values).not.toHaveProperty('console');
    expect(field(guessed, 'console')).toMatchObject({
      state: 'invalid',
      reason: 'fill this in the form',
    });
  });

  it('marks a bad region invalid with a reason and keeps the other values', async () => {
    const { edit } = setup();
    const draft = await edit({ values: { ...filled, region: 'r9' } });
    expect(field(draft, 'region')).toMatchObject({
      state: 'invalid',
      value: 'r9',
      reason: 'is not one of the allowed choices',
    });
    expect(field(draft, 'network').state).toBe('filled');
    expect(draft.values).toMatchObject({ space: 's1', network: 'n1' });
  });

  it('clears network and region when space changes', async () => {
    const { edit } = setup();
    const first = await edit({ values: filled });
    const next = await edit({ current: first, values: { space: 's2' } });
    expect(next.values).not.toHaveProperty('network');
    expect(next.values).not.toHaveProperty('region');
    // s2 has a single subnet: it is picked again for the new space.
    expect(next.values.subnet).toBe('10.0.2.0/24');
    expect(field(next, 'network').state).toBe('missing');
    expect(field(next, 'region')).toMatchObject({
      state: 'waiting',
      waitingFor: ['network'],
    });
  });

  it('counts each page and points at the first incomplete one', async () => {
    const { edit } = setup();
    const draft = await edit({ values: filled });
    expect(draft.pages).toEqual([
      { index: 0, title: 'Metadata', filled: 4, total: 4 },
      // cpu, os, subnet filled; adminPassword and console need the form.
      { index: 1, title: 'Machine', filled: 3, total: 5 },
    ]);
    expect(draft.firstIncompletePage).toBe(1);
    const empty = await edit();
    expect(empty.firstIncompletePage).toBe(0);
  });

  it('seeds schema defaults as the real form does', async () => {
    const { edit } = setup();
    const draft = await edit();
    // The one group the user is in is picked, as the only choice.
    expect(draft.values).toEqual({ cpu: 2, project: 'group:default/team-a' });
    expect(field(draft, 'cpu').state).toBe('filled');
    // Cleared on purpose, it stays cleared for that update.
    const cleared = await edit({ current: draft, clearFields: ['cpu'] });
    expect(cleared.values).toEqual({ project: 'group:default/team-a' });
  });

  it('takes a group by its name from chat, when exactly one matches', async () => {
    const { edit } = setup({ groups: ['owners-payments', 'team-a'] });
    for (const given of ['owners-payments', ' OWNERS-PAYMENTS ']) {
      const draft = await edit({ values: { project: given } });
      expect(field(draft, 'project')).toMatchObject({
        state: 'filled',
        value: 'group:default/owners-payments',
      });
    }
    const unknown = await edit({ values: { project: 'owners-billing' } });
    expect(field(unknown, 'project')).toMatchObject({
      state: 'invalid',
      value: 'owners-billing',
    });
    // The form already sends real values: nothing is rewritten.
    const form = await edit({
      values: { project: 'owners-payments' },
      fromForm: true,
    });
    expect(form.values.project).toBe('owners-payments');
  });

  it('leaves a label two choices share as invalid', async () => {
    const base = linuxBackend();
    const { edit } = setup({}, url =>
      url.pathname === '/api/catalog/entities/by-query'
        ? {
            items: ['pay-eu', 'pay-us'].map(name => ({
              kind: 'Group',
              metadata: { name, namespace: 'default', title: 'Payments' },
            })),
            pageInfo: {},
          }
        : base(url),
    );
    const draft = await edit({ values: { project: 'payments' } });
    expect(field(draft, 'project')).toMatchObject({
      state: 'invalid',
      value: 'payments',
    });
  });

  it('resolves a name before its dependants are judged', async () => {
    const { edit } = setup();
    const first = await edit({ values: filled });
    const same = await edit({ current: first, values: { space: 'S1' } });
    expect(same.values).toMatchObject({ space: 's1', network: 'n1' });
    const labelled = await edit({
      values: { os: 'rhel', space: 'S1', network: 'N1' },
    });
    expect(labelled.values).toMatchObject({
      os: 'rhel',
      space: 's1',
      network: 'n1',
    });
  });

  it('never stores a secret typed outside the form; stores the mask as a marker', async () => {
    const { edit } = setup();
    const typed = await edit({ values: { adminPassword: 'hunter2' } });
    expect(JSON.stringify(typed)).not.toContain('hunter2');
    expect(field(typed, 'adminPassword')).toMatchObject({
      state: 'invalid',
      reason: 'fill this in the form',
    });
    const masked = await edit({
      values: { ...filled, adminPassword: '*******', console: 'c-1' },
      fromForm: true,
    });
    expect(masked.values.adminPassword).toBe(SECRET_ENTERED);
    expect(field(masked, 'adminPassword').state).toBe('filled');
    expect(field(masked, 'console')).toMatchObject({
      state: 'filled',
      value: 'c-1',
    });
    expect(masked.readyForReview).toBe(true);
  });

  it('never takes a file content from the form, only its marker', async () => {
    const schema = linuxSchema();
    Object.assign((schema.steps[1].schema as any).properties, {
      sshKey: { type: 'string', title: 'SSH key', 'ui:field': 'PlatformFile' },
    });
    const { edit } = setup({ schema });
    const dataUrl = 'data:text/plain;base64,c2VjcmV0';
    const sent = await edit({ values: { sshKey: dataUrl }, fromForm: true });
    expect(sent.values).not.toHaveProperty('sshKey');
    expect(JSON.stringify(sent)).not.toContain('c2VjcmV0');
    expect(field(sent, 'sshKey')).toMatchObject({ kind: 'file' });
    const marked = await edit({
      values: { sshKey: SECRET_ENTERED },
      fromForm: true,
    });
    expect(marked.values.sshKey).toBe(SECRET_ENTERED);
    expect(field(marked, 'sshKey').state).toBe('filled');
  });

  it('treats a field secret under any branch as secret, from chat and from the form', async () => {
    const schema = linuxSchema();
    const page = schema.steps[1].schema as any;
    page.properties.mode = { type: 'string', enum: ['plain', 'secret'] };
    page.required = [...page.required, 'mode', 'key'];
    page.dependencies = {
      mode: {
        oneOf: [
          {
            properties: {
              mode: { const: 'plain' },
              key: { type: 'string', title: 'Key' },
            },
          },
          {
            properties: {
              mode: { const: 'secret' },
              key: { type: 'string', 'ui:field': 'PlatformSecret' },
            },
          },
        ],
      },
    };
    const { edit } = setup({ schema });
    const chat = await edit({
      values: { ...filled, mode: 'plain', key: 'abc' },
    });
    expect(field(chat, 'key').kind).toBe('secret');
    expect(chat.needsBrowserSubmit).toBe(true);
    expect(JSON.stringify(chat)).not.toContain('abc');
    const form = { ...filled, adminPassword: '*******', console: 'c-1' };
    const typed = await edit({
      current: chat,
      values: { ...form, mode: 'plain', key: 'abc' },
      fromForm: true,
    });
    expect(field(typed, 'key').kind).toBe('secret');
    expect(typed.needsBrowserSubmit).toBe(true);
    expect(JSON.stringify(typed)).not.toContain('abc');
    const marked = await edit({
      current: typed,
      values: { ...form, mode: 'plain', key: SECRET_ENTERED },
      fromForm: true,
    });
    expect(field(marked, 'key')).toMatchObject({
      kind: 'secret',
      state: 'filled',
    });
    expect(marked.readyForReview).toBe(true);
  });

  it('drops what the form no longer holds and keys it does not declare', async () => {
    const { edit } = setup();
    const first = await edit({ values: { ...filled, notes: 'hi' } });
    const synced = await edit({
      current: first,
      values: { ...filled, cpu: 8, extra: { junk: 1 } },
      fromForm: true,
    });
    expect(synced.values).not.toHaveProperty('notes');
    expect(synced.values).not.toHaveProperty('extra');
    expect(synced.values.cpu).toBe(8);
  });

  it('drops the value of a field whose branch switched off, with a note', async () => {
    const schema = linuxSchema();
    Object.assign(schema.steps[1].schema, {
      dependencies: {
        os: {
          oneOf: [
            { properties: { os: { const: 'ubuntu' } } },
            {
              properties: {
                os: { const: 'rhel' },
                license: { type: 'string' },
              },
              required: ['license'],
            },
          ],
        },
      },
    });
    const { edit } = setup({ schema });
    const rhel = await edit({ values: { os: 'rhel', license: 'L-1' } });
    expect(field(rhel, 'license').state).toBe('filled');
    const ubuntu = await edit({ current: rhel, values: { os: 'ubuntu' } });
    expect(ubuntu.values).not.toHaveProperty('license');
    expect(ubuntu.fields.map(f => f.path)).not.toContain('license');
    expect(ubuntu.notes).toEqual([
      "license was dropped: it doesn't apply to the current choices",
    ]);
  });

  it('says why a group cannot be chosen, and that choices are unavailable', async () => {
    const noGroups = await setup({ groups: [] }).edit();
    expect(field(noGroups, 'project')).toMatchObject({
      state: 'missing',
      reason: "you aren't a member of any group",
    });

    const base = linuxBackend();
    const { edit } = setup({}, url =>
      url.pathname === '/api/proxy/linux/tree' ? status(502) : base(url),
    );
    const broken = await edit({ values: filled });
    expect(field(broken, 'space')).toMatchObject({
      state: 'invalid',
      reason: 'choices unavailable right now',
    });
    const fresh = await edit();
    expect(field(fresh, 'space')).toMatchObject({
      state: 'missing',
      reason: 'choices unavailable right now',
    });
  });

  it('refuses a value over 16 KB with a reason and saves the rest', async () => {
    const { edit } = setup();
    const draft = await edit({
      values: { os: 'rhel', notes: 'x'.repeat(17 * 1024) },
    });
    expect(draft.values).not.toHaveProperty('notes');
    expect(field(draft, 'notes')).toMatchObject({
      state: 'invalid',
      reason: 'is too large to save (16 KB at most)',
    });
    expect(draft.values.os).toBe('rhel');
  });

  it('throws only for real faults: undeclared or unsafe paths, hidden templates', async () => {
    const { edit } = setup();
    await expect(edit({ values: { nope: 1 } })).rejects.toThrow(
      'Undeclared form field: nope',
    );
    await expect(edit({ values: { 'a..b': 1 } })).rejects.toThrow(
      'Invalid field path',
    );
    await expect(
      edit({ values: JSON.parse('{"__proto__": {"x": 1}}') }),
    ).rejects.toThrow('Invalid field path');
    await expect(edit({ clearFields: ['constructor'] })).rejects.toThrow(
      'Invalid field path',
    );
    // A nested value may not smuggle prototype keys either.
    const draft = await edit({
      values: { notes: JSON.parse('{"__proto__": 1}') },
    });
    expect(field(draft, 'notes').state).toBe('invalid');

    const hidden = setup({}, () => status(404));
    await expect(hidden.edit()).rejects.toThrow(
      'Template unavailable for the current user',
    );
    await expect(
      updateDraft({
        ...{ client: null as any, ctx: null as any },
        templateRef: 'https://evil.example/x',
      }),
    ).rejects.toThrow('Template is not enabled for chat drafting');
  });
});

describe('stored drafts', () => {
  const oldShape = {
    templateRef: LINUX,
    title: 'Create Linux machine',
    values: { space: 's1', zone: 'z1', 'bad..path': 1, cpu: [null] },
    fields: [{ path: 'space', state: 'filled' }],
    missingFields: ['network'],
    issues: [],
    readyForReview: false,
    checkedAt: '2026-01-01T00:00:00.000Z',
  };

  it('reads templateRef and safe values out of the old shape', () => {
    expect(upgradeStoredDraft(oldShape)).toEqual({
      templateRef: LINUX,
      values: { space: 's1', zone: 'z1' },
    });
    expect(upgradeStoredDraft({ templateRef: 'x', values: {} })).toBe(
      undefined,
    );
    expect(upgradeStoredDraft(null)).toBe(undefined);
  });

  it('re-derives an old draft and notes a field the template dropped', async () => {
    const { edit } = setup();
    const draft = await edit({ current: oldShape as any });
    expect(draft.values).toMatchObject({ space: 's1' });
    expect(draft.values).not.toHaveProperty('zone');
    expect(draft.notes).toEqual([
      'zone was dropped: the template no longer has this field',
      'Project: set to the only choice, team-a',
      'subnet: set to the only choice, 10.0.1.0/24',
    ]);
    expect(field(draft, 'space').state).toBe('filled');
  });
});

describe('draftSnapshot', () => {
  it('gives the model states and reasons but no secret values or titles', async () => {
    const { edit } = setup();
    const draft = await edit({
      values: { ...filled, adminPassword: '***' },
      fromForm: true,
    });
    const snapshot = JSON.stringify(draftSnapshot(draft));
    expect(snapshot).not.toContain(SECRET_ENTERED);
    expect(snapshot).not.toContain('Admin password');
    expect(draftSnapshot(draft)).toMatchObject({
      templateRef: LINUX,
      readyForReview: false,
      needsBrowserSubmit: true,
      values: { space: 's1' },
    });
    expect(draftSnapshot(undefined)).toMatchObject({ status: 'no_draft' });
  });
});

it('leaves the items of a list for more of the same as the user set them', async () => {
  const schema = linuxSchema();
  (schema.steps[1].schema.properties as any).more = {
    type: 'array',
    items: {
      type: 'object',
      properties: { cpu: { type: 'integer' }, os: { type: 'string' } },
    },
  };
  const { edit } = setup({ schema });
  const start = await edit({ values: { more: [{}, { cpu: 16 }] } });
  const next = await edit({ current: start, values: { cpu: 4, os: 'ubuntu' } });
  expect(next.values.more).toEqual([{}, { cpu: 16 }]);
});

it('says which item of a list still needs which field', async () => {
  const schema = linuxSchema();
  (schema.steps[1].schema.properties as any).more = {
    type: 'array',
    items: {
      type: 'object',
      title: 'Machine',
      required: ['cpu'],
      properties: { cpu: { type: 'integer', title: 'CPU cores' } },
    },
  };
  const { edit } = setup({ schema });
  const draft = await edit({ values: { more: [{ cpu: 2 }, {}] } });
  expect(field(draft, 'more')).toMatchObject({
    state: 'invalid',
    reason: 'Machine 2 still needs CPU cores',
  });
});

it('picks a field with one choice by itself, and the next one it unlocks', async () => {
  const { edit } = setup({ groups: ['team-a'] });
  const draft = await edit({ values: { space: 's1' } });
  expect(draft.values).toMatchObject({
    project: 'group:default/team-a',
    subnet: '10.0.1.0/24',
  });
  expect(draft.notes).toContain('Project: set to the only choice, team-a');
});

it('leaves a field with several choices to the user', async () => {
  const { edit } = setup({ groups: ['team-a', 'team-b'] });
  const draft = await edit();
  expect(draft.values).not.toHaveProperty('project');
  expect(field(draft, 'project').state).toBe('missing');
});

it('names each extra machine’s empty fields and values that are not allowed', async () => {
  const schema = linuxSchema();
  const mem = { type: 'integer', enum: [4, 8] };
  (schema.steps[1].schema.properties as any).memoryGib = mem;
  (schema.steps[1].schema.properties as any).more = {
    type: 'array',
    items: {
      type: 'object',
      properties: { cpu: { type: 'integer' }, memoryGib: mem },
    },
  };
  const { edit } = setup({ schema });
  const draft = await edit({
    values: { more: [{ cpu: 4, memoryGib: 2 }, { cpu: 4, memoryGib: 8 }, {}] },
  });
  expect(draft.repeat?.open).toEqual([['memoryGib'], [], ['cpu', 'memoryGib']]);
});
