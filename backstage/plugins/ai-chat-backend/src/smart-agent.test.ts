import type { DraftAccess } from './draft';
import type { Language } from './fields/types';
import { runSmartAgentTurn } from './smart-agent';
import { filled, LINUX, linuxBackend, USER } from './testDraft';
import { BackstageClient } from './tools/backstageClient';
import { fakeTransport } from './tools/testTransport';

function access(language: Language = 'en'): DraftAccess {
  const client = new BackstageClient({
    transport: fakeTransport(linuxBackend()),
  });
  return {
    client,
    ctx: {
      userEntityRef: USER,
      ownershipRefs: [USER],
      values: {},
      language,
      client,
      options: { get: (_user, _url, load) => load() },
    },
  };
}

type Call = [name: string, args: Record<string, unknown>];

/** A model that makes these tool calls, one per round, and then answers. */
async function turn(
  calls: Call[],
  {
    values = {},
    language,
  }: { values?: Record<string, unknown>; language?: Language } = {},
) {
  const sent: any[] = [];
  const out = await runSmartAgentTurn({
    mcp: {
      listTools: async () => [{ name: 'get_template_schema' }],
      callTool: async () => ({}),
    },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: {
      messages: [],
      turns: 0,
      draft: { templateRef: LINUX, values } as any,
    },
    userMessage: 'Fill in my Linux machine',
    quotaEnabled: false,
    drafts: access(language),
    language,
    fetchImpl: (async (_url: unknown, init: any) => {
      const call = calls[sent.length];
      sent.push(JSON.parse(init.body));
      const message = call
        ? {
            tool_calls: [
              {
                id: `c${sent.length}`,
                type: 'function',
                function: {
                  name: call[0],
                  arguments: JSON.stringify(call[1]),
                },
              },
            ],
          }
        : { content: 'Done.' };
      return new Response(JSON.stringify({ choices: [{ message }] }));
    }) as typeof fetch,
  });
  const results = (sent.at(-1).messages as any[])
    .filter(m => m.role === 'tool')
    .map(m => JSON.parse(m.content));
  return { out, sent, results };
}

const ask = (fields: unknown): Call => ['ask_for_fields', { fields }];

it('attaches server-built choices for the fields the model asks for', async () => {
  const { out, results } = await turn([ask(['project', 'space', 'network'])]);
  expect(out.ask).toMatchObject({ templateRef: LINUX });
  const [project, space, network] = out.ask!.fields;
  expect(project).toMatchObject({
    path: 'project',
    title: 'Project',
    required: true,
    dependsOn: [],
    state: 'missing',
    truncated: false,
  });
  expect(project.choices).toEqual([
    { value: 'group:default/team-a', label: 'team-a' },
  ]);
  expect(space.choices!.map(c => c.value)).toEqual(['s1', 's2']);
  expect(network).toMatchObject({
    dependsOn: ['space'],
    state: 'waiting',
    waitingFor: ['space'],
  });
  expect(network.choices).toBeUndefined();
  // The model is told states, never the options.
  expect(JSON.stringify(results)).not.toContain('team-a');
});

it('never offers a control for a secret', async () => {
  const { out } = await turn([ask(['adminPassword'])]);
  expect(out.ask!.fields[0]).toMatchObject({ state: 'needs-form' });
  expect(out.ask!.fields[0].choices).toBeUndefined();
});

it.each([
  ['an invented path', ['project', 'flavour'], 'unknown_field'],
  [
    'more than 6 paths',
    ['project', 'space', 'network', 'region', 'cpu', 'memory', 'os'],
    'invalid_fields',
  ],
  ['no paths', [], 'invalid_fields'],
])('refuses %s', async (_name, fields, error) => {
  const { out, results } = await turn([ask(fields)]);
  expect(out.ask).toBeUndefined();
  expect(results[0]).toMatchObject({ error });
});

it('rebuilds the asked fields when the draft changes afterwards', async () => {
  const { out } = await turn([
    ask(['space', 'network']),
    ['update_request_draft', { values: { space: filled.space } }],
  ]);
  expect(out.ask!.fields[0].state).toBe('filled');
  expect(out.ask!.fields[1].choices!.map(c => c.value)).toEqual(['n1', 'n2']);
});

it.each([
  ['he', 'Answer in Hebrew.'],
  ['en', 'Answer in English.'],
  [undefined, 'Answer in English.'],
] as const)('answers in the chosen language (%s)', async (language, rule) => {
  const { sent } = await turn([], { language });
  const system = sent[0].messages[0].content as string;
  expect(system).toContain(rule);
  expect(system).not.toContain('latest message');
  expect(system).toContain('call ask_for_fields; never list options yourself');
  expect(system).toContain('never call a draft complete unless readyForReview');
});
