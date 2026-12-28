import { runSmartAgentTurn, withoutRepeat } from './smart-agent';

const sse = (chunks: object[]) =>
  new Response(
    `${chunks
      .map(c => `data: ${JSON.stringify(c)}\n\n`)
      .join('')}data: [DONE]\n\n`,
    { headers: { 'content-type': 'text/event-stream' } },
  );

// vLLM-style providers (regolo) repeat the full call id and type on every chunk.
it('reads a streamed tool call whose id is repeated on every chunk', async () => {
  const id = 'chatcmpl-tool-a813a6dd39b3eb0d';
  const args = '{"scope": "visible", "note": "a long enough argument"}';
  const pieces = args.match(/.{1,3}/g)!;
  const sent: any[] = [];
  const out = await runSmartAgentTurn({
    mcp: { listTools: async () => [], callTool: async () => ({}) },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: { messages: [], turns: 0 },
    userMessage: 'list my requests',
    quotaEnabled: false,
    onModelProgress: () => {},
    fetchImpl: (async (_url: unknown, init: any) => {
      sent.push(JSON.parse(init.body));
      if (sent.length > 1)
        return sse([
          { choices: [{ delta: { content: 'Done.' }, finish_reason: 'stop' }] },
        ]);
      return sse([
        {
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id,
                    type: 'function',
                    function: { name: 'list_my_requests', arguments: '' },
                  },
                ],
              },
            },
          ],
        },
        ...pieces.map(p => ({
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id,
                    type: 'function',
                    function: { arguments: p },
                  },
                ],
              },
            },
          ],
        })),
        { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
      ]);
    }) as any,
  } as any);
  expect(out.degraded).toBeFalsy();
  const call = sent[1].messages.find((m: any) => m.tool_calls)?.tool_calls[0];
  expect(call).toMatchObject({
    id,
    function: { name: 'list_my_requests', arguments: args },
  });
});

it('shows the user their own request number, never the alias the model saw', async () => {
  const sent: any[] = [];
  const out = await runSmartAgentTurn({
    mcp: { listTools: async () => [], callTool: async () => ({}) },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: { messages: [], turns: 0 },
    userMessage: 'approve request 12',
    quotaEnabled: false,
    fetchImpl: (async (_url: unknown, init: any) => {
      sent.push(JSON.parse(init.body));
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: { content: 'I can’t approve USER_REQUEST_1.' },
              finish_reason: 'stop',
            },
          ],
        }),
      );
    }) as any,
  } as any);
  expect(JSON.stringify(sent[0].messages)).not.toContain('request 12');
  expect(out.reply).toBe('I can’t approve #12.');
});

it.each([
  [false, { enable_thinking: false }],
  [undefined, undefined],
])('thinking: %s sends chat_template_kwargs %j', async (thinking, kwargs) => {
  const sent: any[] = [];
  await runSmartAgentTurn({
    mcp: { listTools: async () => [], callTool: async () => ({}) },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm', thinking } as any,
    state: { messages: [], turns: 0 },
    userMessage: 'hello',
    quotaEnabled: false,
    fetchImpl: (async (_url: unknown, init: any) => {
      sent.push(JSON.parse(init.body));
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Hi.' }, finish_reason: 'stop' }],
        }),
      );
    }) as any,
  } as any);
  expect(sent[0].chat_template_kwargs).toEqual(kwargs);
});

it.each([
  ['en', 'אילו בקשות שלי נכשלו?', 'Reply in English'],
  ['he', 'which of my requests failed?', 'Reply in Hebrew'],
] as const)(
  'page language %s: the rule ends the user message',
  async (language, userMessage, rule) => {
    const sent: any[] = [];
    await runSmartAgentTurn({
      mcp: { listTools: async () => [], callTool: async () => ({}) },
      config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
      state: { messages: [], turns: 0 },
      userMessage,
      language,
      quotaEnabled: false,
      fetchImpl: (async (_url: unknown, init: any) => {
        sent.push(JSON.parse(init.body));
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
          }),
        );
      }) as any,
    } as any);
    const user = sent[0].messages.filter((m: any) => m.role === 'user').at(-1);
    expect(user.content).toBe(
      `${userMessage}\n\n[${rule}, the page language, even when the user writes in another language.]`,
    );
  },
);

it.each([
  [true, 'an admin'],
  [false, 'not an admin'],
])('the live admin check (%s) ends the user message', async (admin, said) => {
  const sent: any[] = [];
  await runSmartAgentTurn({
    mcp: { listTools: async () => [], callTool: async () => ({}) },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: { messages: [], turns: 0 },
    userMessage: 'retry my last failed request',
    admin,
    quotaEnabled: false,
    fetchImpl: (async (_url: unknown, init: any) => {
      sent.push(JSON.parse(init.body));
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
        }),
      );
    }) as any,
  } as any);
  const user = sent[0].messages.filter((m: any) => m.role === 'user').at(-1);
  expect(user.content).toMatch(
    new RegExp(`Pluto checked just now: the user is ${said}\\.\\]$`),
  );
});

it('leaves an earlier identical question and its answer out', () => {
  const h = [
    { role: 'user', content: 'retry my last failed one' },
    { role: 'assistant', content: 'old refusal' },
    { role: 'user', content: 'hey' },
    { role: 'assistant', content: 'hi' },
  ] as any;
  expect(withoutRepeat(h, ' retry my last failed one ')).toEqual(h.slice(2));
  expect(withoutRepeat(h, 'something new')).toEqual(h);
});

it('a follow-up without a number still shows the number asked about before', async () => {
  const say = (content: string) =>
    (async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content }, finish_reason: 'stop' }],
        }),
      )) as any;
  const base = {
    mcp: { listTools: async () => [], callTool: async () => ({}) },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    quotaEnabled: false,
  };
  const first = await runSmartAgentTurn({
    ...base,
    state: { messages: [], turns: 0 },
    userMessage: 'status of request 25',
    fetchImpl: say('USER_REQUEST_1 is running.'),
  } as any);
  const next = await runSmartAgentTurn({
    ...base,
    state: first.state,
    userMessage: 'is it done now?',
    fetchImpl: say('Yes, USER_REQUEST_1 is done.'),
  } as any);
  expect(next.reply).toBe('Yes, #25 is done.');
});

it('says #25 once when the model names it twice', async () => {
  const out = await runSmartAgentTurn({
    mcp: { listTools: async () => [], callTool: async () => ({}) },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: { messages: [], turns: 0 },
    userMessage: 'status of request 25',
    quotaEnabled: false,
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'Request USER_REQUEST_1 (USER_REQUEST_1) is done.',
              },
              finish_reason: 'stop',
            },
          ],
        }),
      )) as any,
  } as any);
  expect(out.reply).toBe('Request #25 is done.');
});

it.each([
  ['A copy of request #1 is ready.', 'A copy of request #26 is ready.'],
  ['Draft #1 is open.', 'Draft #1 is open.'],
])(
  'shows the typed number when the model writes the alias index: %s',
  async (said, shown) => {
    const out = await runSmartAgentTurn({
      mcp: { listTools: async () => [], callTool: async () => ({}) },
      config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
      state: { messages: [], turns: 0 },
      userMessage: 'a machine like #26',
      quotaEnabled: false,
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: said }, finish_reason: 'stop' }],
          }),
        )) as any,
    } as any);
    expect(out.reply).toBe(shown);
  },
);

it('tells the model the draft’s real state with every message', async () => {
  const sent: any[] = [];
  await runSmartAgentTurn({
    mcp: { listTools: async () => [], callTool: async () => ({}) },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: {
      messages: [],
      turns: 0,
      draft: {
        templateRef: 'template:default/x',
        values: { os: 'ubuntu', more: [{ os: 'ubuntu' }] },
        readyForReview: false,
        fields: [
          { path: 'os', state: 'invalid' },
          { path: 'cpu', state: 'filled' },
          { path: 'notes', state: 'optional' },
        ],
      },
    },
    userMessage: 'is it ready?',
    quotaEnabled: false,
    fetchImpl: (async (_url: unknown, init: any) => {
      sent.push(JSON.parse(init.body));
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
        }),
      );
    }) as any,
  } as any);
  const user = sent[0].messages.filter((m: any) => m.role === 'user').at(-1);
  expect(user.content).toContain(
    'not ready for review; still missing or invalid: os.',
  );
  expect(user.content).toContain(' more holds 1.');
  expect(user.content).not.toContain('ubuntu');
});

it('drops a repeated number at the start of a bracket', async () => {
  const out = await runSmartAgentTurn({
    mcp: { listTools: async () => [], callTool: async () => ({}) },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: { messages: [], turns: 0 },
    userMessage: 'a machine like #26',
    quotaEnabled: false,
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  'Based on #26 (#26, the Linux one). **#26** (#26) failed.',
              },
              finish_reason: 'stop',
            },
          ],
        }),
      )) as any,
  } as any);
  expect(out.reply).toBe('Based on #26 (the Linux one). **#26** failed.');
});

it('sends the model back when it refuses an action without asking Pluto', async () => {
  const sent: any[] = [];
  await runSmartAgentTurn({
    mcp: { listTools: async () => [], callTool: async () => ({}) },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: { messages: [], turns: 0 },
    userMessage: 'retry all failed',
    quotaEnabled: false,
    prepareAction: jest.fn(),
    fetchImpl: (async (_url: unknown, init: any) => {
      sent.push(JSON.parse(init.body));
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  "I can't retry requests — that's not an action I can perform.",
              },
              finish_reason: 'stop',
            },
          ],
        }),
      );
    }) as any,
  } as any);
  expect(JSON.stringify(sent.at(-1).messages)).toContain(
    'You refused without calling prepare_platform_action',
  );
});

it('points the model at the action before taking its tools when it only re-reads', async () => {
  const sent: any[] = [];
  await runSmartAgentTurn({
    mcp: {
      listTools: async () => [{ name: 'list_my_requests' }],
      callTool: async () => ({ requests: [] }),
    },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: { messages: [], turns: 0 },
    userMessage: 'retry all failed',
    quotaEnabled: false,
    prepareAction: jest.fn(),
    fetchImpl: (async (_url: unknown, init: any) => {
      sent.push(JSON.parse(init.body));
      const message =
        sent.length < 6
          ? {
              tool_calls: [
                {
                  id: `c${sent.length}`,
                  type: 'function',
                  function: { name: 'list_my_requests', arguments: '{}' },
                },
              ],
            }
          : { content: 'Which ones?' };
      return new Response(JSON.stringify({ choices: [{ message }] }));
    }) as any,
  } as any);
  const text = JSON.stringify(sent.at(-1).messages);
  expect(text).toContain('The requests are already read');
});

describe('a nudge the model ignores', () => {
  const run = async (replies: Array<(body: any) => Response>) => {
    const sent: any[] = [];
    await runSmartAgentTurn({
      mcp: {
        listTools: async () => [{ name: 'list_my_resources' }],
        callTool: async () => ({ resources: [] }),
      },
      config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
      state: { messages: [], turns: 0 },
      userMessage: 'what resources do i have',
      quotaEnabled: false,
      fetchImpl: (async (_url: unknown, init: any) => {
        const body = JSON.parse(init.body);
        sent.push(body);
        return (replies[sent.length - 1] ?? replies.at(-1)!)(body);
      }) as any,
    } as any);
    return sent;
  };
  const text = (content: string) => () =>
    new Response(JSON.stringify({ choices: [{ message: { content } }] }));
  it('makes the next call use a tool', async () => {
    const sent = await run([text('You have db-1.'), text('Nothing.')]);
    expect(sent[0].tool_choice).toBe('auto');
    expect(sent[1].tool_choice).toBe('required');
  });
  it('asks the usual way when the provider refuses a forced tool', async () => {
    const sent = await run([
      text('You have db-1.'),
      () =>
        new Response('{"error":"tool_choice unsupported"}', { status: 400 }),
      text('Nothing.'),
    ]);
    expect(sent[1].tool_choice).toBe('required');
    expect(sent[2].tool_choice).toBe('auto');
  });
  it('sends back a tool call written as text', async () => {
    const sent = await run([
      text('```json\n[{"tool": "list_my_resources", "args": {}}]\n```'),
      text('Nothing.'),
    ]);
    expect(JSON.stringify(sent[1].messages)).toContain(
      'You wrote a tool call as text',
    );
  });
});
