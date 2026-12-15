import {
  AuthService,
  BackstageCredentials,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { Principal } from './quotaRouter';

/** The requests plugin's service subject: it applies approved `quota:set`s. */
export const QUOTA_WRITER = 'plugin:platform-requests';

/**
 * Who the caller is to the quota API. Users by their ownershipEntityRefs;
 * every service may read all quotas, but only the requests plugin may write —
 * a static `externalAccess` token is a service principal too, and production
 * hands those to read-only callers.
 */
export function quotaPrincipalOf(deps: {
  auth: AuthService;
  userInfo: UserInfoService;
  adminGroups: string[];
}) {
  const { auth, userInfo, adminGroups } = deps;
  return async (credentials: BackstageCredentials): Promise<Principal> => {
    if (auth.isPrincipal(credentials, 'service')) {
      return {
        isAdmin: true,
        canWrite: credentials.principal.subject === QUOTA_WRITER,
        groups: [],
      };
    }
    const { userEntityRef, ownershipEntityRefs } = await userInfo.getUserInfo(
      credentials,
    );
    const isAdmin = ownershipEntityRefs.some(g => adminGroups.includes(g));
    return {
      isAdmin,
      canWrite: isAdmin,
      groups: ownershipEntityRefs,
      userRef: userEntityRef,
    };
  };
}
