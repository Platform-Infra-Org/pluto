import {
  mockCredentials,
  mockServices,
  startTestBackend,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import request from 'supertest';
import * as actionsClient from './actionsClient';
import { aiChatPlugin } from './plugin';
import { OFF_TOPIC_TEXT } from './topicCheck';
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
  topicModel?: object,
) {
  const knex = await databases.init('SQLITE_3');
  const fake = { respond: linuxBackend(backend) };
  const tasks: unknown[] = [];
  jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (model && url.pathname.endsWith('/chat/completions'))
      return model(url, init);
    if (init?.method === 'POST' && url.pathname.endsWith('/v2/tasks')) {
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
                topicModel,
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
      notes: ['zone was dropped: the template no longer has this field'],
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

describe('the topic limit', () => {
  /** A model that answers the classifier with `verdict`, else 'ok'. */
  function topicModelStub(verdict: string) {
    const calls: {
      url: string;
      model: string;
      key: string;
      system: string;
    }[] = [];
    const respond = (url: URL, init?: RequestInit) => {
      const body = JSON.parse(String(init!.body));
      const classify = body.messages[0].content.startsWith('Decide if');
      calls.push({
        url: url.href,
        model: body.model,
        system: body.messages[0].content,
        key: new Headers(init!.headers).get('authorization') ?? '',
      });
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: classify ? verdict : 'ok' } }],
        }),
      );
    };
    return { calls, respond };
  }

  it.each([
    ['/chat', 'en'],
    ['/chat/stream', 'he'],
  ] as const)(
    'answers an off-topic message on %s with one line and no tools',
    async (path, language) => {
      const tool = jest.fn(async () => ({}));
      const listTools = jest.fn(async () => []);
      jest
        .mocked(actionsClient.createActionsToolClientFactory)
        .mockReturnValueOnce(() => ({ listTools, callTool: tool }));
      const model = topicModelStub('OUT');
      const { post, stored } = await setup({}, filled, model.respond);
      const before = (await stored()).draft;
      const res = await post(path, { message: 'write me a poem', language });
      expect(res.status).toBe(200);
      const payload =
        path === '/chat'
          ? res.body
          : JSON.parse(res.text.trim().split('\n').at(-1)!).payload;
      expect(payload.reply).toBe(OFF_TOPIC_TEXT[language]);
      expect(payload.toolsUsed).toEqual([]);
      // The draft stays on screen, shown in the current shape.
      expect(payload.draft).toMatchObject({ templateRef: LINUX });
      expect(payload.draft.pages).toBeDefined();
      expect(model.calls).toHaveLength(1);
      expect(listTools).not.toHaveBeenCalled();
      expect(tool).not.toHaveBeenCalled();
      const after = await stored();
      expect(after.draft).toEqual(before);
      expect(after.transcript!.slice(-2)).toMatchObject([
        { role: 'user', content: 'write me a poem' },
        { role: 'assistant', content: OFF_TOPIC_TEXT[language] },
      ]);
    },
  );

  it('checks with the main model when topicModel is unset', async () => {
    const model = topicModelStub('IN');
    const { post } = await setup({}, {}, model.respond);
    const res = await post('/chat', { message: 'how do I mount a disk?' });
    expect(res.body.reply).toBe('ok');
    expect(model.calls[0]).toMatchObject({
      url: 'http://localhost:9/v1/chat/completions',
      model: 'm',
      key: 'Bearer main-key',
    });
  });

  it('uses topicModel, and keeps the main key from another endpoint', async () => {
    const model = topicModelStub('OUT');
    const { post } = await setup({}, {}, model.respond, {
      url: 'http://127.0.0.1:8/v1/chat/completions',
      name: 'small',
    });
    await post('/chat', { message: 'write me a poem' });
    expect(model.calls).toMatchObject([
      {
        url: 'http://127.0.0.1:8/v1/chat/completions',
        model: 'small',
        key: '',
      },
    ]);
  });

  it.each(['/chat', '/chat/stream'])(
    'refuses an off-topic message on %s at the turn limit',
    async path => {
      const model = topicModelStub('OUT');
      const { post, stored, setTurns } = await setup({}, {}, model.respond);
      await setTurns(60);
      const before = await stored();
      const res = await post(path, { message: 'write me a poem' });
      if (path === '/chat') expect(res.status).toBe(503);
      else expect(res.text).toContain('"type":"error"');
      expect(res.text).not.toContain(OFF_TOPIC_TEXT.en);
      expect(model.calls).toHaveLength(0);
      const after = await stored();
      expect(after.transcript).toEqual(before.transcript);
      expect(after.turns).toBe(60);
    },
  );

  it('tells the check which form is being filled', async () => {
    const model = topicModelStub('OUT');
    const { post } = await setup({}, {}, model.respond);
    await post('/chat', { message: 'team-data' });
    expect(model.calls[0].system).toContain(`form for template ${LINUX}`);
  });
});
