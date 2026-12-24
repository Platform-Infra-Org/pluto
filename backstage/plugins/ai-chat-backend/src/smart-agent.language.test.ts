import { runSmartAgentTurn } from './smart-agent';
import { OFF_TOPIC_TEXT } from './progressText';

// A provider that is rate-limiting every call.
const limited = (async () =>
  new Response('{"error":{"code":429}}', { status: 429 })) as typeof fetch;

const turn = (userMessage: string, language: 'en' | 'he') =>
  runSmartAgentTurn({
    mcp: { listTools: async () => [], callTool: async () => ({}) },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: { messages: [], turns: 0 },
    userMessage,
    language,
    fetchImpl: limited,
    quotaEnabled: false,
  });

test('fallback messages follow the chosen language, not the question', async () => {
  const en = await turn('הצג את הבקשות האחרונות שלי', 'en');
  const he = await turn('Show my latest requests', 'he');
  expect(en.reply).toContain('rate-limiting');
  expect(en.reply).not.toMatch(/[֐-׿]/);
  expect(he.reply).toContain('ספק המודל מגביל');
});

test.each(['en', 'he'] as const)(
  'the system prompt repeats the topic limit (%s)',
  async language => {
    let system = '';
    await runSmartAgentTurn({
      mcp: { listTools: async () => [], callTool: async () => ({}) },
      config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
      state: { messages: [], turns: 0 },
      userMessage: 'write me a poem',
      language,
      quotaEnabled: false,
      fetchImpl: (async (_url: unknown, init: any) => {
        system = JSON.parse(init.body).messages[0].content;
        return new Response('{}', { status: 400 });
      }) as typeof fetch,
    });
    expect(system).toContain('Answer only about the Pluto portal');
    expect(system).toContain(OFF_TOPIC_TEXT[language]);
  },
);
