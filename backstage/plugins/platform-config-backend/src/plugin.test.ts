import {
  mockCredentials,
  mockServices,
  startTestBackend,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import request from 'supertest';
import { platformConfigPlugin } from './plugin';

jest.setTimeout(60_000);

describe('platformConfigPlugin', () => {
  const databases = TestDatabases.create({ disableDocker: true });

  it('warns about an unsupported quota usage source', async () => {
    const logger = mockServices.logger.mock();
    await startTestBackend({
      features: [
        platformConfigPlugin,
        logger.factory,
        mockServices.database.factory({
          knex: await databases.init('SQLITE_3'),
        }),
        mockServices.rootConfig.factory({
          data: { platform: { config: { quotaUsage: { source: 'prom' } } } },
        }),
        catalogServiceMock.factory({ entities: [] }),
      ],
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("quotaUsage.source 'prom' is not supported"),
    );
  });

  it.each([
    [false, 404],
    [true, 200],
  ])(
    'with quota.enabled=%s serves /quotas with %i and syncs usage only when on',
    async (enabled, status) => {
      const scheduler = mockServices.scheduler.mock();
      const { server } = await startTestBackend({
        features: [
          platformConfigPlugin,
          scheduler.factory,
          mockServices.database.factory({
            knex: await databases.init('SQLITE_3'),
          }),
          mockServices.rootConfig.factory({
            data: {
              platform: {
                // off is the default, so leave the key out for that case
                ...(enabled && { quota: { enabled } }),
                config: { quotaUsage: { source: 'fake' } },
              },
            },
          }),
          catalogServiceMock.factory({
            entities: [
              {
                apiVersion: 'backstage.io/v1alpha1',
                kind: 'Group',
                metadata: { name: 'x', namespace: 'default' },
                spec: { type: 'team', children: [] },
              },
            ],
          }),
        ],
      });

      await request(server)
        .get('/api/config/quotas?project=x')
        // the config API refuses bare requests; a service reads any project
        .set('Authorization', mockCredentials.service.header())
        .expect(status);
      expect(
        scheduler.scheduleTask.mock.calls.map(([task]) => task.id),
      ).toEqual(enabled ? ['config-quota-usage'] : []);
    },
  );
});
