import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import {
  authProvidersExtensionPoint,
  createOAuthProviderFactory,
  type OAuthAuthenticatorResult,
  type SignInResolver,
} from '@backstage/plugin-auth-node';
import {
  oidcAuthenticator,
  oidcSignInResolvers,
  type OidcAuthResult,
} from '@backstage/plugin-auth-backend-module-oidc-provider';
import { z } from 'zod/v3';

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

const catalogClaimOptions = z
  .object({
    claim: z.string().trim().min(1),
    match: z.enum(['entityName', 'profileEmail']),
  })
  .strict();
const profileEmail = z.string().email();

function createCatalogClaimResolver({
  claim,
  match,
}: z.infer<typeof catalogClaimOptions>): SignInResolver<
  OAuthAuthenticatorResult<OidcAuthResult>
> {
  return async ({ result }, ctx) => {
    const { userinfo } = result.fullProfile;
    const value = Object.hasOwn(userinfo, claim) ? userinfo[claim] : undefined;
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error(`OIDC UserInfo must contain a string claim named ${claim}`);
    }

    if (match === 'profileEmail') {
      if (!profileEmail.safeParse(value).success) {
        throw new Error(`OIDC UserInfo claim ${claim} must be an email address`);
      }
      return ctx.signInWithCatalogUser({
        filter: { 'spec.profile.email': value },
      });
    }

    if (!/^[a-z0-9]+(?:[-_.][a-z0-9]+)*$/i.test(value) || value.length > 63) {
      throw new Error(`OIDC UserInfo claim ${claim} must be a valid catalog name`);
    }

    return ctx.signInWithCatalogUser({
      entityRef: {
        kind: 'User',
        namespace: 'default',
        name: value.toLowerCase(),
      },
    });
  };
}

/** OIDC provider using Backstage's stock authenticator with local-safe logout. */
export const oidcProviderModule = createBackendModule({
  pluginId: 'auth',
  moduleId: 'oidc-provider-with-resilient-logout',
  register(reg) {
    reg.registerInit({
      deps: {
        providers: authProvidersExtensionPoint,
        config: coreServices.rootConfig,
      },
      async init({ providers, config }) {
        const mapping = config.getOptional('platform.oidcSignIn');
        providers.registerProvider({
          providerId: 'oidc',
          factory: createOAuthProviderFactory({
            authenticator: oidcAuthenticatorWithResilientLogout,
            signInResolverFactories: oidcSignInResolvers,
            signInResolver:
              mapping === undefined
                ? undefined
                : createCatalogClaimResolver(catalogClaimOptions.parse(mapping)),
          }),
        });
      },
    });
  },
});

export default oidcProviderModule;
