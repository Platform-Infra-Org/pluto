/**
 * Test-only fake Transport: answers by URL path via a handler. A handler that
 * returns `status(n)` makes the call fail with the same message the real
 * transport (./transport.ts) raises for that HTTP status, so callers that
 * classify 401/403/404 errors are exercised as in production.
 */
import type { Transport } from './backstageClient';

class HttpStatus {
  constructor(readonly code: number) {}
}

export const status = (code: number) => new HttpStatus(code);

export function fakeTransport(
  handler: (url: URL) => unknown | Promise<unknown>,
): Transport {
  return async (path, searchParams) => {
    const url = new URL(path, 'http://backstage.test');
    if (searchParams)
      for (const [key, value] of Object.entries(searchParams))
        if (value !== undefined && value !== null)
          url.searchParams.set(key, String(value));
    const result = await handler(url);
    if (result instanceof HttpStatus) {
      if (result.code === 401 || result.code === 403)
        throw new Error(
          `Backstage returned ${result.code}. Check the authenticated user's token/permissions; do not use an admin bypass.`,
        );
      throw new Error(`Backstage GET ${path} returned HTTP ${result.code}`);
    }
    return result;
  };
}
