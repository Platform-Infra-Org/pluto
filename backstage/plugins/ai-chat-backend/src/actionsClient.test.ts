import { createActionsToolClientFactory } from './actionsClient';

const credentials = { $$type: '@backstage/BackstageCredentials' } as any;

function setup(mayRead: boolean) {
  const invoke = jest.fn(async () => ({ output: { ok: true } }));
  const actions = {
    list: jest.fn(async () => ({
      actions: [
        {
          pluginId: 'ai-chat',
          name: 'list_my_requests',
          description: 'd',
          schema: { input: {} },
        },
        { pluginId: 'ai-chat', name: 'not_approved', schema: { input: {} } },
        {
          pluginId: 'catalog',
          name: 'list_my_requests',
          schema: { input: {} },
        },
      ],
    })),
    invoke,
  } as any;
  const client = createActionsToolClientFactory(actions)({
    credentials,
    mayReadTemplate: async () => mayRead,
  });
  return { client, invoke };
}

test('lists only approved ai-chat tools', async () => {
  const { client } = setup(true);
  expect((await client.listTools()).map(t => t.name)).toEqual([
    'list_my_requests',
  ]);
});

test('invokes the ai-chat action with the caller credentials', async () => {
  const { client, invoke } = setup(true);
  await expect(client.callTool('list_my_requests', {})).resolves.toEqual({
    ok: true,
  });
  expect(invoke).toHaveBeenCalledWith({
    id: 'ai-chat:list_my_requests',
    input: {},
    credentials,
  });
});

test('refuses unapproved tools and unreadable templates before invoking', async () => {
  const { client, invoke } = setup(false);
  await expect(client.callTool('not_approved', {})).rejects.toThrow(
    'not approved',
  );
  await expect(
    client.callTool('get_template_schema', {
      templateRef: 'template:default/secret',
    }),
  ).rejects.toThrow('Template unavailable');
  expect(invoke).not.toHaveBeenCalled();
});
