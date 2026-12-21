import {
  mockServices,
  startTestBackend,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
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
});
