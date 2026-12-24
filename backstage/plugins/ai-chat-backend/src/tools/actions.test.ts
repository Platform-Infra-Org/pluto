import { toolDefinitions } from './actions';

const names = (quotaEnabled: boolean) =>
  toolDefinitions({ diagnosticsDeepRead: false, quotaEnabled }).map(
    t => t.name,
  );

it('registers no quota actions when quotas are off', () => {
  expect(names(false)).not.toContain('list_quota_projects');
  expect(names(false)).not.toContain('get_quota_summary');
  expect(names(true)).toEqual(
    expect.arrayContaining(['list_quota_projects', 'get_quota_summary']),
  );
});

it('leaves quotas out of the team overview when quotas are off', async () => {
  const asked: string[] = [];
  const client = {
    json: async (path: string) => {
      asked.push(path);
      return path.includes('by-name')
        ? { kind: 'Group', metadata: { name: 'team-a' } }
        : { items: [] };
    },
  };
  const tool = toolDefinitions({
    diagnosticsDeepRead: false,
    quotaEnabled: false,
  }).find(t => t.name === 'get_team_overview')!;
  const out = await tool.run(client as any, {
    groupRef: 'group:default/team-a',
  });
  expect(out).not.toHaveProperty('quota');
  expect(asked.join()).not.toContain('quota');
  expect(tool.description).not.toMatch(/quota/i);
});
