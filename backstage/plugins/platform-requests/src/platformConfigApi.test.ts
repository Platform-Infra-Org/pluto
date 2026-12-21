import { PlatformConfigClient } from './platformConfigApi';

it('getQuotaProjects returns the group names, not the display labels', async () => {
  const client = new PlatformConfigClient({
    discoveryApi: { getBaseUrl: async () => 'http://x/api/config' },
    fetchApi: {
      fetch: async () =>
        new Response(
          JSON.stringify({
            platform: 'PLATFORM_platform',
            checkout: 'checkout',
          }),
        ),
    },
  });
  expect(await client.getQuotaProjects()).toEqual([
    'PLATFORM_platform',
    'checkout',
  ]);
});
