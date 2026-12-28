import {
  mockCredentials,
  mockServices,
  startTestBackend,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import request from 'supertest';
import { aiChatPlugin } from './plugin';
import { Sessions } from './sessions';
import {
  type Backend,
  filled,
  LINUX,
  linuxBackend,
  linuxEntity,
  linuxSchema,
  USER,
} from './testDraft';

jest.setTimeout(60_000);

// Pass-through, so one test can watch the tools the chat would call.
jest.mock('./actionsClient', () => {
  const real = jest.requireActual('./actionsClient');
  return {
    createActionsToolClientFactory: jest.fn(
      real.createActionsToolClientFactory,
    ),
  };
});

const databases = TestDatabases.create({ disableDocker: true });
const AUTH = mockCredentials.user.header();

/** The Linux machine without its secret and its custom field. */
function plainSchema() {
  const schema = linuxSchema();
  const machine = schema.steps[1].schema as Record<string, any>;
  delete machine.properties.adminPassword;
  delete machine.properties.console;
  machine.required = ['cpu', 'os', 'subnet'];
  return schema;
}

async function setup(
  backend: Backend = {},
  values: object = {},
  model?: (url: URL, init?: RequestInit) => Response,
) {
  const knex = await databases.init('SQLITE_3');
  const fake: { respond: ReturnType<typeof linuxBackend>; taskCode?: number } =
    { respond: linuxBackend(backend) };
  const tasks: unknown[] = [];
  jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (model && url.pathname.endsWith('/chat/completions'))
      return model(url, init);
    if (init?.method === 'POST' && url.pathname.endsWith('/v2/tasks')) {
      if (fake.taskCode) return new Response('{}', { status: fake.taskCode });
      tasks.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ id: 'task-0001' }), { status: 201 });
    }
    const body = fake.respond(url) as { code?: number };
    return body?.code
      ? new Response('{}', { status: body.code })
      : new Response(JSON.stringify(body));
  });
  const { server } = await startTestBackend({
    features: [
      aiChatPlugin,
      mockServices.database.factory({ knex }),
      mockServices.rootConfig.factory({
        data: model
          ? {
              aiChat: {
                model: {
                  url: 'http://localhost:9/v1/chat/completions',
                  name: 'm',
                  apiKey: 'main-key',
                },
              },
            }
          : {},
      }),
      catalogServiceMock.factory({
        entities: [linuxEntity(backend.schema) as any],
      }),
    ],
  });
  // A conversation the chat already started a draft in.
  const sessions = new Sessions(knex);
  const s = await sessions.acquire(USER);
  await sessions.finish(s, {
    messages: [],
    turns: 1,
    transcript: [{ role: 'user', content: 'a linux vm', at: 'x' }],
    draft: { templateRef: LINUX, values } as any,
  });
  const post = (path: string, body: object) =>
    request(server)
      .post(`/api/ai-chat${path}`)
      .set('Authorization', AUTH)
      .send({ sessionId: s.id, ...body });
  const get = (path: string, query: Record<string, string>) =>
    request(server)
      .get(`/api/ai-chat${path}`)
      .set('Authorization', AUTH)
      .query({ sessionId: s.id, ...query });
  const stored = async () => (await sessions.read(USER, s.id))!;
  const setTurns = async (turns: number) => {
    const held = await sessions.acquire(USER, s.id);
    await sessions.finish(held, { ...held.state, turns });
  };
  return { post, get, stored, setTurns, fake, tasks, id: s.id, server };
}

afterEach(() => jest.restoreAllMocks());

describe('draft endpoints', () => {
  it('answers a bad value with a field state, not an error', async () => {
    const { post } = await setup();
    const res = await post('/draft/edit', {
      values: { ...filled, region: 'r9' },
    });
    expect(res.status).toBe(200);
    const region = res.body.draft.fields.find((f: any) => f.path === 'region');
    expect(region).toMatchObject({ state: 'invalid', value: 'r9' });
    expect(res.body.draft.values.space).toBe('s1');
  });

  it('refuses a field the template does not declare', async () => {
    const { post } = await setup();
    expect((await post('/draft/edit', { values: { nope: 1 } })).status).toBe(
      400,
    );
  });

  it('keeps one user out of another user’s draft', async () => {
    const { server, id } = await setup();
    const res = await request(server)
      .post('/api/ai-chat/draft/edit')
      .set('Authorization', mockCredentials.user.header('user:default/eve'))
      .send({ sessionId: id, values: { os: 'rhel' } });
    expect(res.status).toBe(403);
  });

  it('says network is waiting for space, then lists the live choices', async () => {
    const { get } = await setup();
    const waiting = await get('/draft/choices', { field: 'network' });
    expect(waiting.status).toBe(200);
    expect(waiting.body).toEqual({ status: 'waiting', waitingFor: ['space'] });

    const spaces = await get('/draft/choices', { field: 'space', search: '1' });
    expect(spaces.body).toEqual({
      status: 'ok',
      choices: [{ value: 's1', label: 's1' }],
      truncated: false,
    });
    expect(
      (await get('/draft/choices', { field: 'adminPassword' })).status,
    ).toBe(400);
  });

  it('lists choices under parent values not saved in the draft yet', async () => {
    const { get, stored } = await setup();
    const res = await get('/draft/choices', {
      field: 'network',
      values: JSON.stringify({ space: 's1' }),
    });
    expect(res.body.choices.map((c: any) => c.value)).toEqual(['n1', 'n2']);
    expect((await stored()).draft?.values).not.toHaveProperty('space');
    expect(
      (await get('/draft/choices', { field: 'network', values: 'nope' }))
        .status,
    ).toBe(400);
  });

  it('syncs the form: a secret mask becomes a marker, never the value', async () => {
    const { post, stored } = await setup();
    const res = await post('/draft/sync', {
      formData: { ...filled, adminPassword: '****', console: 'c-1' },
      language: 'en',
    });
    expect(res.status).toBe(200);
    expect(res.body.draft.values.adminPassword).toBe('__secret_entered__');
    expect(res.body.draft.readyForReview).toBe(true);
    const state = JSON.stringify(await stored());
    expect(state).toContain('__secret_entered__');
    expect(state).not.toContain('****');
  });

  it('never stores a secret or file inside a list, at any depth', async () => {
    const schema = linuxSchema();
    (schema.steps[1].schema as Record<string, any>).properties.disks = {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          password: { type: 'string' },
          pin: { type: 'string', 'ui:widget': 'password' },
          key: { type: 'string', 'ui:field': 'PlatformFile' },
          nested: {
            type: 'array',
            items: { properties: { token: { type: 'string' } } },
          },
        },
      },
    };
    const { post, stored } = await setup({ schema });
    const disks = [
      {
        label: 'data',
        password: 'hunter2',
        pin: '9911',
        key: 's3://uploads/k.pem',
        nested: [{ token: 'tok-abc' }],
      },
    ];
    for (const [path, body] of [
      ['/draft/sync', { formData: { ...filled, disks } }],
      ['/draft/edit', { values: { disks } }],
    ] as const) {
      const res = await post(path, body);
      expect(res.status).toBe(200);
      const state = JSON.stringify(await stored());
      for (const secret of ['hunter2', '9911', 's3://uploads', 'tok-abc'])
        expect(state).not.toContain(secret);
      expect(JSON.stringify(res.body)).not.toContain('hunter2');
    }
  });

  describe('never stores a secret a branch reveals in the same request', () => {
    const plain = { type: 'string', title: 'PIN' };
    const branches: Record<string, (m: Record<string, any>) => void> = {
      'dependencies.oneOf': m => {
        m.properties.mode = { type: 'string', enum: ['plain', 'hidden'] };
        m.dependencies = {
          mode: {
            oneOf: [
              { properties: { mode: { enum: ['plain'] }, pin: plain } },
              {
                properties: {
                  mode: { enum: ['hidden'] },
                  pin: { ...plain, 'ui:widget': 'password' },
                },
              },
            ],
          },
        };
      },
      'if/then': m => {
        m.properties.mode = { type: 'string', enum: ['plain', 'hidden'] };
        m.if = { properties: { mode: { const: 'hidden' } } };
        m.then = {
          properties: { pin: { ...plain, 'ui:field': 'PlatformSecret' } },
        };
        m.else = { properties: { pin: plain } };
      },
      'a free-form object': m => {
        m.properties.mode = { type: 'string', enum: ['plain', 'hidden'] };
        m.properties.pin = { type: 'object', title: 'Config' };
      },
    };
    for (const [name, add] of Object.entries(branches))
      for (const route of ['/draft/sync', '/draft/edit'])
        it(`${name} via ${route}`, async () => {
          const schema = linuxSchema();
          add(schema.steps[1].schema as Record<string, any>);
          const { post, stored } = await setup({ schema }, { mode: 'plain' });
          const pin =
            name === 'a free-form object'
              ? { password: 'hunter2', nested: [{ token: 'hunter2' }] }
              : 'hunter2';
          const values = { mode: 'hidden', pin };
          const res = await post(
            route,
            route === '/draft/sync'
              ? { formData: { ...filled, ...values } }
              : { values },
          );
          expect(res.status).toBe(200);
          expect(JSON.stringify(await stored())).not.toContain('hunter2');
          expect(JSON.stringify(res.body)).not.toContain('hunter2');
        });
  });

  it('sends a secret draft to the browser instead of submitting it here', async () => {
    const { post, tasks } = await setup();
    await post('/draft/sync', {
      formData: { ...filled, adminPassword: '****', console: 'c-1' },
    });
    expect((await post('/draft/review', {})).status).toBe(200);
    const prepare = await post('/draft/submit/prepare', {});
    expect(prepare.status).toBe(409);
    expect(prepare.body).toEqual({ error: 'browser_submit_required' });
    const submit = await post('/draft/submit', { confirmationToken: 'x' });
    expect(submit.status).toBe(409);
    expect(submit.body).toEqual({ error: 'browser_submit_required' });
    expect(tasks).toEqual([]);
  });

  it('will not prepare a browser submit with region missing', async () => {
    const { post } = await setup();
    const { region, ...rest } = filled;
    await post('/draft/edit', { values: rest });
    const res = await post('/draft/browser-submit/prepare', {});
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(false);
    expect(
      res.body.draft.fields.find((f: any) => f.path === 'region').state,
    ).toBe('missing');
  });

  it('records a browser submit once', async () => {
    const { post, get, stored } = await setup();
    await post('/draft/sync', { formData: { ...filled, console: 'c-1' } });
    // The secret is still to be typed: the form checks it, not the server.
    const prepare = await post('/draft/browser-submit/prepare', {});
    expect(prepare.body).toEqual({ ok: true, challenge: expect.any(String) });
    const record = () =>
      post('/draft/browser-submit/record', {
        challenge: prepare.body.challenge,
        taskId: 'task-0042',
      });
    expect((await record()).body).toEqual({ ok: true });
    const again = await record();
    expect(again.status).toBe(409);
    expect((await stored()).submission?.taskId).toBe('task-0042');
    // Submitted: nothing more can be edited or submitted.
    expect((await post('/draft/edit', { values: { os: 'rhel' } })).status).toBe(
      409,
    );
    expect((await get('/draft/choices', { field: 'space' })).body.status).toBe(
      'ok',
    );
  });

  it('refuses a browser submit when the template dropped a field, saying which', async () => {
    const { post, fake } = await setup();
    await post('/draft/sync', { formData: { ...filled, console: 'c-1' } });
    const schema = linuxSchema();
    const metadata = schema.steps[0].schema as Record<string, any>;
    delete metadata.properties.region;
    metadata.required = ['project', 'space', 'network'];
    fake.respond = linuxBackend({ schema });

    const res = await post('/draft/browser-submit/prepare', {});
    expect(res.body.ok).toBe(false);
    expect(res.body.draft.notes).toEqual([
      'region was dropped: the template no longer has this field',
    ]);
    // Checked again, nothing changed: now it may go.
    const again = await post('/draft/browser-submit/prepare', {});
    expect(again.body.ok).toBe(true);
  });

  it('submits a draft without secrets through the confirmed flow', async () => {
    const schema = plainSchema();
    const { post, tasks } = await setup({ schema });
    await post('/draft/edit', { values: filled });
    expect((await post('/draft/browser-submit/prepare', {})).body.error).toBe(
      'browser_submit_not_needed',
    );
    expect((await post('/draft/review', {})).status).toBe(200);
    const prepare = await post('/draft/submit/prepare', {});
    expect(prepare.status).toBe(200);
    const submit = await post('/draft/submit', {
      confirmationToken: prepare.body.confirmationToken,
    });
    expect(submit.status).toBe(201);
    expect(tasks).toEqual([
      {
        templateRef: LINUX,
        values: { ...filled },
        secrets: {},
      },
    ]);
  });

  it('merges one extra machine into the list as it is now', async () => {
    const schema = plainSchema();
    (schema.steps[1].schema as any).properties.more = {
      type: 'array',
      items: { type: 'object', properties: { cpu: { type: 'integer' } } },
    };
    const { post, stored } = await setup(
      { schema },
      { more: [{ cpu: 2 }, {}] },
    );
    const res = await post('/draft/edit', {
      values: {},
      item: { path: 'more', index: 1, values: { cpu: 8 } },
    });
    expect(res.status).toBe(200);
    expect((await stored()).draft?.values.more).toEqual([
      { cpu: 2 },
      { cpu: 8 },
    ]);
    expect(
      (
        await post('/draft/edit', {
          values: {},
          item: { path: 'more', index: 5, values: { cpu: 8 } },
        })
      ).body.error,
    ).toBe('item_not_found');
  });

  it('fills a list of machines item by item, adding one at the end', async () => {
    const schema = plainSchema();
    (schema.steps[1].schema as any).properties.machines = {
      type: 'array',
      title: 'Machines',
      minItems: 1,
      items: {
        type: 'object',
        title: 'Machine',
        required: ['size', 'image'],
        properties: {
          size: { type: 'integer', minimum: 1 },
          image: { type: 'string', enum: ['a', 'b'] },
        },
      },
    };
    (schema.steps[1].schema as any).required = ['machines'];
    const { post, stored } = await setup({ schema }, {});
    const save = (index: number, values: object) =>
      post('/draft/edit', {
        values: {},
        item: { path: 'machines', index, values },
      });
    await post('/draft/edit', { values: { cpu: 2 } });
    expect((await stored()).draft?.list).toMatchObject({
      path: 'machines',
      item: 'Machine',
      fields: [
        { path: 'machines.size', required: true },
        { path: 'machines.image', required: true },
      ],
      open: [],
    });

    expect((await save(0, { size: 4 })).status).toBe(200);
    expect((await stored()).draft?.list?.open).toEqual([['machines.image']]);
    expect((await stored()).draft?.readyForReview).toBe(false);
    await save(0, { image: 'a' });
    await save(1, { size: 8, image: 'b' });
    const { draft } = await stored();
    expect(draft?.values.machines).toEqual([
      { size: 4, image: 'a' },
      { size: 8, image: 'b' },
    ]);
    expect(draft?.list?.open).toEqual([[], []]);
    expect((await save(5, { size: 1 })).body.error).toBe('item_not_found');
  });

  it('closes a draft submitted on the creation page, only for its own task', async () => {
    const { post, stored, fake } = await setup(
      { schema: plainSchema() },
      { cpu: 4 },
    );
    await post('/draft/edit', { values: { cpu: 6 } });
    const linux = fake.respond;
    const task = {
      createdAt: new Date().toISOString(),
      spec: { templateInfo: { entityRef: LINUX }, user: { ref: USER } },
    };
    let shown: object = task;
    fake.respond = url =>
      url.pathname.endsWith('/v2/tasks/task-0077') ? shown : linux(url);
    const submitted = () =>
      post('/draft/submitted', { slot: 1, taskId: 'task-0077' });

    for (const wrong of [
      { ...task, createdAt: '2020-01-01T00:00:00Z' },
      { ...task, spec: { ...task.spec, user: { ref: 'user:default/eve' } } },
      {
        ...task,
        spec: {
          ...task.spec,
          templateInfo: { entityRef: 'template:default/other' },
        },
      },
    ]) {
      shown = wrong;
      expect((await submitted()).status).toBe(409);
      expect((await stored()).submission).toBeUndefined();
    }

    shown = task;
    expect((await submitted()).body.submission.taskId).toBe('task-0077');
    // Reported twice (a reload of the task page): nothing new.
    expect((await submitted()).status).toBe(200);
    // The next request starts clean, not on the finished draft.
    const next = await post('/draft/switch', { templateRef: LINUX });
    expect(next.body.drafts).toHaveLength(1);
    expect(next.body.draft.values.cpu).not.toBe(6);
    expect((await stored()).submitted).toEqual([
      expect.objectContaining({ taskId: 'task-0077' }),
    ]);
  });

  it('starts a draft of a picked template beside the open one', async () => {
    const { post, fake } = await setup({ schema: plainSchema() }, { cpu: 4 });
    const linux = fake.respond;
    fake.respond = url =>
      linux(new URL(url.href.replaceAll('other-machine', 'linux-machine')));
    const pick = (name: string) =>
      post('/draft/switch', { templateRef: `template:default/${name}` });

    const started = await pick('other-machine');
    expect(started.status).toBe(200);
    expect(started.body.draft.templateRef).toBe(
      'template:default/other-machine',
    );
    expect(started.body.drafts).toHaveLength(2);

    // Picked again: the open draft, with its values, not a second copy.
    const back = await pick('linux-machine');
    expect(back.body.draft.values.cpu).toBe(4);
    expect(back.body.drafts).toHaveLength(2);
  });

  it('keeps the open draft when the picked template is not available', async () => {
    const { post, stored } = await setup({ schema: plainSchema() }, { cpu: 4 });
    for (const templateRef of ['template:default/nope', 'not-a-ref'])
      expect(
        (await post('/draft/switch', { templateRef })).status,
      ).toBeGreaterThanOrEqual(400);
    const state = await stored();
    expect(state.draft!.templateRef).toBe(LINUX);
    expect(state.drafts ?? []).toEqual([]);
  });

  it('refuses a form saved for another draft tab', async () => {
    const { post } = await setup({ schema: plainSchema() });
    const res = await post('/draft/edit', { values: { cpu: 4 }, draftSlot: 2 });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'draft_switched', slot: 2 });
  });

  it('keeps a draft the Scaffolder clearly refused submittable', async () => {
    const t = await setup({ schema: plainSchema() });
    await t.post('/draft/edit', { values: filled });
    await t.post('/draft/review', {});
    t.fake.taskCode = 400;
    let token = (await t.post('/draft/submit/prepare', {})).body
      .confirmationToken;
    const refused = await t.post('/draft/submit', { confirmationToken: token });
    expect(refused.status).toBe(422);
    expect(refused.body.code).toBe('submission_refused');
    t.fake.taskCode = undefined;
    await t.post('/draft/review', {});
    token = (await t.post('/draft/submit/prepare', {})).body.confirmationToken;
    expect(
      (await t.post('/draft/submit', { confirmationToken: token })).status,
    ).toBe(201);
  });

  describe('when the template drops a field after review', () => {
    const NOTE = 'region was dropped: the template no longer has this field';
    async function reviewedThenChanged() {
      const t = await setup({ schema: plainSchema() });
      await t.post('/draft/edit', { values: filled });
      expect((await t.post('/draft/review', {})).status).toBe(200);
      const prepared = await t.post('/draft/submit/prepare', {});
      const changed = plainSchema();
      const metadata = changed.steps[0].schema as Record<string, any>;
      delete metadata.properties.region;
      metadata.required = ['project', 'space', 'network'];
      t.fake.respond = linuxBackend({ schema: changed });
      return { ...t, token: prepared.body.confirmationToken };
    }

    it('prepare names the field and saves the re-checked draft', async () => {
      const { post, stored, tasks } = await reviewedThenChanged();
      const res = await post('/draft/submit/prepare', {});
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({
        error: 'draft_changed',
        draft: { notes: [NOTE] },
      });
      const state = await stored();
      expect(state.draft?.values).not.toHaveProperty('region');
      expect(state.review).toBeUndefined();
      expect(tasks).toEqual([]);
    });

    it('submit names the field and submits nothing', async () => {
      const { post, tasks, token } = await reviewedThenChanged();
      const res = await post('/draft/submit', { confirmationToken: token });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({
        error: 'draft_changed',
        draft: { notes: [NOTE] },
      });
      expect(tasks).toEqual([]);
    });
  });

  it('prepares a browser submit for a secret draft saved in the old shape', async () => {
    const { post } = await setup({}, { ...filled, console: 'c-1' });
    const res = await post('/draft/browser-submit/prepare', {});
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, challenge: expect.any(String) });
  });

  it('reopens a conversation saved with the old draft shape', async () => {
    const { server, id } = await setup({}, { space: 's1', zone: 'z' });
    const res = await request(server)
      .get(`/api/ai-chat/conversations/${id}`)
      .set('Authorization', AUTH);
    expect(res.status).toBe(200);
    expect(res.body.draft).toMatchObject({
      values: { space: 's1', cpu: 2 },
      notes: [
        'zone was dropped: the template no longer has this field',
        'Project: set to the only choice, team-a',
        'subnet: set to the only choice, 10.0.1.0/24',
      ],
    });
  });
});

const HEBREW = /[\u0590-\u05FF]/;

describe('the chosen language', () => {
  const answer = () =>
    new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }));

  async function progressOf(
    post: Awaited<ReturnType<typeof setup>>['post'],
    body: object,
  ) {
    const res = await post('/chat/stream', body);
    expect(res.status).toBe(200);
    const events = res.text
      .trim()
      .split('\n')
      .map(line => JSON.parse(line));
    expect(events.at(-1).type).toBe('result');
    return events.filter(e => e.type === 'progress').map(e => e.label);
  }

  it.each([
    ['en', 'אני רוצה מכונה'],
    ['he', 'a linux vm please'],
  ])('writes every progress line in %s', async (language, message) => {
    const { post, stored } = await setup({}, {}, answer);
    const lines = await progressOf(post, { message, language });
    expect(lines.length).toBeGreaterThan(2);
    for (const line of lines) expect(HEBREW.test(line)).toBe(language === 'he');
    expect((await stored()).language).toBe(language);
    // A later message without a language keeps the conversation's.
    const later = await progressOf(post, { message: 'and?' });
    expect(HEBREW.test(later.join(''))).toBe(language === 'he');
  });

  it('gives field reasons in the request language, else the stored one', async () => {
    const { post, stored } = await setup();
    const region = async (body: object) => {
      const res = await post('/draft/edit', {
        values: { ...filled, region: 'r9' },
        ...body,
      });
      return res.body.draft.fields.find((f: any) => f.path === 'region').reason;
    };
    expect(await region({ language: 'he' })).toMatch(HEBREW);
    expect((await stored()).language).toBe('he');
    expect(await region({})).toMatch(HEBREW);
    expect(await region({ language: 'en' })).not.toMatch(HEBREW);
    expect((await stored()).language).toBe('en');
  });
});

describe('the turn limit', () => {
  it('refuses a message at the turn limit without calling the model', async () => {
    const calls: string[] = [];
    const model = (url: URL) => {
      calls.push(url.href);
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'ok' } }] }),
      );
    };
    const { post, stored, setTurns } = await setup({}, {}, model);
    await setTurns(60);
    const before = await stored();
    const res = await post('/chat/stream', { message: 'write me a poem' });
    expect(res.text).toContain('"type":"error"');
    expect(calls).toHaveLength(0);
    const after = await stored();
    expect(after.transcript).toEqual(before.transcript);
    expect(after.turns).toBe(60);
  });
});

describe('draft answers', () => {
  it('are never cached', async () => {
    const { post } = await setup({ schema: plainSchema() });
    const res = await post('/draft/submit/status', {});
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
