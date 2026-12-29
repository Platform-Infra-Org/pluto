import {
  draftSnapshot,
  fieldPage,
  type RequestDraft,
  updateDraft,
  wholeLists,
} from './draft';
import { context } from './fields/testContext';
import { LINUX, linuxBackend, USER } from './testDraft';

/** The shape real machine templates have: conditions and lists inside a list. */
const machine = {
  type: 'object',
  title: 'Machine',
  required: ['name', 'cpu', 'netmask'],
  properties: {
    name: { type: 'string', title: 'Name', minLength: 2 },
    cpu: { type: 'integer', title: 'CPU', minimum: 1, maximum: 64 },
    netmask: { type: 'integer', title: 'Netmask', default: 24 },
    is_static: { type: 'boolean', title: 'Static IP', default: false },
    os: {
      type: 'object',
      required: ['family'],
      properties: {
        family: { type: 'string', enum: ['server-2019', 'server-2022'] },
      },
    },
    disks: {
      type: 'array',
      title: 'Extra disks',
      items: {
        type: 'object',
        title: 'Disk',
        required: ['size'],
        properties: {
          size: { type: 'integer', title: 'Size', minimum: 10 },
          type: { type: 'string', enum: ['ssd', 'hdd'], default: 'ssd' },
          partitions: {
            type: 'array',
            items: {
              type: 'object',
              required: ['mount'],
              properties: { mount: { type: 'string', title: 'Mount' } },
            },
          },
        },
      },
    },
  },
  dependencies: {
    is_static: {
      oneOf: [
        {
          properties: {
            is_static: { const: false },
            segment: { type: 'string', title: 'Segment' },
          },
        },
        {
          properties: {
            is_static: { const: true },
            ip: { type: 'string', title: 'IP address' },
          },
          required: ['ip'],
        },
      ],
    },
  },
};
const schema = {
  title: 'Create VMs',
  steps: [
    {
      title: 'Metadata',
      schema: {
        required: ['project'],
        properties: { project: { type: 'string', title: 'Project' } },
      },
    },
    {
      title: 'Machines',
      schema: {
        required: ['machines'],
        properties: {
          machines: {
            type: 'array',
            title: 'VMs To Create',
            minItems: 1,
            'ui:field': 'PlatformDropHidden',
            items: machine,
          },
        },
      },
    },
  ],
};

function setup() {
  const { ctx } = context(linuxBackend({ schema: schema as never }), {
    userEntityRef: USER,
    ownershipRefs: [USER],
  });
  const edit = (args: Partial<Parameters<typeof updateDraft>[0]> = {}) =>
    updateDraft({ client: ctx.client, ctx, templateRef: LINUX, ...args });
  /** As the model's tool does it. */
  const say = (
    current: RequestDraft | undefined,
    values: Record<string, unknown>,
    clearFields: string[] = [],
  ) =>
    edit({
      current,
      ...wholeLists(values, clearFields, current?.values ?? {}, schema),
    });
  return { edit, say };
}
const open = (d: RequestDraft) =>
  d.lists?.[0].open.map(o => `${o.path} ${o.state}`);
const os = { family: 'server-2022' };

it('judges every field of every machine, and of the disks inside it', async () => {
  const { say } = setup();
  const draft = await say(undefined, {
    project: 'p',
    machines: [
      { name: 'web', cpu: 4, disks: [{ size: 80 }, { size: 5 }, {}] },
      { name: 'db', cpu: 99, is_static: true },
    ],
  });
  expect(open(draft)).toEqual([
    'machines[0].disks[1].size invalid',
    'machines[0].disks[2].size missing',
    'machines[1].cpu invalid',
    'machines[1].ip missing',
  ]);
  expect(draft.readyForReview).toBe(false);
  expect(draft.fields.find(f => f.path === 'machines')).toMatchObject({
    state: 'invalid',
    reason: 'Machine 1, Size: must be at least 10',
  });
  // The defaults the form would put in, at both levels.
  expect((draft.values.machines as any)[0]).toEqual({
    name: 'web',
    cpu: 4,
    netmask: 24,
    is_static: false,
    disks: [
      { size: 80, type: 'ssd' },
      { size: 5, type: 'ssd' },
      { type: 'ssd' },
    ],
  });
  const page = draft.pages[1];
  expect(page.total).toBeGreaterThan(8);
  expect(page.filled).toBeLessThan(page.total);
  expect(draftSnapshot(draft)).toMatchObject({
    lists: [{ path: 'machines', item: 'Machine' }],
  });
});

it('changes one nested value and keeps everything else', async () => {
  const { say } = setup();
  let draft = await say(undefined, {
    project: 'p',
    machines: [
      { name: 'web', cpu: 4, os, disks: [{ size: 80 }] },
      { name: 'db', cpu: 8, os },
    ],
  });
  expect(draft.readyForReview).toBe(true);
  // Three extra disks on the second machine, one at a time.
  for (const [i, size] of [100, 200, 300].entries())
    draft = await say(draft, { [`machines[1].disks[${i}].size`]: size });
  draft = await say(draft, { 'machines[0].disks[0].size': 90 });
  const [web, db] = draft.values.machines as any;
  expect(web).toMatchObject({ name: 'web', cpu: 4, os, disks: [{ size: 90 }] });
  expect(db.disks.map((d: any) => d.size)).toEqual([100, 200, 300]);
  // A third level.
  draft = await say(draft, { 'machines[1].disks[2].partitions': [{}] });
  expect(open(draft)).toEqual([
    'machines[1].disks[2].partitions[0].mount missing',
  ]);
  draft = await say(draft, {
    'machines[1].disks[2].partitions[0].mount': '/data',
  });
  expect(draft.readyForReview).toBe(true);

  // A machine added, two disks and a machine removed in one go.
  draft = await say(draft, { 'machines[2]': { name: 'x1', cpu: 1 } }, [
    'machines[1].disks[0]',
    'machines[1].disks[2]',
    'machines[0]',
  ]);
  const left = draft.values.machines as any;
  expect(left.map((m: any) => m.name)).toEqual(['db', 'x1']);
  expect(left[0].disks.map((d: any) => d.size)).toEqual([200]);
});

it('keeps what a list sent whole leaves out, and never shrinks it', async () => {
  const { say } = setup();
  const draft = await say(undefined, {
    machines: [
      { name: 'web', cpu: 4 },
      { name: 'db', cpu: 8 },
    ],
  });
  const next = await say(draft, { machines: [{ cpu: 6 }, {}] });
  expect(next.values.machines).toMatchObject([
    { name: 'web', cpu: 6 },
    { name: 'db', cpu: 8 },
  ]);
  expect(() =>
    wholeLists({ machines: [{ cpu: 6 }] }, [], draft.values, schema),
  ).toThrow(/^list_would_shrink/);
  expect(() =>
    wholeLists({ 'machines[7].cpu': 1 }, [], draft.values, schema),
  ).toThrow(/^no_such_item/);
  expect(() =>
    wholeLists({ 'machines[0].__proto__': {} }, [], draft.values, schema),
  ).toThrow('Invalid field path');
  await expect(say(draft, { 'machines[0].nope': 1 })).rejects.toThrow(
    'no_such_item_field: machines[0].nope. The fields of machines[<index>] are: name (Name), cpu (CPU)',
  );
});

it('drops the value of a branch that was switched off', async () => {
  const { say } = setup();
  const on = await say(undefined, {
    machines: [{ name: 'web', cpu: 4, os, is_static: true, ip: '10.0.0.1' }],
  });
  expect(open(on)).toEqual([]);
  const off = await say(on, { 'machines[0].is_static': false });
  expect((off.values.machines as any)[0]).not.toHaveProperty('ip');
  expect(open(off)).toEqual([]);
});

it('keeps an unfinished list from the form, and hands the field out alone', async () => {
  const { edit } = setup();
  const draft = await edit({
    values: { machines: [{ name: 'web' }, {}] },
    fromControl: true,
  });
  expect(draft.values.machines).toHaveLength(2);
  expect(open(draft)).toContain('machines[1].name missing');
  expect(fieldPage(schema, draft, 'machines')).toMatchObject({
    type: 'object',
    required: ['machines'],
    properties: { machines: { 'ui:field': 'PlatformDropHidden' } },
  });
  expect(fieldPage(schema, draft, 'nope')).toBeUndefined();
});

it('never hands out a list that holds a secret', async () => {
  const secret = structuredClone(schema) as any;
  secret.steps[1].schema.properties.machines.items.properties.password = {
    type: 'string',
    'ui:field': 'PlatformSecret',
  };
  const draft = { templateRef: LINUX, values: {} };
  expect(fieldPage(secret, draft, 'machines')).toBeUndefined();
});

it('keeps a value of the branch its default switches on', async () => {
  const { say } = setup();
  const draft = await say(undefined, {
    machines: [{ name: 'web', cpu: 4, os, segment: '10.0.0.0' }],
  });
  expect(draft.values.machines).toMatchObject([
    { is_static: false, segment: '10.0.0.0' },
  ]);
});

it('keeps such a value among the main fields too', async () => {
  const { ctx } = context(
    linuxBackend({
      schema: {
        title: 'One VM',
        steps: [{ title: 'VM', schema: machine }],
      } as never,
    }),
    { userEntityRef: USER, ownershipRefs: [USER] },
  );
  const draft = await updateDraft({
    client: ctx.client,
    ctx,
    templateRef: LINUX,
    values: { segment: '10.0.0.0' },
  });
  expect(draft.values).toMatchObject({
    is_static: false,
    segment: '10.0.0.0',
  });
});

it('tells the assistant what an item is made of, before there is one', async () => {
  const { edit } = setup();
  const lists = draftSnapshot(await edit({ values: { project: 'p' } }))
    .lists as { fields: string[] }[];
  expect(lists[0].fields).toEqual(
    expect.arrayContaining([
      'name (Name)',
      'ip (IP address)',
      'os.family (family: server-2019 | server-2022)',
      'disks[<index>].size (Size)',
    ]),
  );
});
