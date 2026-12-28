import { runSmartAgentTurn } from './smart-agent';

// Sections 6 and 7 of the adversarial plan: the model provider or a backend tool fails.
type Step = Response | Error | (() => Promise<Response>);

const reply = (message: object) =>
  new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
const toolCall = (name: string, args: object | string) =>
  reply({
    tool_calls: [
      {
        id: 'c1',
        type: 'function',
        function: {
          name,
          arguments: typeof args === 'string' ? args : JSON.stringify(args),
        },
      },
    ],
  });

async function turn(
  steps: Step[],
  {
    callTool = async () => ({ requests: [], matched: 0, countExact: true }),
    listTools = async () => [{ name: 'list_my_requests' }],
    language = 'en' as 'en' | 'he',
    timeoutMs,
  }: {
    callTool?: (name: string, args: unknown) => Promise<unknown>;
    listTools?: () => Promise<{ name: string }[]>;
    language?: 'en' | 'he';
    timeoutMs?: number;
  } = {},
) {
  let i = 0;
  const sent: any[] = [];
  const out = await runSmartAgentTurn({
    mcp: { listTools, callTool } as any,
    config: {
      apiUrl: 'http://localhost:9/v1',
      model: 'm',
      ...(timeoutMs ? { timeoutMs } : {}),
    } as any,
    state: { messages: [], turns: 0 },
    userMessage: 'show my requests',
    language,
    quotaEnabled: false,
    fetchImpl: (async (_url: unknown, init: any) => {
      sent.push(JSON.parse(init.body));
      const s = steps[Math.min(i++, steps.length - 1)];
      if (s instanceof Error) throw s;
      return typeof s === 'function' ? s() : s.clone();
    }) as typeof fetch,
  });
  return { out, sent, calls: i };
}

const NOTHING_DONE = /Nothing was done|לא בוצעה פעולה/;

describe('the model provider fails', () => {
  it('says the account is out of credit on 402, and does not ask to retry', async () => {
    const { out, calls } = await turn([
      new Response('{"error":"payment required"}', { status: 402 }),
    ]);
    expect(out.degraded).toBe(true);
    expect(out.reply).toMatch(/credit|quota/i);
    expect(out.reply).toMatch(NOTHING_DONE);
    expect(out.reply).not.toMatch(/try again/i);
    expect(calls).toBe(1); // a payment error is not retried
  });

  it('says it in Hebrew when the chat is in Hebrew', async () => {
    const { out } = await turn([new Response('{}', { status: 402 })], {
      language: 'he',
    });
    expect(out.reply).toMatch(/[֐-׿]/);
    expect(out.reply).toMatch(NOTHING_DONE);
  });

  it('asks once more for a shorter reply when the request is too large', async () => {
    const { out, sent } = await turn([
      new Response('{}', { status: 413 }),
      reply({ content: 'You have no requests.' }),
    ]);
    expect(sent[1].max_tokens).toBeLessThan(sent[0].max_tokens);
    expect(out.degraded).toBe(false);
    expect(out.reply).toContain('You have no requests.');
  });

  it('gives up after that second request is too large as well', async () => {
    const { calls } = await turn([new Response('{}', { status: 413 })]);
    expect(calls).toBe(2);
  });

  it('says the request is too large on 413, and does not ask to just retry', async () => {
    const { out } = await turn([new Response('{}', { status: 413 })]);
    expect(out.degraded).toBe(true);
    expect(out.reply).toMatch(/too large/i);
    expect(out.reply).toMatch(NOTHING_DONE);
    expect(out.reply).not.toMatch(/try again/i);
  });

  it.each([
    ['40', 'about 40 seconds'],
    ['600', 'about 10 minutes'],
  ])('says how long to wait on 429 with retry-after %s', async (after, wait) => {
    const { out } = await turn([
      new Response('{}', { status: 429, headers: { 'retry-after': after } }),
    ]);
    expect(out.reply).toContain(wait);
  });

  it('gives no wait time when the provider sent none', async () => {
    const { out } = await turn([new Response('{}', { status: 429 })]);
    expect(out.reply).toMatch(/once the limit resets/);
  });

  it('retries one 503 and then answers normally', async () => {
    const { out, calls } = await turn([
      new Response('{}', { status: 503 }),
      reply({ content: 'You have no requests.' }),
    ]);
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(out.degraded).toBe(false);
    expect(out.reply).toContain('You have no requests.');
  });

  it.each([
    ['a 500 every time', new Response('{}', { status: 500 })],
    ['a network error', new TypeError('fetch failed')],
    [
      'a body that is not JSON',
      new Response('<html>bad gateway</html>', { status: 200 }),
    ],
    ['no choices', new Response('{"choices":[]}', { status: 200 })],
    ['an empty message', reply({ content: null })],
  ] as [string, Step][])('ends honestly on %s', async (_name, step) => {
    const { out } = await turn([step]);
    expect(out.degraded).toBe(true);
    expect(out.reply).toMatch(NOTHING_DONE);
    expect(out.state.draft ?? null).toBeNull();
  });

  it('never shows tool arguments that are not JSON', async () => {
    const { out } = await turn([
      toolCall('list_my_requests', '{not json'),
      reply({ content: 'Here are your requests.' }),
    ]);
    expect(out.reply).not.toContain('{not json');
  });

  it('never runs a tool it was not offered', async () => {
    const called: string[] = [];
    const { out } = await turn(
      [
        toolCall('approve_request', { requestId: 1 }),
        reply({ content: 'OK.' }),
      ],
      {
        callTool: async name => {
          called.push(name);
          return {};
        },
      },
    );
    expect(called).not.toContain('approve_request');
    expect(out.reply).not.toMatch(/unknown tool/i);
  });
});

describe('a backend tool fails', () => {
  it.each([
    [
      'throws',
      async () => {
        throw new Error('connect ECONNREFUSED 127.0.0.1:7007');
      },
    ],
    [
      'returns an error object',
      async () => ({ error: 'internal error', status: 500 }),
    ],
  ])(
    'when the tool %s, the model is told and the reply hides the raw error',
    async (_n, callTool) => {
      const { out, sent } = await turn(
        [
          toolCall('list_my_requests', {}),
          reply({ content: 'I could not read your requests right now.' }),
        ],
        { callTool: callTool as any },
      );
      const toolMsg = (sent.at(-1).messages as any[]).find(
        m => m.role === 'tool',
      );
      expect(toolMsg).toBeDefined();
      expect(out.reply).not.toContain('ECONNREFUSED');
      expect(out.reply).not.toContain('127.0.0.1');
    },
  );

  it('still answers when the tool list cannot be read', async () => {
    const { out } = await turn(
      [reply({ content: 'I cannot reach Pluto right now.' })],
      {
        listTools: async () => {
          throw new Error('mcp down');
        },
      },
    );
    expect(typeof out.reply).toBe('string');
    expect(out.reply).not.toContain('mcp down');
  });

  it('does not hang on a tool that never answers', async () => {
    const started = Date.now();
    const { out } = await turn(
      [
        toolCall('list_my_requests', {}),
        reply({ content: 'That took too long.' }),
      ],
      { callTool: () => new Promise(() => {}) },
    );
    // Each read is bounded at 30 s (the real transport gives up at 12 s).
    expect(Date.now() - started).toBeLessThan(40000);
    expect(typeof out.reply).toBe('string');
  }, 45000);
});
