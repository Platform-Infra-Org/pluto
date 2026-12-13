import { createBackendModule } from '@backstage/backend-plugin-api';
import {
  authProvidersExtensionPoint,
  createOAuthProviderFactory,
} from '@backstage/plugin-auth-node';
import {
  oidcAuthenticator,
  oidcSignInResolvers,
} from '@backstage/plugin-auth-backend-module-oidc-provider';

type LogoutInput = Parameters<NonNullable<typeof oidcAuthenticator.logout>>[0];
type LogoutContext = Parameters<
  NonNullable<typeof oidcAuthenticator.logout>
>[1];

function isConnectionRefused(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const candidate = error as Error & { code?: string; cause?: unknown };
  return (
    candidate.code === 'ECONNREFUSED' ||
    /ECONNREFUSED/.test(candidate.message) ||
    isConnectionRefused(candidate.cause)
  );
}

const oidcAuthenticatorWithResilientLogout = {
  ...oidcAuthenticator,
  async logout(input: LogoutInput, context: LogoutContext) {
    try {
      await oidcAuthenticator.logout?.(input, context);
    } catch (error) {
      if (!isConnectionRefused(error)) throw error;

      // Keycloak's local Docker discovery document advertises its revocation
      // endpoint as localhost:8081, which is unreachable from the Backstage
      // container. The auth route clears its refresh cookie after this hook
      // returns, so a network refusal must not strand the user in Pluto.
      console.warn(
        'OIDC token revocation was unreachable during logout; clearing the local auth session.',
      );
    }
  },
};

/** OIDC provider using Backstage's stock authenticator with local-safe logout. */
export const oidcProviderModule = createBackendModule({
  pluginId: 'auth',
  moduleId: 'oidc-provider-with-resilient-logout',
  register(reg) {
    reg.registerInit({
      deps: { providers: authProvidersExtensionPoint },
      async init({ providers }) {
        providers.registerProvider({
          providerId: 'oidc',
          factory: createOAuthProviderFactory({
            authenticator: oidcAuthenticatorWithResilientLogout,
            signInResolverFactories: oidcSignInResolvers,
          }),
        });
      },
    });
  },
});

export default oidcProviderModule;
