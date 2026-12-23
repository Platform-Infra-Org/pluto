/*
 * Hi!
 *
 * Note that this is an EXAMPLE Backstage backend. Please check the README.
 *
 * Happy hacking!
 */

import { createBackend } from '@backstage/backend-defaults';

const backend = createBackend();

backend.add(import('@backstage/plugin-app-backend'));
backend.add(import('@backstage/plugin-proxy-backend'));

// scaffolder plugin
backend.add(import('@backstage/plugin-scaffolder-backend'));
backend.add(
  import('@backstage/plugin-scaffolder-backend-module-notifications'),
);

// techdocs plugin
backend.add(import('@backstage/plugin-techdocs-backend'));

// auth plugin
backend.add(import('@backstage/plugin-auth-backend'));
// See https://backstage.io/docs/backend-system/building-backends/migrating#the-auth-plugin
backend.add(import('@backstage/plugin-auth-backend-module-guest-provider'));
// See https://backstage.io/docs/auth/guest/provider
// Keycloak (generic OIDC) sign-in provider. Its logout hook still revokes
// refresh tokens when possible, but a local Keycloak network refusal no longer
// prevents Backstage from clearing the refresh-token cookie.
backend.add(import('./oidcProviderModule'));

// catalog plugin
backend.add(import('@backstage/plugin-catalog-backend'));
backend.add(
  import('@backstage/plugin-catalog-backend-module-scaffolder-entity-model'),
);

// See https://backstage.io/docs/features/software-catalog/configuration#subscribing-to-catalog-errors
backend.add(import('@backstage/plugin-catalog-backend-module-logs'));
// Ingest Users + Groups from LDAP (see `ldap.providers` in app-config).
backend.add(import('@backstage/plugin-catalog-backend-module-ldap'));

// permission plugin
backend.add(import('@backstage/plugin-permission-backend'));
// Platform RBAC policy (approve → platform-admins; create → non-auditors).
backend.add(
  import('@internal/backstage-plugin-permission-backend-module-platform-rbac'),
);

// search plugin
backend.add(import('@backstage/plugin-search-backend'));

// search engine
// See https://backstage.io/docs/features/search/search-engines
backend.add(import('@backstage/plugin-search-backend-module-pg'));

// search collators
backend.add(import('@backstage/plugin-search-backend-module-catalog'));
backend.add(import('@backstage/plugin-search-backend-module-techdocs'));

// kubernetes plugin
backend.add(import('@backstage/plugin-kubernetes-backend'));

// user settings plugin
backend.add(import('@backstage/plugin-user-settings-backend'));

// notifications and signals plugins
// The events backend gives every replica one database-backed event bus, so a
// notification sent on one replica reaches a browser connected to the other.
// Without it signals stay inside the replica that sent them.
backend.add(import('@backstage/plugin-events-backend'));
backend.add(import('@backstage/plugin-notifications-backend'));
backend.add(import('@backstage/plugin-signals-backend'));

// mcp actions plugin
backend.add(import('@backstage/plugin-mcp-actions-backend'));

backend.add(import('@internal/backstage-plugin-platform-requests-backend'));
backend.add(import('@internal/backstage-plugin-platform-config-backend'));
backend.add(
  import(
    '@internal/backstage-plugin-scaffolder-backend-module-platform-actions'
  ),
);
backend.add(import('@internal/backstage-plugin-ai-chat-backend'));
backend.start();
