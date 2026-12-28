import { Sessions } from '../sessions';
import { LINUX, linuxBackend, USER } from '../testDraft';
import { toolDefinitions } from './actions';
import { BackstageClient } from './backstageClient';
import { fakeTransport, status } from './testTransport';

const NAMES = [
  'describe_template_requirements',
  'list_field_choices',
  'check_request_values',
];
const tools = toolDefinitions({
  diagnosticsDeepRead: false,
  quotaEnabled: false,
});
const zod = require('zod').z;

function run(name: string, input: object, user: string | undefined = USER) {
  const backend = linuxBackend();
  const client = new BackstageClient({
    transport: fakeTransport(url =>
      url.pathname === '/api/auth/v1/userinfo'
        ? { userEntityRef: user, ownershipEntityRefs: [USER] }
        : backend(url),
    ),
  });
  const tool = tools.find(t => t.name === name)!;
  return tool.run(client, tool.input(zod).parse(input)) as Promise<any>;
}
const field = (out: any, path: string) =>
  out.fields.find((f: any) => f.path === path);

// None of the actions may save a draft.
const writes = (['acquire', 'save', 'finish'] as const).map(m =>
  jest.spyOn(Sessions.prototype, m),
);
// eslint-disable-next-line jest/no-standalone-expect -- checked after every test
afterEach(() => writes.forEach(w => expect(w).not.toHaveBeenCalled()));

it('registers the three actions', () => {
  expect(tools.map(t => t.name)).toEqual(expect.arrayContaining(NAMES));
});

it('describes every field of the template', async () => {
  const out = await run('describe_template_requirements', {
    templateRef: LINUX,
  });
  expect(out.pages).toEqual([
    { index: 0, title: 'Metadata' },
    { index: 1, title: 'Machine' },
  ]);
  expect(field(out, 'network')).toEqual({
    path: 'network',
    page: 0,
    title: 'network',
    kind: 'choice',
    required: true,
    dependsOn: ['space'],
    needsForm: false,
  });
  expect(field(out, 'adminPassword').needsForm).toBe(true);
  expect(field(out, 'console').needsForm).toBe(true);
});

it('checks values, listing what is still missing', async () => {
  const out = await run('check_request_values', {
    templateRef: LINUX,
    values: { project: 'group:default/team-a', adminPassword: 'hunter2' },
  });
  expect(field(out, 'project').state).toBe('filled');
  expect(field(out, 'space').state).toBe('missing');
  expect(field(out, 'network').state).toBe('waiting');
  expect(out.readyForReview).toBe(false);
  expect(JSON.stringify(out)).not.toContain('hunter2');
});

it('answers in the language asked for', async () => {
  const out = await run('check_request_values', {
    templateRef: LINUX,
    values: {},
    language: 'he',
  });
  expect(field(out, 'network').reason).toBe('יש לבחור קודם: space');
});

it('waits for the parent before listing choices', async () => {
  expect(
    await run('list_field_choices', { templateRef: LINUX, field: 'network' }),
  ).toEqual({ status: 'waiting', waitingFor: ['space'] });
});

it('lists the live choices under the given parent values', async () => {
  const out = await run('list_field_choices', {
    templateRef: LINUX,
    field: 'network',
    values: { space: 's1' },
  });
  expect(out.choices.map((c: any) => c.value)).toEqual(['n1', 'n2']);
});

it('resolves dynamic options for a signed-in user', async () => {
  const out = await run('resolve_dynamic_options', {
    templateRef: LINUX,
    fieldName: 'network',
    selectedValues: { space: 's1' },
  });
  expect(out.options.map((c: any) => c.value)).toEqual(['n1', 'n2']);
});

it('refuses a field without choices and a caller who is not a user', async () => {
  await expect(
    run('list_field_choices', { templateRef: LINUX, field: 'adminPassword' }),
  ).rejects.toThrow('Field has no choices');
  await expect(
    run('check_request_values', { templateRef: LINUX, values: {} }, ''),
  ).rejects.toThrow('signed-in user');
});

it('refuses a caller who is not a signed-in user before reading anything', async () => {
  const read: string[] = [];
  const client = new BackstageClient({
    transport: fakeTransport(url => {
      // What the userinfo lookup answers for a service principal.
      if (url.pathname === '/api/auth/v1/userinfo') return status(404);
      read.push(url.pathname);
      return linuxBackend()(url);
    }),
  });
  for (const name of [
    ...NAMES,
    'describe_template_form',
    'resolve_dynamic_options',
  ]) {
    const tool = tools.find(t => t.name === name)!;
    const input = {
      templateRef: LINUX,
      field: 'network',
      fieldName: 'network',
      values: {},
    };
    await expect(
      tool.run(client, tool.input(zod).parse(input)),
    ).rejects.toThrow('signed-in user');
  }
  expect(read).toEqual([]);
});
