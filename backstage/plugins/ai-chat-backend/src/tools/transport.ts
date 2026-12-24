/**
 * The tools' only network code. A tool asks for `/api/<plugin>/…`; this resolves
 * the plugin through discovery and calls it with a token Backstage mints for
 * that one plugin on behalf of the user (a limited user token inside a plugin
 * token). The user's own session token is never put on the wire, so no
 * downstream service ever holds a credential it was not issued.
 */
import type {
  AuthService,
  BackstageCredentials,
  DiscoveryService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { NotAllowedError } from '@backstage/errors';
import type { Transport } from './backstageClient';

/** The plugins the tools read. Anything else is refused before a token exists. */
export const PLUGINS = new Set([
  'auth',
  'catalog',
  'config',
  'platform-requests',
  'proxy',
  'scaffolder',
]);
const MAX_BYTES = 1_048_576;

export function createToolTransport(opts: {
  auth: AuthService;
  discovery: DiscoveryService;
  credentials: BackstageCredentials;
  userInfo: UserInfoService;
  fetchFn?: typeof fetch;
}): Transport {
  const { auth, discovery, credentials, userInfo, fetchFn = fetch } = opts;
  return async (path, searchParams) => {
    // The auth plugin's userinfo endpoint reads the user from the outer
    // token's subject, which for an on-behalf-of plugin token is not the
    // user, so it 404s. The userInfo service resolves the same identity
    // ({ userEntityRef, ownershipEntityRefs }) from the credentials.
    if (path === '/api/auth/v1/userinfo') {
      try {
        return await userInfo.getUserInfo(credentials);
      } catch {
        throw new Error(
          'Backstage GET /api/auth/v1/userinfo returned HTTP 404',
        );
      }
    }
    const match = /^\/api\/([a-z][a-z0-9-]*)(\/[^?#]*)$/.exec(path);
    if (!match || path.includes('..') || path.includes('//'))
      throw new Error('Only Backstage API paths are allowed');
    const [, pluginId, rest] = match;
    if (!PLUGINS.has(pluginId))
      throw new Error('Only Backstage API paths are allowed');

    const url = new URL(`${await discovery.getBaseUrl(pluginId)}${rest}`);
    if (searchParams)
      for (const [key, value] of Object.entries(searchParams))
        if (value !== undefined && value !== null)
          url.searchParams.set(key, String(value));

    const { token } = await auth.getPluginRequestToken({
      onBehalfOf: credentials,
      targetPluginId: pluginId,
    });
    let response: Response;
    try {
      response = await fetchFn(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
      });
    } catch (error) {
      throw new Error(
        `Backstage is unreachable: ${
          error instanceof Error ? error.message : ''
        }`,
      );
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      // NotAllowedError, so the actions registry answers 403 rather than 500:
      // an MCP client then sees "not allowed", not a server fault.
      if (response.status === 401 || response.status === 403)
        throw new NotAllowedError(
          `Backstage returned ${response.status}. Check the authenticated user's token/permissions; do not use an admin bypass.`,
        );
      throw new Error(`Backstage GET ${path} returned HTTP ${response.status}`);
    }

    // Bounded read: a huge upstream body must not become a huge model prompt.
    const length = Number(response.headers.get('content-length'));
    if (Number.isFinite(length) && length > MAX_BYTES) {
      await response.body?.cancel().catch(() => {});
      throw new Error('Backstage response exceeded the safety limit');
    }
    const parts: Buffer[] = [];
    let total = 0;
    if (response.body)
      for await (const part of response.body as AsyncIterable<Uint8Array>) {
        total += part.byteLength;
        if (total > MAX_BYTES) {
          await response.body.cancel().catch(() => {});
          throw new Error('Backstage response exceeded the safety limit');
        }
        parts.push(Buffer.from(part));
      }
    try {
      return JSON.parse(Buffer.concat(parts).toString('utf8'));
    } catch {
      throw new Error('Backstage response was not JSON');
    }
  };
}
