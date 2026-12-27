import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { readDurationFromConfig } from '@backstage/config';
import { durationToMilliseconds } from '@backstage/types';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { createExternalVerifier, readAuthEnv } from './externalAuth';
import { importOnce } from './importOnce';
import { quotaPrincipalOf } from './quotaPrincipal';
import { createQuotaRouter } from './quotaRouter';
import { QuotaStore } from './quotaStore';
import { fakeUsageSource, syncUsage } from './quotaUsage';
import { createRouter, guardCatalog } from './router';
import { ConfigStore } from './store';

/**
 * The infrastructure config API (formerly the standalone config-api), at
 * `/api/config`.
 *
 * @public
 */
export const platformConfigPlugin = createBackendPlugin({
  pluginId: 'config',
  register(env) {
    env.registerInit({
      deps: {
        logger: coreServices.logger,
        config: coreServices.rootConfig,
        auth: coreServices.auth,
        httpAuth: coreServices.httpAuth,
        userInfo: coreServices.userInfo,
        httpRouter: coreServices.httpRouter,
        database: coreServices.database,
        scheduler: coreServices.scheduler,
        catalog: catalogServiceRef,
      },
      async init({
        logger,
        config,
        auth,
        httpAuth,
        userInfo,
        httpRouter,
        database,
        scheduler,
        catalog,
      }) {
        const store = await ConfigStore.create(database);

        const importDir = config.getOptionalString('platform.config.importDir');
        if (importDir) {
          const imported = await importOnce(store, importDir);
          logger.info(
            imported
              ? `imported ${imported.nodes} nodes, ${imported.naming} naming tokens from ${importDir}`
              : `config tables already hold data; ignoring platform.config.importDir`,
          );
        }

        // Same env variables as config-api; a broken setup fails startup.
        const verifier = await createExternalVerifier(readAuthEnv(process.env));

        // Projects are the catalog's groups in the default namespace.
        const listProjects = async () => {
          const { items } = await catalog.getEntities(
            {
              filter: { kind: 'group', 'metadata.namespace': 'default' },
              fields: ['metadata.name'],
            },
            { credentials: await auth.getOwnServiceCredentials() },
          );
          return items.map(e => e.metadata.name).sort();
        };

        // Same rule as the requests backend's isAdminRef: no groups, no admin.
        const adminGroups =
          config.getOptionalStringArray('platform.rbac.adminGroups') ?? [];
        const quotaStore = await QuotaStore.create(database);
        const quotaEnabled =
          config.getOptionalBoolean('platform.quota.enabled') ?? false;

        // Production leaves the source unset until the real one exists.
        const usageCfg = config.getOptionalConfig('platform.config.quotaUsage');
        const frequency = usageCfg?.has('frequency')
          ? readDurationFromConfig(usageCfg, { key: 'frequency' })
          : { minutes: 5 };
        const usageSource = usageCfg?.getOptionalString('source');
        if (usageSource !== undefined && usageSource !== 'fake') {
          logger.warn(
            `platform.config.quotaUsage.source '${usageSource}' is not supported; quota usage will not sync`,
          );
        }
        if (quotaEnabled && usageSource === 'fake') {
          await scheduler.scheduleTask({
            id: 'config-quota-usage',
            frequency,
            timeout: { minutes: 2 },
            fn: async () => {
              const r = await syncUsage(quotaStore, fakeUsageSource(), logger);
              logger.info(
                `quota usage sync: ${r.synced} synced, ${r.failed} failed`,
              );
            },
          });
        }

        const quotas = quotaEnabled
          ? createQuotaRouter({
              httpAuth,
              quotaStore,
              usageStaleAfterMs: 3 * durationToMilliseconds(frequency),
              store,
              listProjects: guardCatalog(listProjects, logger),
              principalOf: quotaPrincipalOf({ auth, userInfo, adminGroups }),
            })
          : undefined;

        // Let external SSO tokens reach the router, which then demands either
        // a pluto credential or a verified token — nothing here is open.
        httpRouter.addAuthPolicy({ path: '/', allow: 'unauthenticated' });
        httpRouter.use(
          await createRouter({
            httpAuth,
            store,
            listProjects,
            verifier,
            logger,
            quotas,
          }),
        );
      },
    });
  },
});
