import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { createExternalVerifier, readAuthEnv } from './externalAuth';
import { importOnce } from './importOnce';
import { createRouter } from './router';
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
        httpRouter: coreServices.httpRouter,
        database: coreServices.database,
        catalog: catalogServiceRef,
      },
      async init({
        logger,
        config,
        auth,
        httpAuth,
        httpRouter,
        database,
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
          }),
        );
      },
    });
  },
});
