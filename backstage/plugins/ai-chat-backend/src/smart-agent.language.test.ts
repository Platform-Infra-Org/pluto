import { runSmartAgentTurn } from './smart-agent';

// A provider that is rate-limiting every call.
const limited = (async () =>
  new Response('{"error":{"code":429}}', { status: 429 })) as typeof fetch;

const turn = (userMessage: string) =>
  runSmartAgentTurn({
    mcp: { listTools: async () => [], callTool: async () => ({}) },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: { messages: [], turns: 0 },
    userMessage,
    fetchImpl: limited,
    quotaEnabled: false,
  });

test('fallback messages follow the language of the question', async () => {
  const en = await turn('Show my latest requests');
  const he = await turn('הצג את הבקשות האחרונות שלי');
  expect(JSON.stringify(en)).toContain('rate-limiting');
  expect(JSON.stringify(en)).not.toMatch(/[֐-׿]/);
  expect(JSON.stringify(he)).toContain('ספק המודל מגביל');
});
