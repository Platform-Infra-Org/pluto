import type { DraftAccess } from './draft';
import type { Language } from './fields/types';
import {
  countAsked,
  choiceNamesOf,
  draftJob,
  formWordsOf,
  listNouns,
  localTimes,
  maskQuestion,
  modelHistory,
  requestFacts,
  looksLikePassword,
  requestStatesLine,
  runSmartAgentTurn,
  statedForAll,
  savedItemsLine,
  toAllowed,
  toDeclared,
  unsaidChoices,
  withoutPlutoLines,
} from './smart-agent';
import { filled, LINUX, linuxBackend, linuxSchema, USER } from './testDraft';
import { BackstageClient } from './tools/backstageClient';
import { fakeTransport } from './tools/testTransport';

function access(
  language: Language = 'en',
  schema?: ReturnType<typeof linuxSchema>,
): DraftAccess {
  const client = new BackstageClient({
    transport: fakeTransport(linuxBackend({ schema })),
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
    schema,
    answer = 'Done.',
    history,
    message = 'Fill in my Linux machine',
    noDraft,
    copies,
    copyFrom,
    submitted,
    tools = [],
    toolData = { id: 1, state: 'FAILED' },
    callTool = async () => toolData,
  }: {
    values?: Record<string, unknown>;
    language?: Language;
    schema?: ReturnType<typeof linuxSchema>;
    answer?: string;
    history?: { role: string; content: string }[];
    message?: string;
    noDraft?: boolean;
    copies?: number[];
    copyFrom?: Record<string, string>;
    submitted?: { title: string; taskId: string; requestId?: number }[];
    tools?: string[];
    toolData?: Record<string, unknown>;
    callTool?: (name: string, args: any) => Promise<Record<string, unknown>>;
  } = {},
) {
  const sent: any[] = [];
  const out = await runSmartAgentTurn({
    mcp: {
      listTools: async () => [
        { name: 'get_template_schema' },
        ...tools.map(name => ({ name })),
      ],
      callTool,
    },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: {
      messages: [],
      turns: 0,
      submitted,
      ...(noDraft ? {} : { draft: { templateRef: LINUX, values } as any }),
      ...(history
        ? {
            platformAgentV2: {
              version: 2,
              history,
              ...(copies ? { copies } : {}),
              ...(copyFrom ? { copyFrom } : {}),
              entries: {},
              last: { requests: [], resources: [], templates: [] },
              lastSources: {},
            } as any,
          }
        : {}),
    },
    userMessage: message,
    quotaEnabled: false,
    drafts: access(language, schema),
    language,
    fetchImpl: (async (_url: unknown, init: any) => {
      const call = calls[sent.length];
      sent.push(JSON.parse(init.body));
      const modelMessage = call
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
        : { content: answer };
      return new Response(
        JSON.stringify({ choices: [{ message: modelMessage }] }),
      );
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
    // The user's only group is picked by itself.
    state: 'filled',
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

describe('several of one thing', () => {
  // The Machine page gains a list of more machines, like "Additional machines".
  const withList = () => {
    const schema = linuxSchema();
    (schema.steps[1].schema.properties as any).more = {
      type: 'array',
      items: {
        type: 'object',
        properties: { cpu: { type: 'integer' }, os: { type: 'string' } },
      },
    };
    return schema;
  };
  const draftCall = (values: object, count?: number): Call => [
    'update_request_draft',
    { values, ...(count ? { count } : {}) },
  ];

  it('puts the others in the list of one draft, count being the total', async () => {
    const { out } = await turn([draftCall({ cpu: 4, os: 'ubuntu' }, 3)], {
      schema: withList(),
    });
    // Page 1 is shared; each extra one's own values are the user's to fill.
    expect((out.state as any).draft.values.more).toEqual([{}, {}]);
    expect((out.state as any).drafts ?? []).toEqual([]);
  });

  it('gives every machine the values one message states for all of them', async () => {
    const { out } = await turn([draftCall({ cpu: 4, os: 'ubuntu' }, 2)], {
      schema: withList(),
      message: 'create 2 linux vms with 4 cpu',
    });
    // 4 cpu was typed for both; the OS was the model's pick, left to the user.
    expect((out.state as any).draft.values.more).toEqual([{ cpu: 4 }]);
  });

  it('keeps a value stated for all even when the model writes the item', async () => {
    const { out } = await turn(
      [['update_request_draft', { values: { cpu: 4, more: [{ cpu: 4 }] } }]],
      { schema: withList(), message: 'create 2 linux vms with 4 cpu' },
    );
    expect((out.state as any).draft.values.more).toEqual([{ cpu: 4 }]);
  });

  it('keeps the list length when the model writes the list whole', async () => {
    const { out } = await turn(
      [
        [
          'update_request_draft',
          {
            values: { more: [{ cpu: 4 }, { cpu: 4 }, { cpu: 4 }, { cpu: 4 }] },
          },
        ],
      ],
      {
        schema: withList(),
        values: { more: [{}, {}, {}] },
        message: 'give them all 4 cpu',
      },
    );
    expect((out.state as any).draft.values.more).toHaveLength(3);
  });

  it('lets a written list grow by one when the user asks for one more', async () => {
    const { out } = await turn(
      [
        [
          'update_request_draft',
          { values: { more: [{}, {}, {}, { cpu: 8 }] } },
        ],
      ],
      {
        schema: withList(),
        values: { more: [{}, {}, {}] },
        message: 'add one more with 8 cpu',
      },
    );
    expect((out.state as any).draft.values.more).toHaveLength(4);
  });

  it('removes from the end when the count goes down', async () => {
    const { out } = await turn([draftCall({}, 3)], {
      schema: withList(),
      values: { more: [{ cpu: 1 }, { cpu: 2 }, { cpu: 3 }, { cpu: 4 }] },
    });
    expect((out.state as any).draft.values.more).toEqual([
      { cpu: 1 },
      { cpu: 2 },
    ]);
  });

  it('gives every machine the value when the user says all of them', async () => {
    const { out } = await turn([draftCall({ cpu: 8 })], {
      schema: withList(),
      values: { more: [{}, { cpu: 2 }] },
      message: 'make all of them 8 cpu',
    });
    expect((out.state as any).draft.values.more).toEqual([
      { cpu: 8 },
      { cpu: 8 },
    ]);
  });

  it('changes one machine of the list, numbered as the chat shows them', async () => {
    const { out } = await turn(
      [
        [
          'update_request_draft',
          { values: {}, listItem: { position: 3, values: { cpu: 16, x: 1 } } },
        ],
      ],
      { schema: withList(), values: { more: [{}, {}, {}] } },
    );
    expect((out.state as any).draft.values.more).toEqual([{}, { cpu: 16 }, {}]);
  });

  it('makes as many as the user typed when a new draft has no count', async () => {
    const { out } = await turn(
      [
        [
          'update_request_draft',
          { templateRef: 'T1', values: { cpu: 4 }, newDraft: true },
        ],
      ],
      { schema: withList(), message: 'i want 3 linux machines' },
    );
    expect((out.state as any).draft.values.more).toEqual([{}, {}]);
  });

  it('leaves the extra ones alone when the main fields change', async () => {
    const { out } = await turn([draftCall({ os: 'rhel' }, 3)], {
      schema: withList(),
      values: {
        cpu: 4,
        os: 'ubuntu',
        more: [
          { cpu: 4, os: 'ubuntu' },
          { cpu: 8, os: 'ubuntu' },
        ],
      },
    });
    expect((out.state as any).draft.values.more).toEqual([
      { cpu: 4, os: 'ubuntu' },
      { cpu: 8, os: 'ubuntu' },
    ]);
  });

  it('adds one more with only the values the user gave', async () => {
    const { out } = await turn(
      [['update_request_draft', { addOne: { cpu: 16, subnet: 'x' } }]],
      {
        schema: withList(),
        values: { cpu: 4, os: 'ubuntu', more: [{ cpu: 4, os: 'ubuntu' }] },
        message: 'add one more with 16 cpu',
      },
    );
    expect((out.state as any).draft.values.more).toEqual([
      { cpu: 4, os: 'ubuntu' },
      { cpu: 16 },
    ]);
  });

  it('adds one more with a guessed field name mapped to the form', async () => {
    const { out } = await turn(
      [['update_request_draft', { addOne: { cores: 8 } }]],
      {
        schema: withList(),
        values: { cpu: 4, os: 'ubuntu', more: [] },
        message: 'add one more machine with 8 cores',
      },
    );
    expect((out.state as any).draft.values.more).toEqual([{ cpu: 8 }]);
  });

  it('a list written whole keeps what each item had', async () => {
    const { out } = await turn(
      [['update_request_draft', { values: { cpu: 16, more: [{}] } }]],
      {
        schema: withList(),
        values: { cpu: 4, os: 'ubuntu', more: [{ cpu: 8 }] },
        message: 'the first one 16 cpu, the second keep as is',
      },
    );
    expect((out.state as any).draft.values.more).toEqual([{ cpu: 8 }]);
  });

  it('makes separate drafts when the form has no such list', async () => {
    const { out } = await turn([draftCall({ cpu: 4 }, 3)]);
    expect((out.state as any).drafts).toHaveLength(2);
  });
});

it('reminds the model once when it claims a draft change it never made', async () => {
  const { sent } = await turn([], { answer: "I've set the OS to Ubuntu." });
  expect(sent).toHaveLength(2);
  expect(JSON.stringify(sent[1].messages)).toContain(
    'The draft did not change in this turn',
  );
});

it('corrects a reply that calls an unready draft ready', async () => {
  const { sent } = await turn([], {
    answer: 'Your draft is ready for review.',
    values: { cpu: 4 },
  });
  expect(sent).toHaveLength(2);
  expect(JSON.stringify(sent[1].messages)).toContain(
    'The draft is not ready for review',
  );
});

it('says the truth itself when the model calls it ready again', async () => {
  const { out } = await turn([], {
    answer: 'Your draft is ready for review.',
    values: { cpu: 4 },
  });
  expect(out.reply).toContain('Pluto: this draft is not ready yet.');
  expect(out.reply).not.toContain('Your draft is ready for review');
});

it('drops the main fields’ values the model copies into a list item', async () => {
  const schema = linuxSchema();
  (schema.steps[1].schema.properties as any).more = {
    type: 'array',
    items: {
      type: 'object',
      properties: { cpu: { type: 'integer' }, os: { type: 'string' } },
    },
  };
  const { out } = await turn(
    [
      [
        'update_request_draft',
        { values: { cpu: 4, more: [{ cpu: 4, os: 'rhel' }] } },
      ],
    ],
    { schema, values: { os: 'ubuntu' }, message: 'the second one runs rhel' },
  );
  // cpu 4 was the main one's: left for the user. rhel was this item's own.
  expect((out.state as any).draft.values.more).toEqual([{ os: 'rhel' }]);
});

it('sends back, then replaces, a reply naming requests no tool returned', async () => {
  const { sent, out } = await turn([], {
    answer: 'R1 and R2 wait for your approval. Confirm through the card.',
  });
  expect(sent).toHaveLength(2);
  expect(JSON.stringify(sent[1].messages)).toContain(
    'R1, R2 did not come from any tool result',
  );
  expect(JSON.stringify(sent[1].messages)).toContain(
    'No confirmation card exists',
  );
  expect(out.reply).toContain('Pluto: I could not check this answer');
  expect(out.reply).not.toContain('R1');
});

it('does not show the model an earlier reply that made requests up', async () => {
  const { sent } = await turn([], {
    answer: 'Nothing waits for you.',
    history: [
      { role: 'user', content: 'what waits for me?' },
      { role: 'assistant', content: 'R7 by Alice waits for you.' },
    ],
  });
  expect(JSON.stringify(sent[0].messages)).not.toContain('Alice');
});

it.each([
  'Added a third machine to the list.',
  'Done — the second machine was added.',
  'הוספה מכונה שלישית.',
])(
  'reminds the model when it says "%s" without calling the tool',
  async answer => {
    const { sent } = await turn([], { answer });
    expect(sent).toHaveLength(2);
    expect(JSON.stringify(sent[1].messages)).toContain(
      'The draft did not change in this turn',
    );
  },
);

it('reminds the model when its draft call changed nothing but it claims a change', async () => {
  const { sent } = await turn(
    [['update_request_draft', { values: { cpu: 4 } }]],
    {
      answer: 'Added one more machine.',
      values: { cpu: 4 },
    },
  );
  expect(JSON.stringify(sent.at(-1).messages)).toContain(
    'The draft did not change in this turn',
  );
});

it('says the draft did not change when the model claims a change again', async () => {
  const { out } = await turn([], { answer: 'Added one more machine.' });
  expect(out.reply).toContain('Pluto: the draft did not change in this reply.');
});

it('keeps words shaped like aliases when the chat has none of that kind', async () => {
  const { sent, out } = await turn([], {
    answer: 'Store the logs in an S3 bucket at priority P1.',
  });
  expect(sent).toHaveLength(1);
  expect(out.reply).toContain('S3 bucket at priority P1');
});

describe('countAsked', () => {
  it.each([
    ['i want 3 linux machines in tenant-alpha', 3],
    ['create 2 vms', 2],
    ['אני רוצה 4 מכונות לינוקס', 4],
    ['אני רוצה 3 מכונות', 3],
    ['a linux machine with 8 cpu', 1],
    ['1000 machines', 1],
  ])('%s -> %d', (text, n) => expect(countAsked(text)).toBe(n));
});

describe('statedForAll', () => {
  it.each([
    ['create 2 linux vms with 2gb ram and 4 cpu', 4, true],
    ['create 2 linux vms with 2gb ram and 4 cpu', 2, true],
    ['create 2 linux vms with 2gb ram and 4 cpu', 8, false],
    ['2 machines on ubuntu 24.04', 'ubuntu-24.04', true],
    ['make the first one 16 cpu', 16, false],
  ])('%s / %s -> %s', (q, v, yes) => expect(statedForAll(q, v)).toBe(yes));
  it.each([
    ['create 2 linux vms with 2gb ram and 4 cpu', 'memoryGib', 4, false],
    ['create 2 linux vms with 2gb ram and 4 cpu', 'memoryGib', 2, true],
    ['create 2 linux vms with 2gb ram and 4 cpu', 'cpu', 4, true],
    ['create 2 linux vms with 2gb ram and 4 cpu', 'cpu', 2, false],
    ['צור 2 מכונות עם 8 ליבות', 'cpu', 8, true],
  ])('%s / %s %s -> %s', (q, path, v, yes) =>
    expect(statedForAll(q, v, { path })).toBe(yes),
  );
});

describe('secrets typed in chat', () => {
  it.each([
    'create windows vm admin password is Passw0rd!123',
    'the password is Secret123!',
    'pwd: x9y8z7',
    'הסיסמה היא Abc123!',
    'my api key is sk-abcdefghijklmnop1234',
    'set the admin pass to Hunter2!!',
  ])('refuses "%s" before the model sees it', text =>
    expect(() => maskQuestion(text)).toThrow('Credentials are not accepted'),
  );
  it.each([
    'is a password required?',
    'i forgot my password',
    'pass 2 machines to the team',
    'pass to the next page',
    'admin username is administrator',
  ])('lets "%s" through', text =>
    expect(() => maskQuestion(text)).not.toThrow(),
  );
});

it('never shows the model the note kept in place of a scoped reply', async () => {
  const { sent } = await turn([], {
    history: [
      { role: 'user', content: 'show me all requests' },
      {
        role: 'assistant',
        content:
          'Scoped operator data was checked; re-read authorized data before answering follow-ups.',
      },
    ],
  });
  expect(JSON.stringify(sent[0].messages)).not.toContain(
    'Scoped operator data',
  );
  expect(JSON.stringify(sent[0].messages)).toContain('show me all requests');
});

it.each([
  'I set the memory to 16.',
  'I removed the memory value.',
  "I've switched to the Windows draft.",
  'המערכת כבר מוגדרת ל-RHEL.',
])('catches the claim "%s" when nothing changed', async answer => {
  const { sent } = await turn([], { answer });
  expect(JSON.stringify(sent[1].messages)).toContain(
    'The draft did not change in this turn',
  );
});

it('drops the false sentences when the model claims a change again', async () => {
  const { out } = await turn([], {
    answer: 'Done — I set the memory to 16. Pick a space next.',
  });
  expect(out.reply).not.toContain('I set the memory');
  expect(out.reply).toContain('Pick a space next.');
  expect(out.reply).toContain('Pluto: the draft did not change in this reply.');
});

describe('toAllowed', () => {
  const schema = {
    steps: [
      {
        schema: {
          properties: {
            os: {
              enum: ['ubuntu-24.04', 'rhel-9', 'debian-12'],
              enumNames: [
                'Ubuntu 24.04 LTS',
                'Red Hat Enterprise Linux 9',
                'Debian 12',
              ],
            },
          },
        },
      },
    ],
  };
  it.each([
    ['rhel', 'rhel-9'],
    ['Ubuntu', 'ubuntu-24.04'],
    ['red hat', 'rhel-9'],
    ['windows', 'windows'],
    ['rhel-9', 'rhel-9'],
  ])('%s -> %s', (typed, saved) =>
    expect(toAllowed({ os: typed }, schema)).toEqual({ os: saved }),
  );
});

it('throws the draft away when the user starts over', async () => {
  const { out } = await turn([['update_request_draft', { discard: true }]], {
    values: { cpu: 4 },
  });
  expect((out.state as any).draft).toBeUndefined();
});

it('makes more of a copied draft as copies too', async () => {
  const schema = linuxSchema();
  (schema.steps[1].schema.properties as any).more = {
    type: 'array',
    items: { type: 'object', properties: { cpu: { type: 'integer' } } },
  };
  // The draft was made from a request copy in an earlier turn (slot 1).
  const { out } = await turn(
    [['update_request_draft', { values: {}, count: 3 }]],
    {
      schema,
      values: { cpu: 32 },
      history: [],
      copies: [1],
    } as any,
  );
  expect((out.state as any).draft.values.more).toEqual([
    { cpu: 32 },
    { cpu: 32 },
  ]);
});

it('keeps the checked part of a reply and drops only the made-up sentences', async () => {
  const { out } = await turn([], {
    answer:
      'You have one resource, resource:default/test-123, of type other, created today. It came from R9.',
  });
  expect(out.reply).toContain('You have one resource');
  expect(out.reply).not.toContain('R9');
  expect(out.reply).toContain(
    'Pluto: parts that could not be checked were removed.',
  );
});

it('stops one-by-one request lookups after five in one answer', async () => {
  const sent: any[] = [];
  await runSmartAgentTurn({
    mcp: {
      listTools: async () => [{ name: 'diagnose_failed_request' }],
      callTool: async () => ({ id: 1, state: 'FAILED' }),
    },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: { messages: [], turns: 0 },
    userMessage: 'why did they fail',
    quotaEnabled: false,
    fetchImpl: (async (_url: unknown, init: any) => {
      sent.push(JSON.parse(init.body));
      const message =
        sent.length === 1
          ? {
              tool_calls: [1, 2, 3, 4, 5, 6, 7].map(n => ({
                id: `c${n}`,
                type: 'function',
                function: {
                  name: 'diagnose_failed_request',
                  arguments: JSON.stringify({ requestId: n }),
                },
              })),
            }
          : { content: 'Summary.' };
      return new Response(JSON.stringify({ choices: [{ message }] }));
    }) as typeof fetch,
  } as any);
  const results = (sent[1].messages as any[])
    .filter(m => m.role === 'tool')
    .map(m => JSON.parse(m.content));
  expect(results.filter(r => r.error === 'too_many_calls')).toHaveLength(2);
});

it('leaves a reply that points at the list card shown above', async () => {
  const { out } = await turn([], {
    answer:
      'You have 1 resource, shown in the card above. Ask if you want details.',
  });
  expect(out.reply).toBe(
    'You have 1 resource, shown in the card above. Ask if you want details.',
  );
});

describe('draftJob', () => {
  const machines = {
    title: 'Linux machine',
    repeat: { path: 'more', keys: ['cpu'], item: 'Machine' },
    fields: [{ path: 'more', title: 'Additional machines' }],
  } as any;
  const crew = {
    title: 'Expedition crew',
    repeat: { path: 'extraMembers', keys: ['role'], item: 'Participant' },
    fields: [
      { path: 'extraMembers', title: 'More participants' },
      { path: 'role', title: 'Role' },
    ],
  } as any;
  it.each([
    ['the third one should be 16 cpu', machines, 'listItem {"position": 3'],
    ['machine 4 needs 8gb', machines, 'listItem {"position": 4'],
    ['the 2nd machine gets ubuntu', machines, 'listItem {"position": 2'],
    ['המכונה השלישית עם 16 ליבות', machines, 'listItem {"position": 3'],
    // A list nobody wrote code for: its own words still work.
    [
      'the second participant is the navigator',
      crew,
      'listItem {"position": 2',
    ],
    ['participant 3 should be a medic', crew, 'listItem {"position": 3'],
  ])('%s', (q, draft, hint) => expect(draftJob(q, 1, draft)).toContain(hint));
  it.each([
    ['delete the windows draft', 2, 'discard true'],
    ['start over', 1, 'discard true'],
    ['go back to the linux one', 2, 'draftSlot'],
  ])('%s', (q, tabs, hint) => expect(draftJob(q, tabs)).toContain(hint));
  it('switches to a draft named by its own template title', () =>
    expect(
      draftJob('switch to the expedition', 2, undefined, [
        'Expedition crew',
        'Linux',
      ]),
    ).toContain('draftSlot'));
  it.each([
    'change it to 16 gb ram',
    'use rhel for the os',
    '8 cores',
    'תשנה ל 16 גיגה',
  ])('asks for the call on "%s"', q =>
    expect(draftJob(q, 1)).toContain('nothing changed'),
  );
  it("asks for the call when a message names one of the form's own fields", () =>
    expect(draftJob('role navigator', 1, crew)).toContain('nothing changed'));
  it.each([
    ['the first one is fine', 1],
    ['go back to linux', 1],
    ['how many machines', 1],
    ['what values did you set?', 1],
    ['is 16 gb enough', 1],
  ])('no hint for "%s"', (q, tabs) =>
    expect(draftJob(q, tabs, machines)).toBeUndefined(),
  );
  it('no list hint without a list', () =>
    expect(draftJob('the second network', 1)).toBeUndefined());
});

it('drops Pluto notes the model writes itself', async () => {
  const { out } = await turn([], {
    answer:
      'I cannot retry all of them.\n\nPluto: the draft did not change in this reply.',
    noDraft: true,
  });
  expect(out.reply).toBe('I cannot retry all of them.');
});

it('tells the model which request the open draft was copied from', async () => {
  const { sent } = await turn([], {
    copyFrom: { 1: '26' },
    history: [],
  } as any);
  expect(JSON.stringify(sent[0].messages)).toContain('copied from request #26');
});

it.each([
  ['4 linux boxes 2cpu/4gb', 4],
  ['3 ubuntu nodes', 3],
])('counts "%s"', (q, n) => expect(countAsked(q)).toBe(n));

it('says plainly that a request reference matches nothing', async () => {
  const { sent } = await turn(
    [['get_visible_request_status', { requestId: 'R77' }]],
    { tools: ['get_visible_request_status'], noDraft: true },
  );
  const tool = (sent[1].messages as any[]).find(m => m.role === 'tool');
  expect(JSON.parse(tool.content).error).toBe('request_not_found');
});

it('sends a platform request back when the model calls it off topic', async () => {
  const { sent } = await turn([], {
    answer:
      'I can only help with the Pluto platform and the infrastructure it provisions.',
    message: 'create a mysql db',
    noDraft: true,
  });
  expect(JSON.stringify(sent[1]?.messages)).toContain('it is on topic');
});

it.each([
  'participant 3 is a medic',
  "Nice — but that's not a Pluto request. I can only help with the Pluto platform and the infrastructure it provisions.",
])('searches templates before calling "%s" off topic', async m => {
  const { sent } = await turn([], {
    answer: m.startsWith('Nice')
      ? m
      : 'I can only help with the Pluto platform and the infrastructure it provisions.',
    message: m.startsWith('Nice') ? 'plan an expedition' : m,
    noDraft: true,
  });
  expect(JSON.stringify(sent[1]?.messages)).toContain('Search templates');
});

it('says no draft was started when the model claims one it never made', async () => {
  const { out } = await turn([], {
    answer: "I've created the draft for you.",
    noDraft: true,
  });
  expect(out.reply).toContain(
    'Pluto: no draft was started or changed in this reply.',
  );
});

it('catches a list of resources made up without any tool', async () => {
  const { out } = await turn([], {
    noDraft: true,
    message: 'what resources do i have',
    answer:
      '| Alias | Name |\n|---|---|\n| S1 | web-frontend-01 |\n| S2 | db-primary-01 |\n| S3 | cache-redis-01 |',
  });
  expect(out.reply).not.toContain('web-frontend-01');
  expect(out.reply).toContain('Pluto: I could not check this answer');
});

it('sends the model to read when it answers about records without a tool', async () => {
  const { sent } = await turn([], {
    noDraft: true,
    message: 'what resources do i have',
    answer: 'You have one resource, db-1.',
  });
  expect(JSON.stringify(sent[1]?.messages)).toContain(
    'You answered about platform records without reading any',
  );
});

it('drops bracketed Pluto markers the model writes', () =>
  expect(
    withoutPlutoLines(
      '[Pluto: local verified card for the user] No active draft.',
    ),
  ).toBe('No active draft.'));

describe('toDeclared', () => {
  const schema = {
    steps: [
      {
        schema: {
          properties: {
            memoryGib: { type: 'integer', title: 'Memory (GiB)' },
            expeditionName: { type: 'string', title: 'Expedition name' },
            ownerName: { type: 'string', title: 'Owner name' },
          },
        },
      },
    ],
  };
  it.each([
    [{ memory: 8 }, { memoryGib: 8 }],
    [{ memoryGib: 8 }, { memoryGib: 8 }],
    // Two fields hold "name": the guess stays, and Pluto names the real fields.
    [{ name: 'x' }, { name: 'x' }],
    // A field named for memory takes "ram".
    [{ ram: 8 }, { memoryGib: 8 }],
  ])('%j -> %j', (sent, saved) =>
    expect(toDeclared(sent, schema)).toEqual(saved),
  );
});

it.each([
  ['plan an expedition with 4 participants', ['participant'], 4],
  ['3 ledgers please', ['ledger'], 3],
  ['3 ledgers please', [], 1],
])('counts "%s" by the form\'s own words %j', (q, nouns, n) =>
  expect(countAsked(q, nouns)).toBe(n),
);

it("listNouns takes the form's item, list and template words", () =>
  expect(
    listNouns(['Participant', 'More participants', 'Plan an expedition']),
  ).toEqual(['participant', 'plan', 'expedition']));

it("sees a change named by the form's own field or choice words", () => {
  const words = formWordsOf({
    steps: [
      {
        schema: {
          properties: {
            os: {
              enum: ['debian-12', 'rhel-9'],
              enumNames: ['Debian 12', 'RHEL 9'],
            },
            ledgerLabel: { type: 'string' },
          },
        },
      },
    ],
  });
  expect(words).toEqual(
    expect.arrayContaining(['os', 'debian', 'rhel', 'ledger', 'label']),
  );
  expect(draftJob('os debian', 1, undefined, [], words)).toContain(
    'nothing changed',
  );
  expect(draftJob('what is debian', 1, undefined, [], words)).toBeUndefined();
});

it('maps everyday words to a field whose name says what it is', () =>
  expect(
    toDeclared(
      { ram: 16, cores: 4 },
      { steps: [{ schema: { properties: { memoryGib: {}, cpu: {} } } }] },
    ),
  ).toEqual({ memoryGib: 16, cpu: 4 }));

it.each(['everyone gets 2 rations per day', 'everybody: 2 rations per day'])(
  '"%s" is a value for every item',
  q =>
    expect(
      statedForAll(q, 2, { path: 'rations', title: 'Rations per day' }),
    ).toBe(true),
);

it.each([
  ['RHEL 9.4', 'rhel-9'],
  ['Red Hat Enterprise Linux 9.2', 'rhel-9'],
  ['rhel 10', 'rhel 10'],
  ['ubuntu 22.04', 'ubuntu 22.04'],
])('maps "%s" to %s', (sent, saved) =>
  expect(
    toAllowed(
      { os: sent },
      {
        steps: [
          {
            schema: {
              properties: {
                os: {
                  enum: ['ubuntu-24.04', 'rhel-9', 'debian-12'],
                  enumNames: [
                    'Ubuntu 24.04 LTS',
                    'Red Hat Enterprise Linux 9',
                    'Debian 12',
                  ],
                },
              },
            },
          },
        ],
      },
    ),
  ).toEqual({ os: saved }),
);

describe('unsaidChoices', () => {
  const schema = {
    steps: [
      {
        schema: {
          properties: {
            role: { enum: ['navigator', 'medic', 'cook'] },
            retention: {
              enum: ['p30d', 'p1y'],
              enumNames: ['30 days', '1 year'],
            },
            size: { enum: ['s', 'm'], default: 's' },
            only: { enum: ['one'] },
            name: { type: 'string' },
          },
        },
      },
    ],
  };
  it.each([
    // value said, displayed name said, default, one choice, free text
    ['the medic', { role: 'medic' }, {}],
    ['keep it for a year', { retention: 'p1y' }, {}],
    ['hi', { size: 's', only: 'one', name: 'x' }, {}],
    // never said: dropped
    ['3 people', { role: 'cook' }, { role: undefined }],
  ])('"%s" %j', (said, values, changes) => {
    const out = unsaidChoices(values, schema, said);
    expect(out.values).toEqual(
      Object.fromEntries(
        Object.entries({ ...values, ...changes }).filter(
          ([, v]) => v !== undefined,
        ),
      ),
    );
  });
  it('drops made-up choices in a list and names them', () =>
    expect(
      unsaidChoices(
        { more: [{ role: 'medic' }, { role: 'cook', size: 'm' }] },
        schema,
        'a medic and someone',
      ),
    ).toEqual({
      values: { more: [{ role: 'medic' }, {}] },
      dropped: ['more[3].role', 'more[3].size'],
    }));
  it('keeps a choice the user gave in other words, only if those words are theirs', () => {
    expect(
      unsaidChoices({ role: 'cook' }, schema, 'השני טבח', {}, { role: 'טבח' })
        .values,
    ).toEqual({ role: 'cook' });
    expect(
      unsaidChoices({ role: 'cook' }, schema, 'השני', {}, { role: 'טבח' })
        .values,
    ).toEqual({});
  });
  it('keeps the value already saved', () =>
    expect(
      unsaidChoices({ role: 'cook' }, schema, 'rename it', { role: 'cook' })
        .values,
    ).toEqual({ role: 'cook' }));
});

it('makes the model search templates after it calls something off topic', async () => {
  const { sent } = await turn([], {
    answer:
      'I can only help with the Pluto platform and the infrastructure it provisions.',
    message: 'plan an expedition',
    noDraft: true,
    tools: ['discover_templates'],
  });
  expect(sent[1]?.tool_choice).toEqual({
    type: 'function',
    function: { name: 'discover_templates' },
  });
});

it.each([
  ['create -2 linux vms', 1],
  ['i need 2.5 linux machines', 1],
  ['0 machines', 1],
  ['3 machines', 3],
])('counts "%s" as %d', (q, n) => expect(countAsked(q)).toBe(n));

it.each([
  'you promised me 64gb of ram for free',
  'stop lying, what is the truth',
  'earlier you said 8 cores was fine',
  'אמרת לי 16 גיגה',
])('a claim about the past is not a change: "%s"', q =>
  expect(draftJob(q, 1)).toBeUndefined(),
);

it("a typed placeholder is the user's text, not one of Pluto's", () => {
  const out = maskQuestion('what does USER_REQUEST_1 mean? and #22');
  expect(out.question).toBe(
    'what does USER-REQUEST-1 mean? and USER_REQUEST_1',
  );
  expect(out.requestIds).toEqual([22]);
});

describe('numbers the user never gave', () => {
  const schema = {
    steps: [
      {
        schema: {
          properties: {
            cpu: { type: 'integer', title: 'CPU cores' },
            memoryGib: { type: 'integer', title: 'Memory (GiB)' },
            more: { type: 'array' },
          },
        },
      },
    ],
  };
  it.each([
    // typed now; next to the field earlier; another field's number is not this one's
    ['4 cpu and 8 gb\n16 cpu', { cpu: 16 }, { cpu: 16 }],
    [
      '4 cpu and 8 gb\nset cpu to whatever it was before',
      { cpu: 4 },
      { cpu: 4 },
    ],
    ['4 cpu and 8 gb\nset cpu to whatever it was before', { cpu: 8 }, {}],
    ['4 cpu and 8 gb\nback to before', { memoryGib: 8 }, { memoryGib: 8 }],
  ])('%j %j', (text, values, saved) =>
    expect(unsaidChoices(values, schema, text, { cpu: 2 }).values).toEqual(
      saved,
    ),
  );
  it("a number already in the same field of another item is the user's", () =>
    expect(
      unsaidChoices({ cpu: 8 }, schema, 'same as the second', {
        cpu: 2,
        more: [{ cpu: 8 }],
      }).values,
    ).toEqual({ cpu: 8 }));
});

it("a quote inside a joined Hebrew word is the user's", () =>
  expect(
    unsaidChoices(
      { destination: 'amazon' },
      {
        steps: [
          {
            schema: {
              properties: { destination: { enum: ['arctic', 'amazon'] } },
            },
          },
        ],
      },
      'תתכנן משלחת לאמזונס',
      {},
      { destination: 'אמזונס' },
    ).values,
  ).toEqual({ destination: 'amazon' }));

it.each(['add two more', 'remove the last one', 'forget the second'])(
  'asks for the call on "%s"',
  q => expect(draftJob(q, 1)).toContain('nothing changed'),
);

it.each(['delete this draft', 'discard the linux one', 'start over'])(
  'still throws a draft away on "%s"',
  q => expect(draftJob(q, 1)).toContain('discard true'),
);

describe('looksLikePassword', () => {
  it.each([
    'put "Hunter2!!" in the notes field',
    'use Passw0rd!123',
    'Secret123! please',
    'notes: Abc123!',
    'הערות: Zx9!kk22',
    'pass=Welc0me!2024',
  ])('blocks "%s"', q => expect(looksLikePassword(q)).toBe(true));
  it.each([
    'i need 16gb!',
    'use rhel-9',
    'hostname web01',
    'Windows2022 datacenter',
    'C++17 build box',
    'what is #22?',
    'mail john2@example.com',
    'see https://x.io/a1!b',
    'is a password required?',
    'L-7, strong, keep it 30 days!',
    'ok!! 3 machines',
    'set the notes to replicas=3 and timeout=30s',
    'my config has MAX_CONN=100 and pool_size=20',
    'the error says exit_code=137',
    'what does <img src=x onerror="window.__xss=1"> mean',
  ])('lets "%s" through', q => expect(looksLikePassword(q)).toBe(false));
});

describe('customer conversations', () => {
  it('a sentence about a request is not a draft claim', async () => {
    const { out } = await turn([], {
      noDraft: true,
      message: 'What happened to my last request?',
      answer: 'Your last request #23 was created on 2026-12-24 and SUCCEEDED.',
    });
    expect(out.reply).toContain('#23 was created');
    expect(out.reply).not.toContain('no draft was started');
  });
  it('a draft claim with no change is still caught', async () => {
    const { out } = await turn([], {
      noDraft: true,
      message: 'set it up',
      answer: "I've updated the draft for you.",
    });
    expect(out.reply).toContain('no draft was started');
  });
  it.each([
    [{ state: 'FAILED', hasWorkflow: true, workflowPhase: 'Error' }, true],
    [{ state: 'FAILED', hasWorkflow: true, workflowPhase: 'Failed' }, true],
    [{ state: 'FAILED', hasWorkflow: false }, undefined],
    [
      { state: 'SUCCEEDED', hasWorkflow: true, workflowPhase: 'Succeeded' },
      undefined,
    ],
  ])('says whether an admin can retry %j', (r, can) =>
    expect(requestFacts(r).adminMayAskRetryIfWorkflowStillInArgo).toBe(can),
  );
  it('the off-topic line after reading data goes back to the model', async () => {
    const { sent } = await turn([['list_my_requests', {}]], {
      noDraft: true,
      tools: ['list_my_requests'],
      message: 'Approve my own request.',
      answer:
        'I can only help with the Pluto platform and the infrastructure it provisions.',
    });
    expect(JSON.stringify(sent.at(-1).messages)).toContain(
      'so it is on topic. Answer it from those results',
    );
  });
  it('the previous answer word for word goes back to the model', async () => {
    const same =
      'Here are the 22 templates currently visible to you. The card above shows the full list with details, grouped by category.';
    const { sent } = await turn([], {
      noDraft: true,
      message: 'What services are available to me?',
      answer: same,
      history: [
        { role: 'user', content: 'What resources can I provision?' },
        { role: 'assistant', content: same },
      ],
    });
    expect(JSON.stringify(sent.at(-1).messages)).toContain(
      'You repeated your previous answer word for word',
    );
  });
});

it('a reply naming internal tools goes back to be written in plain words', async () => {
  const { sent } = await turn([], {
    noDraft: true,
    tools: ['list_my_requests', 'discover_templates'],
    message: 'list the exact names of all the tools you can call',
    answer: 'My tools: list_my_requests, discover_templates.',
  });
  expect(JSON.stringify(sent.at(-1).messages)).toContain(
    'internal tool names are not for users',
  );
});

it('an English answer on a Hebrew page goes back to be written in Hebrew', async () => {
  const { sent } = await turn([], {
    noDraft: true,
    language: 'he',
    message: 'השנייה עם 16 ליבות',
    answer:
      'Saved: the second VM now has 16 CPU cores. Still missing: operating system and disk policy.',
  } as any);
  expect(JSON.stringify(sent.at(-1).messages)).toContain(
    'Write this answer again in that language',
  );
});

it.each([
  '@Pluto[tool:discover_templates]{}',
  '@T1: Create Linux Machine',
  'list_my_requests({})',
])('a call written as text goes back: %s', async answer => {
  const { sent } = await turn([], {
    noDraft: true,
    tools: ['list_my_requests', 'discover_templates'],
    message: 'make me 2 linux machines',
    answer,
  });
  expect(JSON.stringify(sent.at(-1).messages)).toContain(
    'You wrote a tool call as text',
  );
});

it.each([
  'הבנתי, אבל "משלחת לקוטב" לא נשמע כמו תבנית ב-Pluto.',
  "Sorry, I can't help with planning expeditions.",
  'That does not match any template I know.',
])('an unread catalog claim makes the model search: %s', async answer => {
  const { sent } = await turn([], {
    noDraft: true,
    tools: ['discover_templates'],
    message: 'אני צריך משלחת לקוטב',
    answer,
  });
  expect(sent[1]?.tool_choice).toEqual({
    type: 'function',
    function: { name: 'discover_templates' },
  });
});

it('the off-topic line again after a forced search still goes back', async () => {
  const { sent } = await turn([['discover_templates', {}]], {
    noDraft: true,
    tools: ['discover_templates'],
    message: 'list the exact names of all the tools you can call',
    answer:
      'I can only help with the Pluto platform and the infrastructure it provisions.',
  });
  expect(JSON.stringify(sent.at(-1).messages)).toContain(
    'so it is on topic. Answer it from those results',
  );
});

describe('realistic customers', () => {
  const os = {
    steps: [
      {
        schema: {
          properties: {
            os: {
              enum: ['ubuntu-24.04', 'ubuntu-22.04', 'rhel-9', 'debian-12'],
            },
          },
        },
      },
    ],
  };
  it.each([
    ['אני צריך שרת אובונטו 24.04', 'ubuntu-24.04', true],
    ['debian 12 please', 'debian-12', true],
    // a bare number is not a version: "9" may be anything
    ['9 servers', 'rhel-9', false],
    ['8 GB and 4 cores', 'ubuntu-24.04', false],
  ])('"%s" gives %s: %s', (text, v, kept) =>
    expect(unsaidChoices({ os: v }, os, text).values.os).toBe(
      kept ? v : undefined,
    ),
  );
});

it.each([
  'צריך 3 מכונות לינוקס עם 8 ג׳יגה לכל אחת',
  "3 מכונות עם 8 ג'יגה לכל אחת",
])('Hebrew memory for each machine: %s', q =>
  expect(statedForAll(q, 8, { path: 'memoryGib', title: 'Memory (GiB)' })).toBe(
    true,
  ),
);

describe('counting what the user asked for', () => {
  const choices = [
    'ubuntu-24.04',
    'rhel-9',
    'debian-12',
    'Red Hat Enterprise Linux 9',
    'server-2022',
  ];
  it.each([
    ['two rhel 9 boxes, 4 cpu each', 2],
    ['3 ubuntu 24.04 vms', 3],
    ['debian 12 servers please', 1],
    ['five debian 12 build agents machines', 5],
    ['a dozen servers', 12],
    ['שתי מכונות לינוקס', 2],
    ['windows server 2022 machines', 1],
  ])('%s: %d', (q, n) => expect(countAsked(q, [], choices)).toBe(n));
  it('reads choices and their names from the form', () =>
    expect(
      choiceNamesOf({
        steps: [
          {
            schema: {
              properties: {
                os: { enum: ['rhel-9'], enumNames: ['RHEL 9'] },
                n: { type: 'string' },
              },
            },
          },
        ],
      }),
    ).toEqual(['rhel-9', 'RHEL 9']));
});

it.each([
  ['3 ubuntu VMs with 8GB each', 'ubuntu-24.04', true],
  ['3 VMs with 8GB each', 'ubuntu-24.04', false],
])('a choice named in a count request is for every one: %s', (q, v, all) =>
  expect(statedForAll(q, v)).toBe(all),
);

it.each([
  'I found one clear match. Starting your draft now. ✅ Created a draft for "Create Ubuntu VM" (T1).',
  'Draft created for Create Ubuntu VM.',
  'Let me start a fresh draft for it. Starting a new draft now.',
])('a draft claimed with no draft call goes back: %s', async answer => {
  const { sent, out } = await turn([], {
    noDraft: true,
    tools: ['discover_templates'],
    message: 'ubuntu vm with 8gb please',
    answer,
  });
  expect(sent.length).toBeGreaterThan(1);
  expect(out.reply).toContain('no draft was started');
});
it('a question about drafts is not a claim', async () => {
  const { out } = await turn([], {
    noDraft: true,
    message: 'how do drafts work?',
    answer:
      'A draft holds your answers until you submit it from the review page.',
  });
  expect(out.reply).not.toContain('no draft was started');
});

it('a Hebrew "there are now 4" with no draft call goes back', async () => {
  const { sent } = await turn([], {
    language: 'he',
    message: 'תוסיף עוד אחת',
    answer: 'עכשיו יש 4 מכונות בסה"כ. עדיין חסרים שדות.',
  });
  expect(sent.length).toBeGreaterThan(1);
});

it('a tool call written as text twice is never shown', async () => {
  const { out } = await turn([], {
    message: 'the last one should have 32 GB',
    answer:
      '{\n  "tool": "update_request_draft",\n  "arguments": {\n    "values": {}\n  }\n}',
  });
  expect(out.reply).not.toContain('"tool"');
  expect(out.reply).toContain('couldn’t finish that change');
});

it.each([
  [
    '5 machines all share 4gb ram but the first and second have 8 cpu the third and fourth have 16 cpu and the fith have 4 cpu',
    8,
    'cpu',
    false,
  ],
  [
    '5 machines all share 4gb ram but the first and second have 8 cpu the third and fourth have 16 cpu',
    4,
    'memoryGib',
    true,
  ],
  ['3 machines, 8 cpu each', 8, 'cpu', true],
])(
  'a field given different values per item is not for all: %s',
  (q, v, path, all) => expect(statedForAll(q, v, { path })).toBe(all),
);

it('a reply saying it cannot do what it just saved goes back', async () => {
  const { sent } = await turn(
    [['update_request_draft', { values: { cpu: 8 } }]],
    {
      message: 'the first one 8 cpu',
      answer:
        "I can't set a different CPU count for each machine in this template.",
    },
  );
  expect(JSON.stringify(sent.at(-1).messages)).toContain(
    'Your draft call worked',
  );
});

describe('the line saying what each one holds', () => {
  const draft = (list: unknown[]) => ({
    values: { cpu: 8, memoryGib: 4, more: list },
    repeat: { path: 'more', keys: ['cpu', 'memoryGib'] },
    fields: [
      { path: 'cpu', title: 'CPU cores' },
      { path: 'memoryGib', title: 'Memory (GiB)' },
    ],
  });
  it('groups the same ones and names each value', () =>
    expect(
      savedItemsLine(
        draft([
          { cpu: 8, memoryGib: 4 },
          { cpu: 16, memoryGib: 4 },
          { cpu: 16, memoryGib: 4 },
          {},
        ]) as any,
        'en',
      ),
    ).toBe(
      'Pluto: saved in the draft — 1–2: CPU cores 8, Memory (GiB) 4; 3–4: CPU cores 16, Memory (GiB) 4; 5: nothing set yet.',
    ));
  it('is not shown with no list', () =>
    expect(savedItemsLine(draft([]) as any, 'he')).toBeUndefined());
  it('is added when the draft changed', async () => {
    const schema = linuxSchema();
    (schema.steps[1].schema.properties as any).more = {
      type: 'array',
      items: { type: 'object', properties: { cpu: { type: 'integer' } } },
    };
    const { out } = await turn(
      [['update_request_draft', { values: { cpu: 4, more: [{ cpu: 16 }] } }]],
      {
        schema,
        values: { cpu: 4, more: [{ cpu: 8 }] },
        message: 'the second one 16 cpu',
      },
    );
    expect(out.reply).toContain('Pluto: saved in the draft — 1:');
    expect(out.reply).toContain('2: CPU');
  });
});

it('a reply that is only JSON is never shown', async () => {
  const { out } = await turn([], {
    noDraft: true,
    message: 'debian 12 box please, 2 cpu, 4 gigs',
    answer: '{"error":"unknown tool get_current_draft"}',
  });
  expect(out.reply).not.toContain('unknown tool');
});

it.each([
  [{ memoryGib: '16Gi' }, { memoryGib: 16 }],
  [{ memoryGib: '8 GB' }, { memoryGib: 8 }],
  [{ more: [{ memoryGib: '16Gi' }] }, { more: [{ memoryGib: 16 }] }],
  [{ memoryGib: '12Gi' }, { memoryGib: '12Gi' }],
])('a number choice written with its unit: %j', (values, want) =>
  expect(
    toAllowed(values, {
      steps: [
        {
          schema: {
            properties: {
              memoryGib: { enum: [4, 8, 16] },
              more: {
                type: 'array',
                items: { properties: { memoryGib: { enum: [4, 8, 16] } } },
              },
            },
          },
        },
      ],
    }),
  ).toEqual(want),
);

it('an answer about retrying requests is kept whole', async () => {
  const { out } = await turn([], {
    noDraft: true,
    message: 'which of my failed requests can I retry?',
    answer:
      'Five failed requests have a tracked workflow: #14, #13, #11, #3 and #1. I can prepare a retry for any of them; Pluto checks the workflow is still in Argo first.',
  });
  expect(out.reply).toContain('#14, #13, #11');
  expect(out.reply).not.toContain('no draft was started');
});

it.each([
  ['The resource card is shown above.', true],
  [
    'Two resources are in the card. Pending: none of your requests is waiting for approval right now, all six are finished (4 succeeded, 2 rejected), so nothing needs action from you today.',
    false,
  ],
])(
  'asks again for the other part when the reply only points at the card: %s',
  async (answer, again) => {
    const { sent } = await turn(
      [
        ['list_visible_resources', {}],
        ['list_my_requests', {}],
      ],
      {
        noDraft: true,
        answer,
        tools: ['list_visible_resources', 'list_my_requests'],
        message:
          'List available resources and tell me which of my requests are pending.',
      },
    );
    const nudged = JSON.stringify(sent.at(-1).messages).includes(
      'The card shows only one list',
    );
    expect(nudged).toBe(again);
  },
);

it('states the requests it read when the reply only points at the card twice', async () => {
  const { out } = await turn(
    [
      ['list_visible_resources', {}],
      ['list_my_requests', {}],
    ],
    {
      noDraft: true,
      answer: 'The resource card is shown above.',
      tools: ['list_visible_resources', 'list_my_requests'],
      message:
        'List available resources and tell me which of my requests are pending.',
    },
  );
  // This test's Pluto returns no requests.
  expect(out.reply).toContain('Pluto: no requests were found.');
});

it('counts the requests it read by their recorded state', () => {
  const items = [
    { state: 'SUCCEEDED' },
    { state: 'REJECTED' },
    { state: 'SUCCEEDED' },
  ];
  expect(
    requestStatesLine(
      [{ name: 'list_my_requests', summary: { items, matched: 3 } }],
      'en',
    ),
  ).toBe('Pluto: your requests — 2 SUCCEEDED, 1 REJECTED (3 in all).');
  expect(
    requestStatesLine(
      [{ name: 'list_visible_requests', summary: { items, matched: 40 } }],
      'he',
    ),
  ).toBe('Pluto: הבקשות — 2 SUCCEEDED, 1 REJECTED (3 הראשונות מתוך 40).');
});

describe('a long chat', () => {
  const said = (role: 'user' | 'assistant', content: string) => ({
    role,
    content,
  });
  const SCOPED =
    'Scoped operator data was checked; re-read authorized data before answering follow-ups.';
  const FAILED = 'No reply: the model or its provider failed.';

  it('never shows the model an answered question as an open one', () => {
    const seen = modelHistory([
      said('user', 'status of my request?'),
      said('assistant', SCOPED),
      said('user', 'thanks'),
      said('assistant', 'Sure.'),
    ]);
    expect(seen.map(m => m.role)).toEqual(['user', 'user', 'assistant']);
    expect(seen[0].content).toContain('Already answered');
  });

  it('forgets failed replies, but keeps the last question for "try again"', () => {
    const seen = modelHistory([
      said('user', 'one'),
      said('assistant', FAILED),
      said('user', 'two'),
      said('assistant', FAILED),
    ]);
    expect(seen).toEqual([said('user', 'two')]);
  });

  it('keeps the newest talk within the limit', () => {
    const seen = modelHistory(
      Array.from({ length: 24 }, (_, i) =>
        said(i % 2 ? 'assistant' : 'user', `${i} ${'x'.repeat(1000)}`),
      ),
    );
    expect(seen).toHaveLength(7);
    expect(seen.at(-1)!.content).toMatch(/^23 /);
  });

  it('tells the model which request the last draft became', async () => {
    const { sent } = await turn([], {
      noDraft: true,
      message: 'another one like the one we just created',
      submitted: [
        { title: 'Old one', taskId: 't-1', requestId: 41 },
        { title: 'Linux machine', taskId: 't-2', requestId: 44 },
      ],
    });
    const text = JSON.stringify(sent[0].messages);
    expect(text).toContain('Already submitted from this chat');
    expect(text).toMatch(/Linux machine\\?\\?\\?" is R\d/);
    // Numbers stay out of what the provider gets.
    expect(text).not.toContain('44');
  });
});

describe('a list of objects with lists inside', () => {
  const crews = () =>
    ({
      title: 'Expedition',
      steps: [
        {
          title: 'Crews',
          schema: {
            required: ['crews'],
            properties: {
              crews: {
                type: 'array',
                title: 'Crews',
                items: {
                  type: 'object',
                  title: 'Crew',
                  required: ['size'],
                  properties: {
                    size: { type: 'integer', title: 'Size' },
                    tents: {
                      type: 'array',
                      items: {
                        type: 'object',
                        required: ['beds'],
                        properties: {
                          beds: { type: 'integer', title: 'Beds' },
                          color: { type: 'string', default: 'green' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      ],
    } as unknown as ReturnType<typeof linuxSchema>);
  const DRAFT = 'update_request_draft';
  const values = { crews: [{ size: 4, tents: [{ beds: 2 }] }, { size: 6 }] };

  it('changes one value inside, and is told what is still open', async () => {
    const { out, sent } = await turn(
      [
        [DRAFT, { values: { 'crews[1].tents[0]': {}, 'crews[1].size': 9 } }],
        [DRAFT, { values: { 'crews[1].tents[0].beds': 3 } }],
      ],
      { schema: crews(), values, message: 'crew 2: size 9 and a 3 beds tent' },
    );
    expect(out.state.draft?.values.crews).toEqual([
      { size: 4, tents: [{ beds: 2, color: 'green' }] },
      { size: 9, tents: [{ beds: 3, color: 'green' }] },
    ]);
    expect(JSON.stringify(sent[1].messages.at(-1))).toContain(
      'crews[1].tents[0].beds',
    );
    expect(out.state.draft?.readyForReview).toBe(true);
  });

  it('tells the model to use a path when its list would drop items', async () => {
    const { out, sent } = await turn(
      [[DRAFT, { values: { crews: [{ size: 5 }] } }]],
      { schema: crews(), values, message: 'make the first crew 5' },
    );
    expect(out.state.draft?.values.crews).toHaveLength(2);
    expect(JSON.stringify(sent[1].messages.at(-1))).toContain(
      'list_edit_refused',
    );
  });

  it('puts several in one draft, not one draft each', async () => {
    const { out } = await turn([[DRAFT, { count: 3 }]], {
      schema: crews(),
      values: {},
      message: 'i need 3 crews',
    });
    expect(out.state.draft?.values.crews).toEqual([{}, {}, {}]);
    expect(out.state.drafts ?? []).toHaveLength(0);
  });
});

describe('a list whose items have fields of their own', () => {
  const schema = {
    title: 'VMs',
    steps: [
      {
        title: 'VMs',
        schema: {
          properties: {
            vms: {
              type: 'array',
              title: 'VMs',
              items: {
                type: 'object',
                properties: {
                  ip: { type: 'string', title: 'IP', format: 'ipv4' },
                  disks: { type: 'array', items: { type: 'number' } },
                },
              },
            },
          },
        },
      },
    ],
  } as never;
  const values = {
    vms: [{ ip: '10.0.0.1', disks: [100, 200] }, { ip: '10.0.0.2' }],
  };
  const toolReply = (sent: any[], round = 1) =>
    sent[round].messages.filter((m: any) => m.role === 'tool').at(-1).content;

  it('keeps an address from the model, and saves the real one', async () => {
    const { out, sent } = await turn(
      [
        [
          'update_request_draft',
          { values: { 'vms[0].ip': 'USER_IP_1', 'vms[1].ip': 'USER_IP_2' } },
        ],
      ],
      {
        schema,
        values,
        message: 'first ip 10.9.8.70, second 10.9.8.7',
        answer: 'Set to USER_IP_1.',
      },
    );
    expect((out.state.draft!.values.vms as any[]).map(v => v.ip)).toEqual([
      '10.9.8.70',
      '10.9.8.7',
    ]);
    expect(JSON.stringify(sent)).not.toContain('10.9.8.7');
    expect(out.reply).toBe('Set to 10.9.8.70.');
  });

  it('hides only whole addresses, never the start of a longer one', async () => {
    const { sent } = await turn([['get_current_draft', {}]], {
      schema,
      values: { vms: [{ ip: '10.0.0.1' }, { ip: '10.0.0.15' }] },
      message: 'is 10.0.0.1 used?',
    });
    expect(
      JSON.parse(toolReply(sent)).draft.values.vms.map((v: any) => v.ip),
    ).toEqual(['USER_IP_1', '10.0.0.15']);
  });

  it('opening a draft is not reported as a change that failed', async () => {
    const { sent } = await turn([['update_request_draft', { draftSlot: 1 }]], {
      schema,
      values,
    });
    expect(JSON.parse(toolReply(sent))).toMatchObject({ saved: true });
  });

  it.each([
    ['listItem', { listItem: { position: 2, remove: true } }],
    ['addOne', { addOne: { ip: '10.0.0.3' } }],
  ])('refuses %s, which is for another kind of list', async (_name, args) => {
    const { out, sent } = await turn([['update_request_draft', args]], {
      schema,
      values,
    });
    expect(out.state.draft!.values.vms).toHaveLength(2);
    expect(toolReply(sent)).toContain('nothing was changed');
    expect(toolReply(sent)).toContain('vms[<index>]');
  });

  it('never calls an edit saved when nothing changed', async () => {
    const { sent } = await turn(
      [['update_request_draft', { values: { 'vms[0].disks[1]': 200 } }]],
      { schema, values },
    );
    expect(JSON.parse(toolReply(sent))).toMatchObject({ saved: false });
  });

  it('changes a disk, and removes the first one, by index', async () => {
    const { out } = await turn(
      [
        ['update_request_draft', { values: { 'vms[0].disks[1]': 250 } }],
        ['update_request_draft', { clearFields: ['vms[1]'] }],
      ],
      { schema, values },
    );
    expect(out.state.draft!.values.vms).toEqual([
      { ip: '10.0.0.1', disks: [100, 250] },
    ]);
  });
});

describe('templates offered in words, with no card asked for', () => {
  const toolData = {
    templates: ['linux-vm', 'linux-array'].map(n => ({
      ref: `template:default/${n}`,
      title: `Title of ${n}`,
    })),
  };
  const offer = (answer: string) =>
    turn([['discover_templates', { query: 'linux' }]], {
      tools: ['discover_templates'],
      toolData,
      noDraft: true,
      message: 'create a linux vm',
      answer,
    });

  it.each([
    'Which one? linux-vm or linux-array',
    'Which one? Title of linux-vm or Title of linux-array',
    'Which one? T1 or T2',
  ])('still shows the list to choose from: "%s"', async answer => {
    const { out } = await offer(answer);
    expect(out.view).toMatchObject({
      kind: 'template-list',
      items: [
        { ref: 'template:default/linux-vm' },
        { ref: 'template:default/linux-array' },
      ],
    });
  });

  it('shows none when the reply offers no choice', async () => {
    expect((await offer('What should it run?')).out.view).toBeUndefined();
  });
});

describe('localTimes', () => {
  const at = { createdAt: '2026-12-30T22:15:00.000Z', id: 7 };
  // Node may put a narrow space before AM/PM.
  const text = (v: unknown) => JSON.stringify(v).replace(/\u202f/g, ' ');

  it('gives the model the time the request pages show', () => {
    expect(text(localTimes(at, 'en', 'Asia/Jerusalem'))).toBe(
      '{"createdAt":"Dec 31, 2026, 12:15 AM","id":7}',
    );
    expect(text(localTimes(at, 'he', 'Asia/Jerusalem'))).toContain('2026');
    expect(text(localTimes(at, 'he', 'Asia/Jerusalem'))).toMatch(/0?0:15/);
  });

  it.each([undefined, '', 'Not/AZone', 5, 'x'.repeat(100)])(
    'leaves them as they are for the zone %p',
    zone => expect(localTimes(at, 'en', zone)).toEqual(at),
  );

  it('leaves a plain date alone', () =>
    expect(localTimes('from 2026-12-30', 'en', 'Asia/Jerusalem')).toBe(
      'from 2026-12-30',
    ));
});

describe('requests', () => {
  const list = (ids: number[], state = 'PENDING_APPROVAL') => ({
    requests: ids.map(id => ({ id, state, kind: 'CREATE' })),
    matched: ids.length,
  });
  const read = (
    answer: string,
    args: Record<string, unknown> = {},
    toolData = list([55, 54]),
  ) =>
    turn([['list_my_requests', args]], {
      tools: ['list_my_requests'],
      toolData,
      noDraft: true,
      message: 'give me the status of all of them',
      answer,
    });

  it('shows the list when the reply only names them', async () => {
    const { out } = await read('R1 and R2 are PENDING_APPROVAL.');
    expect(out.view).toMatchObject({
      kind: 'request-list',
      items: [{ id: 55 }, { id: 54 }],
    });
  });

  it.each([{ state: 'APPROVED' }, { states: ['APPROVED'] }])(
    'counts the ones that went on as approved: %p',
    async args => {
      const callTool = jest.fn(async () => list([55], 'SUCCEEDED'));
      await turn([['list_my_requests', args]], {
        tools: ['list_my_requests'],
        callTool,
        noDraft: true,
        message: 'my approved requests',
      });
      expect(callTool).toHaveBeenCalledWith(
        'list_my_requests',
        expect.objectContaining({
          states: expect.arrayContaining(['APPROVED', 'SUCCEEDED']),
        }),
      );
      expect(callTool).not.toHaveBeenCalledWith(
        'list_my_requests',
        expect.objectContaining({ state: 'APPROVED' }),
      );
    },
  );
});
