/**
 * Acceptance: every template the chat knew is gone and the catalog holds forms
 * no code or prompt was written for. The same chat, unchanged, must find them,
 * fill them, count their lists, and drop one that is removed or renamed.
 */
import type { DraftAccess } from './draft';
import { runSmartAgentTurn } from './smart-agent';
import { BackstageClient } from './tools/backstageClient';
import { fakeTransport, status } from './tools/testTransport';

const arr = (v: unknown) => (Array.isArray(v) ? v : []);

const USER = 'user:default/mock';

/** A form nobody wrote code for: an expedition with a crew list. */
const expeditionSchema = () => ({
  title: 'Plan an expedition',
  steps: [
    {
      title: 'Trip',
      schema: {
        required: ['expeditionName', 'destination'],
        properties: {
          expeditionName: { type: 'string', title: 'Expedition name' },
          destination: {
            type: 'string',
            title: 'Destination',
            enum: ['arctic', 'sahara', 'amazon'],
            enumNames: ['Arctic Circle', 'Sahara Desert', 'Amazon Basin'],
          },
          durationDays: { type: 'integer', title: 'Duration (days)' },
        },
      },
    },
    {
      title: 'Crew',
      schema: {
        required: ['role'],
        properties: {
          role: {
            type: 'string',
            title: 'Role',
            enum: ['navigator', 'medic', 'cook'],
          },
          rations: { type: 'integer', title: 'Rations per day' },
          extraMembers: {
            type: 'array',
            title: 'More participants',
            items: {
              type: 'object',
              title: 'Participant',
              properties: {
                role: {
                  type: 'string',
                  enum: ['navigator', 'medic', 'cook'],
                },
                rations: { type: 'integer' },
              },
            },
          },
        },
      },
    },
  ],
});

/** A second unfamiliar form, with nothing to count. */
const ledgerSchema = () => ({
  title: 'Open a quantum ledger',
  steps: [
    {
      title: 'Ledger',
      schema: {
        required: ['ledgerLabel', 'consistency'],
        properties: {
          ledgerLabel: { type: 'string', title: 'Ledger label' },
          consistency: {
            type: 'string',
            title: 'Consistency',
            enum: ['eventual', 'strong'],
          },
        },
      },
    },
  ],
});

type Catalog = Record<string, { title: string; schema: () => unknown }>;

const entity = (name: string, schema: any) => ({
  apiVersion: 'scaffolder.backstage.io/v1beta3',
  kind: 'Template',
  metadata: { name, namespace: 'default', uid: name },
  spec: {
    parameters: schema.steps.map((s: any) => s.schema),
    steps: [
      {
        id: 'submit',
        action: 'platform:request:submit',
        input: { resourceType: 'thing', resourceName: 'x' },
      },
    ],
  },
});

/** Backstage serving only what `catalog` holds now: removal is a 404. */
function backend(catalog: Catalog) {
  return (url: URL): unknown => {
    const byName =
      /^\/api\/catalog\/entities\/by-name\/template\/default\/([a-z0-9-]+)$/.exec(
        url.pathname,
      );
    const schema =
      /^\/api\/scaffolder\/v2\/templates\/default\/template\/([a-z0-9-]+)\/parameter-schema$/.exec(
        url.pathname,
      );
    const name = byName?.[1] ?? schema?.[1];
    if (name) {
      const t = catalog[name];
      if (!t) return status(404);
      return byName ? entity(name, t.schema()) : t.schema();
    }
    if (url.pathname === '/api/catalog/entities/by-query')
      return { items: [], pageInfo: {} };
    return status(404);
  };
}

function access(catalog: Catalog): DraftAccess {
  const client = new BackstageClient({
    transport: fakeTransport(backend(catalog)),
  });
  return {
    client,
    ctx: {
      userEntityRef: USER,
      ownershipRefs: [USER],
      values: {},
      language: 'en',
      client,
      options: { get: (_user, _url, load) => load() },
    },
  };
}

type Call = [name: string, args: Record<string, unknown>];

/** One chat turn against `catalog`, the model making these calls in order. */
async function turn(
  catalog: Catalog,
  calls: Call[],
  { message = 'hi', state = {} as any, answer = 'OK.' } = {},
  search: 'all' | 'empty-for-query' = 'all',
) {
  const sent: any[] = [];
  const out = await runSmartAgentTurn({
    mcp: {
      listTools: async () => [
        { name: 'discover_templates' },
        { name: 'get_template_schema' },
      ],
      callTool: async (name: string, args: any) => {
        if (name !== 'discover_templates') return {};
        if (search === 'empty-for-query' && args?.query)
          return { templates: [], matched: 0 };
        return {
          templates: Object.entries(catalog).map(([n, t]) => ({
            ref: `template:default/${n}`,
            title: t.title,
            description: `${t.title} (test)`,
            owner: 'group:default/team',
          })),
          matched: Object.keys(catalog).length,
        };
      },
    } as any,
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: { messages: [], turns: 0, ...state },
    userMessage: message,
    quotaEnabled: false,
    drafts: access(catalog),
    language: 'en',
    fetchImpl: (async (_url: unknown, init: any) => {
      const call = calls[sent.length];
      sent.push(JSON.parse(init.body));
      const msg = call
        ? {
            tool_calls: [
              {
                id: `c${sent.length}`,
                type: 'function',
                function: { name: call[0], arguments: JSON.stringify(call[1]) },
              },
            ],
          }
        : { content: answer };
      return new Response(JSON.stringify({ choices: [{ message: msg }] }));
    }) as typeof fetch,
  } as any);
  const tools = (sent.at(-1).messages as any[])
    .filter(m => m.role === 'tool')
    .map(m => JSON.parse(m.content));
  return { out, sent, tools, state: out.state as any };
}

const NEW: Catalog = {
  'expedition-crew': { title: 'Plan an expedition', schema: expeditionSchema },
  'quantum-ledger': { title: 'Open a quantum ledger', schema: ledgerSchema },
};

it('mentions none of the templates it was built with, in any instruction or tool', async () => {
  const { sent } = await turn(NEW, []);
  const said = JSON.stringify([sent[0].messages, sent[0].tools]);
  expect(said).not.toMatch(
    /linux|windows|rhel|ubuntu|debian|memoryGib|additionalMachines|demo-resource|coordinate-demo|machine/i,
  );
});

it('finds, drafts and counts a form nobody wrote code for', async () => {
  const { tools, state } = await turn(
    NEW,
    [
      ['discover_templates', { query: 'expedition' }],
      [
        'update_request_draft',
        {
          templateRef: 'T1',
          count: 3,
          // A guessed field name and a display name for a choice.
          values: {
            name: 'Polar dash',
            destination: 'Arctic',
            durationDays: 12,
          },
        },
      ],
    ],
    { message: 'plan an expedition to the arctic for 3 participants, 12 days' },
  );
  expect(tools[0].kind ?? tools[0].items).toBeTruthy();
  expect(state.draft.templateRef).toBe('template:default/expedition-crew');
  expect(state.draft.values).toMatchObject({
    expeditionName: 'Polar dash',
    destination: 'arctic',
    durationDays: 12,
  });
  // 3 participants: the main one and two in the form's own list.
  expect(state.draft.values.extraMembers).toHaveLength(2);
});

it('counts the list by its own words when the model gives no count', async () => {
  const { state } = await turn(
    NEW,
    [
      ['discover_templates', {}],
      ['update_request_draft', { templateRef: 'T1', values: {} }],
    ],
    { message: 'plan an expedition with 4 participants' },
  );
  expect(state.draft.values.extraMembers).toHaveLength(3);
});

it('changes one item of an unfamiliar list by position', async () => {
  const first = await turn(
    NEW,
    [
      ['discover_templates', {}],
      ['update_request_draft', { templateRef: 'T1', count: 3, values: {} }],
    ],
    { message: 'plan an expedition for 3 participants' },
  );
  const { state } = await turn(
    NEW,
    [
      [
        'update_request_draft',
        { values: {}, listItem: { position: 3, values: { role: 'Medic' } } },
      ],
    ],
    { message: 'participant 3 is a medic', state: first.state },
  );
  expect(state.draft.values.extraMembers).toEqual([{}, { role: 'medic' }]);
});

it('reads the message a new draft answers: sizes first, the rest after a question', async () => {
  const history = [
    {
      role: 'user',
      content:
        '3 people for the trip: the first two 2 rations a day, the last one 4 rations',
    },
    { role: 'assistant', content: 'Which destination and role?' },
  ];
  const { state } = await turn(
    NEW,
    [
      ['discover_templates', {}],
      [
        'update_request_draft',
        {
          templateRef: 'T1',
          count: 3,
          values: {
            role: 'cook',
            rations: 2,
            extraMembers: [
              { role: 'cook', rations: 2 },
              { role: 'cook', rations: 4 },
            ],
          },
        },
      ],
    ],
    {
      message: 'sahara, all cooks',
      state: {
        platformAgentV2: {
          version: 2,
          history,
          entries: {},
          last: { requests: [], resources: [], templates: [] },
          lastSources: {},
        },
      },
    },
  );
  expect(state.draft.values.extraMembers).toEqual([
    { role: 'cook', rations: 2 },
    { role: 'cook', rations: 4 },
  ]);
});

it('drafts a second unfamiliar form with no list at all', async () => {
  const { state } = await turn(
    NEW,
    [
      ['discover_templates', { query: 'ledger' }],
      [
        'update_request_draft',
        { templateRef: 'T2', values: { label: 'L-7', consistency: 'Strong' } },
      ],
    ],
    { message: 'open a quantum ledger called L-7, strong consistency' },
  );
  expect(state.draft.templateRef).toBe('template:default/quantum-ledger');
  expect(state.draft.values).toEqual({
    ledgerLabel: 'L-7',
    consistency: 'strong',
  });
});

it('drops a draft whose template was removed, and says the template is gone', async () => {
  const first = await turn({ ...NEW }, [
    ['discover_templates', {}],
    ['update_request_draft', { templateRef: 'T2', values: {} }],
  ]);
  expect(first.state.draft.templateRef).toBe('template:default/quantum-ledger');
  // The ledger template is deleted from the catalog.
  const after: Catalog = { 'expedition-crew': NEW['expedition-crew'] };
  const { out, sent, tools } = await turn(
    after,
    [
      [
        'update_request_draft',
        { templateRef: 'T2', values: { ledgerLabel: 'x' } },
      ],
    ],
    { state: first.state, message: 'call the ledger x' },
  );
  expect((out.state as any).draft).toBeUndefined();
  expect(JSON.stringify(sent[0].messages)).toContain(
    'Previous draft could not be revalidated',
  );
  expect(tools[0].error).toBe('template_not_found');
});

it('offers a renamed template under its new name only', async () => {
  const first = await turn(NEW, [['discover_templates', {}]]);
  const renamed: Catalog = {
    'expedition-crew-v2': {
      title: 'Plan an expedition (v2)',
      schema: expeditionSchema,
    },
  };
  const { tools } = await turn(
    renamed,
    [
      ['update_request_draft', { templateRef: 'T1', values: {} }],
      ['discover_templates', {}],
    ],
    { state: first.state, message: 'plan an expedition' },
  );
  expect(tools[0].error).toBe('template_not_found');
  const list = JSON.stringify(tools[1]);
  expect(list).toContain('Plan an expedition (v2)');
  expect(list).not.toContain('quantum');
});

it('treats a request for an unfamiliar template as on topic', async () => {
  const { sent } = await turn(NEW, [], {
    message: 'plan an expedition to the sahara',
    answer:
      'I can only help with the Pluto platform and the infrastructure it provisions.',
  });
  expect(JSON.stringify(sent[1]?.messages)).toContain('Search templates');
});

describe('choices the user never gave', () => {
  it('are not saved, and the model is told to ask', async () => {
    const { tools, state } = await turn(
      NEW,
      [
        ['discover_templates', {}],
        [
          'update_request_draft',
          {
            templateRef: 'T1',
            count: 3,
            values: {
              expeditionName: 'Polar dash',
              destination: 'arctic',
              role: 'navigator',
              extraMembers: [{ role: 'medic' }, { role: 'cook' }],
            },
          },
        ],
      ],
      {
        message:
          'plan an expedition to the arctic called Polar dash, 3 participants',
      },
    );
    expect(state.draft.values).toMatchObject({ destination: 'arctic' });
    expect(state.draft.values.role).toBeUndefined();
    expect(state.draft.values.extraMembers).toEqual([{}, {}]);
    expect(tools[1].notSaved).toEqual([
      'role',
      'extraMembers[2].role',
      'extraMembers[3].role',
    ]);
  });
  it('are saved for one item the user names, in any language', async () => {
    const first = await turn(
      NEW,
      [
        ['discover_templates', {}],
        ['update_request_draft', { templateRef: 'T1', count: 3, values: {} }],
      ],
      { message: 'plan an expedition for 3 participants' },
    );
    const { state } = await turn(
      NEW,
      [
        [
          'update_request_draft',
          { values: {}, listItem: { position: 3, values: { role: 'medic' } } },
        ],
      ],
      { message: 'המשתתף השלישי הוא חובש', state: first.state },
    );
    expect(state.draft.values.extraMembers).toEqual([{}, { role: 'medic' }]);
  });
  it('are saved when the user gave them in Hebrew, by their own words', async () => {
    const first = await turn(
      NEW,
      [
        ['discover_templates', {}],
        ['update_request_draft', { templateRef: 'T1', count: 3, values: {} }],
      ],
      { message: 'plan an expedition for 3 participants' },
    );
    const { state } = await turn(
      NEW,
      [
        [
          'update_request_draft',
          { values: { role: 'cook' }, said: { role: 'טבח' } },
        ],
      ],
      { message: 'הראשי הוא טבח', state: first.state },
    );
    expect(state.draft.values.role).toBe('cook');
  });
});

it('adds one more only when the user asks for one more', async () => {
  const calls = (message: string) =>
    turn(
      NEW,
      [
        ['discover_templates', {}],
        ['update_request_draft', { templateRef: 'T1', count: 3, values: {} }],
        ['update_request_draft', { addOne: { role: 'cook' }, values: {} }],
      ],
      { message },
    );
  expect(
    (await calls('plan an expedition for 3 participants')).state.draft.values
      .extraMembers,
  ).toHaveLength(2);
  // Asked for: added, without the role the user never gave.
  expect(
    (await calls('plan an expedition for 3 participants, and one more')).state
      .draft.values.extraMembers,
  ).toEqual([{}, {}, {}]);
});

it('trims a list the model writes on a new draft to the number the user typed', async () => {
  const { state } = await turn(
    NEW,
    [
      ['discover_templates', {}],
      [
        'update_request_draft',
        { templateRef: 'T1', values: { extraMembers: [{}, {}, {}] } },
      ],
    ],
    { message: 'plan an expedition to the amazon, 3 participants' },
  );
  expect(state.draft.values.extraMembers).toHaveLength(2);
});

it('tells the model a value is not an allowed choice', async () => {
  const first = await turn(
    NEW,
    [
      ['discover_templates', {}],
      ['update_request_draft', { templateRef: 'T1', count: 2, values: {} }],
    ],
    { message: 'plan an expedition for 2 participants' },
  );
  const { tools } = await turn(
    NEW,
    [
      [
        'update_request_draft',
        { values: {}, listItem: { position: 2, values: { role: 'טבח' } } },
      ],
    ],
    { message: 'המשתתף השני הוא טבח', state: first.state },
  );
  expect(tools[0].notAllowed).toEqual([
    {
      field: 'extraMembers[2].role',
      value: 'טבח',
      allowed: ['navigator', 'medic', 'cook'],
    },
  ]);
});

describe('clever customers', () => {
  const three = (message = 'plan an expedition for 4 participants') =>
    turn(
      NEW,
      [
        ['discover_templates', {}],
        [
          'update_request_draft',
          {
            templateRef: 'T1',
            count: 4,
            values: { durationDays: 5 },
          },
        ],
      ],
      { message: `${message}, 5 days` },
    );
  it('removes one item of the list by position', async () => {
    const first = await three();
    const { state } = await turn(
      NEW,
      [['update_request_draft', { listItem: { position: 2, remove: true } }]],
      { message: 'remove the second participant', state: first.state },
    );
    expect(state.draft.values.extraMembers).toHaveLength(2);
  });
  it('the same removal sent twice in a turn removes once', async () => {
    const first = await three();
    const remove2 = [
      'update_request_draft',
      { listItem: { position: 2, remove: true } },
    ] as Call;
    const { state } = await turn(NEW, [remove2, remove2], {
      message: 'remove the second participant',
      state: first.state,
    });
    expect(state.draft.values.extraMembers).toHaveLength(2);
  });
  it('two different removals in a turn remove both, by the numbers the user saw', async () => {
    const first = await three();
    first.state.draft.values.extraMembers = [
      { role: 'medic' },
      { role: 'cook' },
      { role: 'navigator' },
    ];
    const { state } = await turn(
      NEW,
      [
        ['update_request_draft', { listItem: { position: 2, remove: true } }],
        ['update_request_draft', { listItem: { position: 3, remove: true } }],
      ],
      {
        message: 'remove the second and third participants',
        state: first.state,
      },
    );
    expect(state.draft.values.extraMembers).toEqual([{ role: 'navigator' }]);
  });
  it('"the last two" with an extra remove call removes only the last two', async () => {
    const first = await three();
    const { state } = await turn(
      NEW,
      [
        ['update_request_draft', { count: 2, values: {} }],
        ['update_request_draft', { listItem: { position: 4, remove: true } }],
      ],
      { message: 'actually forget the last two', state: first.state },
    );
    expect(state.draft.values.extraMembers).toHaveLength(1);
  });
  it('"forget the last two" removes two, whatever count the model sends', async () => {
    const first = await three();
    const { state } = await turn(
      NEW,
      [['update_request_draft', { count: 1, values: {} }]],
      { message: 'actually forget the last two', state: first.state },
    );
    expect(state.draft.values.extraMembers).toHaveLength(1);
  });
  it('"add two more" adds two, whatever count the model sends', async () => {
    const first = await three();
    const { state } = await turn(
      NEW,
      [['update_request_draft', { count: 8, values: {} }]],
      { message: 'add two more', state: first.state },
    );
    expect(state.draft.values.extraMembers).toHaveLength(5);
  });
  it('a number the user never gave is not saved', async () => {
    const first = await three();
    const { state, tools } = await turn(
      NEW,
      [['update_request_draft', { values: { durationDays: 9 } }]],
      { message: 'set the days to whatever it was before', state: first.state },
    );
    expect(state.draft.values.durationDays).toBe(5);
    expect(tools[0].notSaved).toEqual(['durationDays']);
  });
  it("a number worked out from the user's words is saved with them", async () => {
    const first = await three();
    const { state } = await turn(
      NEW,
      [
        [
          'update_request_draft',
          { values: { durationDays: 10 }, said: { durationDays: 'double it' } },
        ],
      ],
      { message: 'double it', state: first.state },
    );
    expect(state.draft.values.durationDays).toBe(10);
  });
  it('"-2 participants" is not two', async () => {
    const { state } = await turn(
      NEW,
      [
        ['discover_templates', {}],
        ['update_request_draft', { templateRef: 'T1', count: 2, values: {} }],
      ],
      { message: 'plan an expedition with -2 participants' },
    );
    expect(arr(state.draft.values.extraMembers)).toHaveLength(0);
  });
  it('a search in another language gets the whole catalog', async () => {
    const { tools } = await turn(
      NEW,
      [['discover_templates', { query: 'משלחת' }]],
      { message: 'תתכנן משלחת' },
      'empty-for-query',
    );
    expect(tools[0].note).toContain('whole catalog');
    expect(JSON.stringify(tools[0])).toContain('Plan an expedition');
  });
});

it('"add two more participants" adds two on a plain draft call', async () => {
  const first = await turn(
    NEW,
    [
      ['discover_templates', {}],
      ['update_request_draft', { templateRef: 'T1', count: 2, values: {} }],
    ],
    { message: 'plan an expedition with 2 participants' },
  );
  const { state } = await turn(
    NEW,
    [['update_request_draft', { values: {} }]],
    {
      message: 'add two more participants',
      state: first.state,
    },
  );
  expect(state.draft.values.extraMembers).toHaveLength(3);
});

it('Hebrew "for each one" puts the value on every list item', async () => {
  const { state } = await turn(
    NEW,
    [
      ['discover_templates', {}],
      [
        'update_request_draft',
        { templateRef: 'T1', count: 3, values: { rations: 5 } },
      ],
    ],
    { message: 'צריך 3 משתתפים עם 5 rations לכל אחד' },
  );
  expect(state.draft.values.extraMembers).toEqual([
    { rations: 5 },
    { rations: 5 },
  ]);
});

it('a draft started this turn keeps the number asked, however many calls', async () => {
  const { state } = await turn(
    NEW,
    [
      ['discover_templates', {}],
      ['update_request_draft', { templateRef: 'T1', count: 2, values: {} }],
      ['update_request_draft', { count: 7, values: {} }],
      [
        'update_request_draft',
        { values: { extraMembers: [{}, {}, {}, {}, {}] } },
      ],
    ],
    { message: 'plan an expedition for two participants' },
  );
  expect(state.draft.values.extraMembers).toHaveLength(1);
});

it('"one more, same specs" starts the new one as the main one', async () => {
  const first = await turn(
    NEW,
    [
      ['discover_templates', {}],
      [
        'update_request_draft',
        { templateRef: 'T1', count: 2, values: { role: 'medic', rations: 4 } },
      ],
    ],
    { message: 'plan an expedition for 2 participants, medic, 4 rations' },
  );
  const { state } = await turn(
    NEW,
    [['update_request_draft', { addOne: {}, values: {} }]],
    {
      message: 'add one more, same specs',
      state: first.state,
    },
  );
  expect(state.draft.values.extraMembers.at(-1)).toEqual({
    role: 'medic',
    rations: 4,
  });
});

describe('"give all of them" changes that value and keeps the rest', () => {
  const start = () =>
    turn(
      NEW,
      [
        ['discover_templates', {}],
        [
          'update_request_draft',
          {
            templateRef: 'T1',
            count: 3,
            values: { role: 'medic', rations: 2 },
          },
        ],
      ],
      { message: 'plan an expedition for 3 people, 2 rations each' },
    );
  it.each([
    ['top only', { rations: 5 }, 0],
    [
      'top and list',
      { rations: 5, extraMembers: [{ rations: 5 }, { rations: 5 }] },
      0,
    ],
    ['list only', { extraMembers: [{ rations: 5 }, { rations: 5 }] }, 0],
    ['list with count', { extraMembers: [{ rations: 5 }, { rations: 5 }] }, 3],
    ['null', { extraMembers: [{ rations: 5, role: null }, { rations: 5 }] }, 0],
    ['empty', { extraMembers: [{ rations: 5, role: '' }, { rations: 5 }] }, 0],
  ] as Array<[string, Record<string, unknown>, number]>)(
    '%s',
    async (_n, values, count) => {
      const first = await start();
      first.state.draft.values.extraMembers = [
        { role: 'medic', rations: 2 },
        { role: 'cook', rations: 2 },
      ];
      const { state } = await turn(
        NEW,
        [['update_request_draft', { values, ...(count ? { count } : {}) }]],
        {
          message: 'give all of them 5 rations',
          state: first.state,
        },
      );
      expect(state.draft.values.extraMembers).toEqual([
        { role: 'medic', rations: 5 },
        { role: 'cook', rations: 5 },
      ]);
    },
  );
});

it('the calls the model made for "give all of them" keep each item\'s own values', async () => {
  const first = await turn(
    NEW,
    [
      ['discover_templates', {}],
      [
        'update_request_draft',
        { templateRef: 'T1', count: 3, values: { role: 'medic', rations: 2 } },
      ],
    ],
    { message: 'plan an expedition for 3 people, 2 rations each' },
  );
  first.state.draft.values.extraMembers = [
    { role: 'cook', rations: 2 },
    { role: 'cook', rations: 2 },
  ];
  first.state.draft.values.role = 'cook';
  const steps: any[] = [
    {
      values: {
        rationsPerDay: 16,
        extraMembers: [{ rationsPerDay: 16 }, { rationsPerDay: 16 }],
      },
    },
    {
      values: { rations: 16, extraMembers: [{ rations: 16 }, { rations: 16 }] },
    },
    {
      values: {
        extraMembers: [
          { rations: 16, role: 'cook' },
          { rations: 16, role: 'cook' },
        ],
      },
    },
    { listItem: { position: 2, values: { role: 'cook' } } },
  ];
  for (let n = 1; n <= steps.length; n++) {
    const { state } = await turn(
      NEW,
      steps.slice(0, n).map(s => ['update_request_draft', s] as any),
      {
        message: 'give all of them 16 rations',
        state: JSON.parse(JSON.stringify(first.state)),
      },
    );
    expect(state.draft.values.extraMembers).toEqual([
      { role: 'cook', rations: n === 1 ? 2 : 16 },
      { role: 'cook', rations: n === 1 ? 2 : 16 },
    ]);
  }
});

it('different values per item keep the one equal to the main one', async () => {
  const { state } = await turn(
    NEW,
    [
      ['discover_templates', {}],
      [
        'update_request_draft',
        {
          templateRef: 'T1',
          values: {
            rations: 8,
            extraMembers: [{ rations: 8 }, { rations: 16 }],
          },
        },
      ],
    ],
    {
      message:
        'plan an expedition for 3 people, the first and second 8 rations, the third 16 rations',
    },
  );
  expect(state.draft.values.extraMembers).toEqual([
    { rations: 8 },
    { rations: 16 },
  ]);
});

it('gives every member the choice a new draft’s answer states once', async () => {
  const history = [
    {
      role: 'user',
      content:
        '3 people for the trip: the first two 2 rations a day, the last one 4 rations',
    },
    { role: 'assistant', content: 'Which destination and role?' },
  ];
  const { state } = await turn(
    NEW,
    [
      ['discover_templates', {}],
      [
        'update_request_draft',
        {
          templateRef: 'T1',
          count: 3,
          values: {
            role: 'cook',
            rations: 2,
            extraMembers: [{ rations: 2 }, { rations: 4 }],
          },
        },
      ],
    ],
    {
      message: 'sahara, cook',
      state: {
        platformAgentV2: {
          version: 2,
          history,
          entries: {},
          last: { requests: [], resources: [], templates: [] },
          lastSources: {},
        },
      },
    },
  );
  expect(state.draft.values.extraMembers).toEqual([
    { role: 'cook', rations: 2 },
    { role: 'cook', rations: 4 },
  ]);
});
