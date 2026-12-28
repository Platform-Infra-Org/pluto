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

test('says only "not found" for a missing record, and hides every other upstream detail', async () => {
  const { client, invoke } = setup(true);
  invoke.mockRejectedValueOnce(
    Object.assign(new Error('Request 9999 of user:default/x not found'), {
      name: 'NotFoundError',
    }),
  );
  await expect(client.callTool('list_my_requests', {})).rejects.toThrow(
    /^MCP not found$/,
  );
  // Over HTTP: a ResponseError whose cause is NotFoundError.
  invoke.mockRejectedValueOnce(
    Object.assign(new Error('Request failed with 404 Not Found'), {
      name: 'ResponseError',
      cause: { name: 'NotFoundError' },
    }),
  );
  await expect(client.callTool('list_my_requests', {})).rejects.toThrow(
    /^MCP not found$/,
  );
  invoke.mockRejectedValueOnce(new Error('db at 10.0.0.5 refused'));
  await expect(client.callTool('list_my_requests', {})).rejects.toThrow(
    /^MCP tool failed$/,
  );
});
