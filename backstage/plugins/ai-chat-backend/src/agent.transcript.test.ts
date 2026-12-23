import { withTurn } from './agent';

it('stores the mini form without its option lists', () => {
  const state = { messages: [], turns: 1 };
  const next = withTurn(state, 'a linux vm', {
    state,
    reply: 'Pick a project.',
    ask: {
      templateRef: 'template:default/linux-machine',
      fields: [
        {
          path: 'project',
          page: 0,
          title: 'Project',
          kind: 'entity',
          required: true,
          dependsOn: [],
          state: 'missing',
          choices: [{ value: 'group:default/team-a', label: 'team-a' }],
          truncated: false,
        },
      ],
    },
  });
  const stored = next.transcript![1];
  expect(stored.ask).toEqual({
    templateRef: 'template:default/linux-machine',
    fields: [
      {
        path: 'project',
        page: 0,
        title: 'Project',
        kind: 'entity',
        required: true,
        dependsOn: [],
        state: 'missing',
        hasChoices: true,
      },
    ],
  });
  expect(JSON.stringify(next)).not.toContain('team-a');
});
