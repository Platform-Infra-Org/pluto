import { permissionScopedMcp } from './scope';
import { runSmartAgentTurn } from './smart-agent';

const QUOTA_TOOLS = ['list_quota_projects', 'get_quota_summary'];

/** What the model is given: the system prompt and the tool list. */
async function modelRequest(quotaEnabled: boolean) {
  const sent: any[] = [];
  await runSmartAgentTurn({
    mcp: {
      listTools: async () =>
        [...QUOTA_TOOLS, 'get_team_overview'].map(name => ({ name })),
      callTool: async () => ({}),
    },
    config: { apiUrl: 'http://localhost:9/v1', model: 'm' } as any,
    state: { messages: [], turns: 0 },
    userMessage: 'What can you do?',
    operationalIO: { get: async () => ({}), isAdmin: async () => false },
    prepareAction: async () => ({} as any),
    quotaEnabled,
    fetchImpl: (async (_url: unknown, init: any) => {
      sent.push(JSON.parse(init.body));
      return new Response('{}', { status: 400 });
    }) as typeof fetch,
  });
  const tools = sent[0].tools.map((t: any) => t.function);
  const describe = (name: string) =>
    tools.find((t: any) => t.name === name).description as string;
  return {
    system: sent[0].messages[0].content as string,
    prepare: describe('prepare_platform_action'),
    overview: describe('get_team_overview'),
    names: tools.map((t: any) => t.name) as string[],
    actions: tools.find((t: any) => t.name === 'prepare_platform_action')
      .parameters.properties.action.enum as string[],
  };
}

it('gives the model no quota prompt, tool or action when quotas are off', async () => {
  const off = await modelRequest(false);
  expect(off.system).not.toContain('Quota:');
  expect(off.system).not.toContain('physical capacity');
  expect(off.system).toContain('not proven causes. Directory uses');
  expect(off.names).not.toEqual(
    expect.arrayContaining(['simulate_quota_change']),
  );
  for (const name of QUOTA_TOOLS) expect(off.names).not.toContain(name);
  expect(off.actions).not.toContain('set_cpu');
  expect(off.actions).toContain('approve');
  expect(off.system).not.toMatch(/quota/i);
  expect(off.prepare).not.toMatch(/quota/i);
  expect(off.overview).not.toMatch(/quota/i);
});

it('keeps them when quotas are on', async () => {
  const on = await modelRequest(true);
  expect(on.system).toContain('Quota: distinguish configured limits');
  expect(on.system).toContain('physical capacity. Directory uses');
  expect(on.names).toEqual(
    expect.arrayContaining([...QUOTA_TOOLS, 'simulate_quota_change']),
  );
  expect(on.actions).toContain('set_cpu');
  expect(on.system).toContain('For quota changes preserve other limits.');
  expect(on.system).toContain('For quota what-if use fresh recorded usage');
  expect(on.system).toContain('If simulate_quota_change is available');
  expect(on.prepare).toContain(
    'For quota use project alias or exact name, exact location label/path or fresh quota locationIndex.',
  );
  expect(on.overview).toBe(
    'Summarize verified Catalog group: visible members/resources, owner-group requests and project quota if authorized. Group G alias or exact group name. scope=admin only for admin/global request analysis, not membership permission bypass.',
  );
});

it('does not let a quota tool call through when quotas are off', async () => {
  const mcp = {
    listTools: async () => [],
    callTool: async () => ({ ok: true }),
  };
  for (const name of QUOTA_TOOLS) {
    await expect(
      permissionScopedMcp(mcp, async () => true, false).callTool(name, {}),
    ).rejects.toThrow('not approved');
    await expect(
      permissionScopedMcp(mcp, async () => true, true).callTool(name, {}),
    ).resolves.toEqual({ ok: true });
  }
});
