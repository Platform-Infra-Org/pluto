import { isOAuthMetadata } from './McpConnectCard';

describe('isOAuthMetadata', () => {
  it('is on for protected-resource metadata naming a server', () => {
    expect(
      isOAuthMetadata({
        resource: 'http://localhost:7007/api/mcp-actions/v1',
        authorization_servers: ['http://localhost:7007/api/auth'],
      }),
    ).toBe(true);
  });

  it('is off for anything else, which is what sign-in off serves', () => {
    expect(isOAuthMetadata(null)).toBe(false);
    expect(isOAuthMetadata({})).toBe(false);
    expect(isOAuthMetadata({ authorization_servers: [] })).toBe(false);
    expect(isOAuthMetadata('<!doctype html>')).toBe(false);
  });
});
