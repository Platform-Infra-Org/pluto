import { createToolTransport } from './transport';

const credentials = { $$type: '@backstage/BackstageCredentials' } as any;

function setup() {
  const fetchFn = jest.fn(
    async () =>
      new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  );
  const auth = {
    getPluginRequestToken: jest.fn(async () => ({ token: 'obo' })),
  } as any;
  const discovery = {
    getBaseUrl: async (id: string) => `http://backend/api/${id}`,
  } as any;
  const userInfo = {
    getUserInfo: jest.fn(async () => ({
      userEntityRef: 'user:default/a',
      ownershipEntityRefs: ['group:default/t'],
    })),
  } as any;
  const transport = createToolTransport({
    auth,
    discovery,
    credentials,
    userInfo,
    fetchFn: fetchFn as any,
  });
  return { transport, fetchFn, auth };
}

test('calls an allowed plugin with an on-behalf-of token', async () => {
  const { transport, fetchFn, auth } = setup();
  await transport('/api/catalog/entities', { limit: 2 });
  expect(auth.getPluginRequestToken).toHaveBeenCalledWith({
    onBehalfOf: credentials,
    targetPluginId: 'catalog',
  });
  const [url, init] = fetchFn.mock.calls[0] as any;
  expect(String(url)).toBe('http://backend/api/catalog/entities?limit=2');
  expect(init.headers.Authorization).toBe('Bearer obo');
});

test('answers userinfo from the userInfo service, not the auth endpoint', async () => {
  const { transport, fetchFn } = setup();
  await expect(transport('/api/auth/v1/userinfo')).resolves.toEqual({
    userEntityRef: 'user:default/a',
    ownershipEntityRefs: ['group:default/t'],
  });
  expect(fetchFn).not.toHaveBeenCalled();
});

test('refuses other plugins and path tricks', async () => {
  const { transport, fetchFn } = setup();
  for (const path of [
    '/api/kubernetes/clusters',
    '/api/catalog/../auth/x',
    '/other',
  ])
    await expect(transport(path)).rejects.toThrow('Only Backstage API paths');
  expect(fetchFn).not.toHaveBeenCalled();
});
