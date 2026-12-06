import http from 'http';
import { AddressInfo } from 'net';
import { exportJWK, exportSPKI, generateKeyPair, KeyLike, SignJWT } from 'jose';
import {
  AuthConfigError,
  AuthEnv,
  bearerFrom,
  createExternalVerifier,
  readAuthEnv,
} from './externalAuth';

let priv: KeyLike;
let pubPem: string;
let otherPriv: KeyLike;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256', { extractable: true });
  priv = pair.privateKey;
  pubPem = await exportSPKI(pair.publicKey);
  otherPriv = (await generateKeyPair('RS256')).privateKey;
});

function token(
  key: KeyLike | Uint8Array,
  {
    alg = 'RS256',
    exp = '5m',
    claims = {},
  }: {
    alg?: string;
    exp?: string | null;
    claims?: Record<string, unknown>;
  } = {},
) {
  let jwt = new SignJWT({ ...claims })
    .setProtectedHeader({ alg, kid: 'test-kid' })
    .setSubject('config-consumer')
    .setIssuedAt();
  if (exp) jwt = jwt.setExpirationTime(exp);
  return jwt.sign(key);
}

const env = (over: Partial<AuthEnv> = {}): AuthEnv => ({
  ...readAuthEnv({}),
  enabled: true,
  publicKeyPem: pubPem,
  ...over,
});

describe('readAuthEnv', () => {
  it('has config-api defaults', () => {
    expect(readAuthEnv({})).toEqual({
      enabled: false,
      oidcVerifySsl: true,
      oidcTimeoutS: 10,
      jwksCacheTtlS: 3600,
      algorithms: ['RS256'],
      headerName: 'Authorization',
    });
  });

  it('parses every knob', () => {
    expect(
      readAuthEnv({
        AUTH_ENABLED: 'True',
        AUTH_OIDC_ISSUER: 'https://sso/realms/p',
        AUTH_OIDC_VERIFY_SSL: 'false',
        AUTH_OIDC_TIMEOUT: '2.5',
        AUTH_JWKS_URL: 'https://sso/certs',
        AUTH_JWKS_CACHE_TTL: '60',
        AUTH_PUBLIC_KEY_PEM: 'pem',
        AUTH_PUBLIC_KEY_PATH: '/k.pem',
        AUTH_HS256_SECRET: 's',
        AUTH_AUDIENCE: 'config-api',
        AUTH_ISSUER: 'https://idp/',
        AUTH_ALGORITHMS: '["RS256","RS512"]',
        AUTH_HEADER_NAME: 'X-Auth-Token',
      }),
    ).toEqual({
      enabled: true,
      oidcIssuer: 'https://sso/realms/p',
      oidcVerifySsl: false,
      oidcTimeoutS: 2.5,
      jwksUrl: 'https://sso/certs',
      jwksCacheTtlS: 60,
      publicKeyPem: 'pem',
      publicKeyPath: '/k.pem',
      hs256Secret: 's',
      audience: 'config-api',
      issuer: 'https://idp/',
      algorithms: ['RS256', 'RS512'],
      headerName: 'X-Auth-Token',
    });
  });

  it('accepts a comma list of algorithms', () => {
    expect(readAuthEnv({ AUTH_ALGORITHMS: 'RS256, ES256' }).algorithms).toEqual(
      ['RS256', 'ES256'],
    );
  });
});

describe('bearerFrom', () => {
  it.each([
    ['Bearer abc', 'abc'],
    ['bearer abc', 'abc'],
    ['Bearer', undefined],
    ['Bearer  ', undefined],
    ['Basic abc', undefined],
    ['token-without-scheme', undefined],
    [undefined, undefined],
  ])('%p -> %p', (header, expected) => {
    expect(bearerFrom(header)).toBe(expected);
  });
});

describe('createExternalVerifier', () => {
  it('is undefined while auth is disabled', async () => {
    expect(
      await createExternalVerifier({ ...env(), enabled: false }),
    ).toBeUndefined();
  });

  it('fails fast with no verification material', async () => {
    await expect(
      createExternalVerifier(env({ publicKeyPem: undefined })),
    ).rejects.toThrow(AuthConfigError);
  });

  it('fails fast with more than one material', async () => {
    await expect(
      createExternalVerifier(env({ hs256Secret: 'x'.repeat(32) })),
    ).rejects.toThrow(AuthConfigError);
  });

  describe('public key mode', () => {
    it('accepts a valid token', async () => {
      const v = (await createExternalVerifier(env()))!;
      expect(await v.verify(await token(priv))).toEqual({
        ok: true,
        subject: 'config-consumer',
      });
      expect(v.headerName).toBe('Authorization');
    });

    it.each([
      ['garbage', async () => 'not-a-jwt', 'Invalid token'],
      ['untrusted key', async () => token(otherPriv), 'Invalid token'],
      ['expired', async () => token(priv, { exp: '-1m' }), 'Token has expired'],
      ['no exp', async () => token(priv, { exp: null }), 'Invalid token'],
    ])('rejects %s', async (_name, make, detail) => {
      const v = (await createExternalVerifier(env()))!;
      expect(await v.verify(await make())).toEqual({ ok: false, detail });
    });

    it('enforces the algorithm allowlist', async () => {
      const rs512 = await token(priv, { alg: 'RS512' });
      const strict = (await createExternalVerifier(env()))!;
      expect((await strict.verify(rs512)).ok).toBe(false);
      const lax = (await createExternalVerifier(
        env({ algorithms: ['RS256', 'RS512'] }),
      ))!;
      expect((await lax.verify(rs512)).ok).toBe(true);
    });

    it('enforces the audience when configured', async () => {
      const v = (await createExternalVerifier(
        env({ audience: 'infra-config-api' }),
      ))!;
      expect(
        (
          await v.verify(
            await token(priv, { claims: { aud: 'infra-config-api' } }),
          )
        ).ok,
      ).toBe(true);
      expect(
        await v.verify(await token(priv, { claims: { aud: 'someone-else' } })),
      ).toEqual({ ok: false, detail: 'Invalid token audience' });
    });

    it('enforces the issuer when configured', async () => {
      const v = (await createExternalVerifier(
        env({ issuer: 'https://idp.example.com/' }),
      ))!;
      expect(
        await v.verify(
          await token(priv, { claims: { iss: 'https://evil.example.com/' } }),
        ),
      ).toEqual({ ok: false, detail: 'Invalid token issuer' });
    });

    it('honours a custom header name', async () => {
      const v = (await createExternalVerifier(
        env({ headerName: 'X-Auth-Token' }),
      ))!;
      expect(v.headerName).toBe('X-Auth-Token');
    });
  });

  it('supports an HS256 shared secret', async () => {
    const secret = 'x'.repeat(32);
    const v = (await createExternalVerifier(
      env({
        publicKeyPem: undefined,
        hs256Secret: secret,
        algorithms: ['HS256'],
      }),
    ))!;
    const t = await token(new TextEncoder().encode(secret), { alg: 'HS256' });
    expect((await v.verify(t)).ok).toBe(true);
  });

  describe('OIDC discovery', () => {
    let server: http.Server;
    let base: string;
    let discoveryStatus = 200;
    let oidcPriv: KeyLike;

    beforeAll(async () => {
      const pair = await generateKeyPair('RS256');
      oidcPriv = pair.privateKey;
      const jwk = {
        ...(await exportJWK(pair.publicKey)),
        kid: 'test-kid',
        alg: 'RS256',
      };
      server = http.createServer((req, res) => {
        if (req.url === '/realms/p/.well-known/openid-configuration') {
          res.writeHead(discoveryStatus, {
            'content-type': 'application/json',
          });
          res.end(JSON.stringify({ jwks_uri: `${base}/certs` }));
        } else if (req.url === '/certs') {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ keys: [jwk] }));
        } else {
          res.writeHead(404).end();
        }
      });
      await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterAll(() => new Promise(r => server.close(r)));

    const oidc = () =>
      env({ publicKeyPem: undefined, oidcIssuer: `${base}/realms/p` });

    it('discovers the JWKS and enforces the issuer', async () => {
      discoveryStatus = 200;
      const v = (await createExternalVerifier(oidc()))!;
      const iss = `${base}/realms/p`;
      expect(
        (await v.verify(await token(oidcPriv, { claims: { iss } }))).ok,
      ).toBe(true);
      expect(
        await v.verify(
          await token(oidcPriv, { claims: { iss: 'https://evil/' } }),
        ),
      ).toEqual({ ok: false, detail: 'Invalid token issuer' });
    });

    it('lets an explicit JWKS URL skip discovery', async () => {
      discoveryStatus = 500;
      const v = (await createExternalVerifier(
        env({
          publicKeyPem: undefined,
          oidcIssuer: `${base}/realms/p`,
          jwksUrl: `${base}/certs`,
        }),
      ))!;
      const iss = `${base}/realms/p`;
      expect(
        (await v.verify(await token(oidcPriv, { claims: { iss } }))).ok,
      ).toBe(true);
    });

    it('fails fast when discovery fails', async () => {
      discoveryStatus = 404;
      await expect(createExternalVerifier(oidc())).rejects.toThrow(
        AuthConfigError,
      );
    });
  });
});
