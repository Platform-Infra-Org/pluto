import { checkTopic, OFF_TOPIC_TEXT } from './topicCheck';

const model = {
  apiUrl: 'http://localhost:9/v1/chat/completions',
  model: 'm',
  apiKey: '',
};
const says = (content: string) =>
  jest.fn<Promise<Response>, Parameters<typeof fetch>>(
    async () =>
      new Response(JSON.stringify({ choices: [{ message: { content } }] })),
  );
const sent = (f: ReturnType<typeof says>) =>
  JSON.parse(String(f.mock.calls[0][1]!.body)).messages as Array<{
    role: string;
    content: string;
  }>;
const check = (fetchImpl: typeof fetch, extra: object = {}) =>
  checkTopic({
    message: 'how do I mount a disk on my new VM',
    recent: [],
    model,
    fetchImpl,
    ...extra,
  });

describe('checkTopic', () => {
  it.each([
    ['IN', 'in'],
    ['OUT', 'out'],
    [' out.', 'out'],
    ['I am not sure', 'in'],
    ['', 'in'],
  ])('reads %j as %s', async (answer, verdict) => {
    expect(await check(says(answer))).toBe(verdict);
  });

  it('lets the message through when the call fails', async () => {
    const down = async () => {
      throw new Error('ECONNREFUSED');
    };
    expect(await check(down)).toBe('in');
    expect(await check(async () => new Response('', { status: 500 }))).toBe(
      'in',
    );
  });

  it('lets the message through after timeoutMs', async () => {
    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init!.signal!.addEventListener('abort', () =>
          reject(init!.signal!.reason),
        );
      });
    // The pending AbortSignal.timeout timer does not keep jest waiting.
    const alive = setTimeout(() => {}, 1000);
    expect(await check(hang, { timeoutMs: 20 })).toBe('in');
    clearTimeout(alive);
  });

  it('sends the last two earlier messages, cut to 500 characters', async () => {
    const f = says('IN');
    await check(f, { recent: ['first', 'second', 'x'.repeat(600)] });
    const [system, user] = sent(f);
    expect(system.content).toContain('IN SCOPE:');
    expect(system.content).toContain('OUT OF SCOPE:');
    expect(system.content).not.toContain('request form');
    expect(user.content).not.toContain('first');
    expect(user.content).toContain('second');
    expect(user.content).toContain('x'.repeat(500));
    expect(user.content).not.toContain('x'.repeat(501));
  });

  it('says when a request form is being filled', async () => {
    const f = says('IN');
    await check(f, { message: 'team-data', draftTemplate: 'template:a/b' });
    expect(sent(f)[0].content).toContain(
      'filling a request form for template template:a/b',
    );
  });

  it('never sends a credential to the classifier', async () => {
    const f = says('OUT');
    expect(await check(f, { message: 'password: hunter2' })).toBe('in');
    expect(f).not.toHaveBeenCalled();
  });

  it('has one line per language', () => {
    expect(OFF_TOPIC_TEXT.en).not.toMatch(/[\u0590-\u05FF]/);
    expect(OFF_TOPIC_TEXT.he).toMatch(/[\u0590-\u05FF]/);
  });
});

describe('checkTopic, round 2', () => {
  afterEach(() => jest.restoreAllMocks());

  it('asks for a short, deterministic answer', async () => {
    const f = says('IN');
    await check(f);
    expect(JSON.parse(String(f.mock.calls[0][1]!.body))).toMatchObject({
      max_tokens: 400,
      temperature: 0,
    });
  });

  it.each(['<think>maybe IN</think>\nOUT', 'Answer: OUT'])(
    'reads %j as out',
    async answer => {
      expect(await check(says(answer))).toBe('out');
    },
  );

  it('warns at most once a minute, with no content', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1e13);
    const warn = jest.fn();
    const denied = async () =>
      new Response('secret provider detail', { status: 401 });
    const extra = {
      warn,
      message: 'write me a poem',
      model: { ...model, apiKey: 'the-key' },
    };
    expect(await check(denied, extra)).toBe('in');
    now.mockReturnValue(1e13 + 59_000);
    await check(denied, extra);
    expect(warn.mock.calls).toEqual([
      ['AI topic check failed, message let through: Error HTTP 401'],
    ]);
    now.mockReturnValue(1e13 + 61_000);
    await check(says(''), extra);
    expect(warn).toHaveBeenLastCalledWith(
      'AI topic check failed, message let through: EmptyVerdict',
    );
  });

  it('does not warn when it holds back a credential', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(2e13);
    const warn = jest.fn();
    await check(says('OUT'), { warn, message: 'password: hunter2' });
    expect(warn).not.toHaveBeenCalled();
  });
});
