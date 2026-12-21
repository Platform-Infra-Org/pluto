import fs from 'fs';
import http from 'http';
import https from 'https';
import {
  createRemoteJWKSet,
  errors,
  importSPKI,
  JWTVerifyGetKey,
  jwtVerify,
  KeyLike,
} from 'jose';

/**
 * config-api's inbound JWT auth, read from the same env variables.
 *
 * Pluto users and Backstage service tokens never come through here — this is
 * only for callers presenting an SSO/OIDC token (Argo, other APIs).
 */
export type AuthEnv = {
  enabled: boolean;
  oidcIssuer?: string;
  oidcVerifySsl: boolean;
  oidcTimeoutS: number;
  jwksUrl?: string;
  jwksCacheTtlS: number;
  publicKeyPem?: string;
  publicKeyPath?: string;
  hs256Secret?: string;
  audience?: string;
  issuer?: string;
  algorithms: string[];
  headerName: string;
};

export class AuthConfigError extends Error {
  name = 'AuthConfigError';
}

export type VerifyResult =
  | { ok: true; subject: string }
  | {
      ok: false;
      detail:
        | 'Invalid token'
        | 'Token has expired'
        | 'Invalid token audience'
        | 'Invalid token issuer';
    };

export type ExternalVerifier = {
  headerName: string;
  verify(token: string): Promise<VerifyResult>;
};

const bool = (v: string | undefined, fallback: boolean) =>
  v === undefined ? fallback : ['true', '1', 'yes'].includes(v.toLowerCase());
const num = (v: string | undefined, fallback: number) =>
  v === undefined || v === '' ? fallback : Number(v);

function list(v: string | undefined): string[] {
  if (!v) return ['RS256'];
  try {
    const parsed = JSON.parse(v);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // not JSON — a comma list
  }
  return v
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

export function readAuthEnv(env: NodeJS.ProcessEnv): AuthEnv {
  const opt = (name: string) => env[name] || undefined;
  const result: AuthEnv = {
    enabled: bool(env.AUTH_ENABLED, false),
    oidcIssuer: opt('AUTH_OIDC_ISSUER'),
    oidcVerifySsl: bool(env.AUTH_OIDC_VERIFY_SSL, true),
    oidcTimeoutS: num(env.AUTH_OIDC_TIMEOUT, 10),
    jwksUrl: opt('AUTH_JWKS_URL'),
    jwksCacheTtlS: num(env.AUTH_JWKS_CACHE_TTL, 3600),
    publicKeyPem: opt('AUTH_PUBLIC_KEY_PEM'),
    publicKeyPath: opt('AUTH_PUBLIC_KEY_PATH'),
    hs256Secret: opt('AUTH_HS256_SECRET'),
    audience: opt('AUTH_AUDIENCE'),
    issuer: opt('AUTH_ISSUER'),
    algorithms: list(env.AUTH_ALGORITHMS),
    headerName: env.AUTH_HEADER_NAME || 'Authorization',
  };
  // Drop unset optionals so the shape is exactly what was configured.
  return Object.fromEntries(
    Object.entries(result).filter(([, v]) => v !== undefined),
  ) as AuthEnv;
}

/** `Bearer <token>` → token; anything else → undefined. */
export function bearerFrom(header: string | undefined): string | undefined {
  const match = /^bearer\s+(\S+)\s*$/i.exec(header ?? '');
  return match?.[1];
}

function getJson(
  url: string,
  { insecure, timeoutMs }: { insecure: boolean; timeoutMs: number },
): Promise<any> {
  const lib = url.startsWith('https:') ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.get(
      url,
      {
        timeout: timeoutMs,
        rejectUnauthorized: !insecure,
      } as https.RequestOptions,
      res => {
        let body = '';
        res.on('data', chunk => (body += chunk));
        res.on('end', () => {
          if (res.statusCode !== 200) {
            reject(new Error(`HTTP ${res.statusCode}`));
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
  });
}

/**
 * The verifier, or undefined while `AUTH_ENABLED` is off. As in config-api,
 * exactly one verification material must be configured (an OIDC issuer
 * and/or JWKS URL, a public key, or an HS256 secret), and a broken setup —
 * none, several, or a failed discovery — throws at startup.
 */
export async function createExternalVerifier(
  env: AuthEnv,
): Promise<ExternalVerifier | undefined> {
  if (!env.enabled) return undefined;

  const materials = [
    env.oidcIssuer || env.jwksUrl ? 'jwks' : undefined,
    env.publicKeyPem || env.publicKeyPath ? 'public key' : undefined,
    env.hs256Secret ? 'hs256' : undefined,
  ].filter(Boolean);
  if (materials.length !== 1) {
    throw new AuthConfigError(
      materials.length
        ? `AUTH_ENABLED=true with more than one verification material (${materials.join(
            ', ',
          )}); configure exactly one`
        : 'AUTH_ENABLED=true but no verification material: set AUTH_OIDC_ISSUER, AUTH_JWKS_URL, AUTH_PUBLIC_KEY_PEM/AUTH_PUBLIC_KEY_PATH or AUTH_HS256_SECRET',
    );
  }

  const timeoutMs = env.oidcTimeoutS * 1000;
  let key: KeyLike | Uint8Array | JWTVerifyGetKey;
  if (env.oidcIssuer || env.jwksUrl) {
    let jwksUri = env.jwksUrl;
    if (!jwksUri) {
      const discoveryUrl = `${env.oidcIssuer!.replace(
        /\/$/,
        '',
      )}/.well-known/openid-configuration`;
      try {
        const doc = await getJson(discoveryUrl, {
          insecure: !env.oidcVerifySsl,
          timeoutMs,
        });
        jwksUri = doc?.jwks_uri;
      } catch (e) {
        throw new AuthConfigError(
          `OIDC discovery failed at ${discoveryUrl}: ${e}`,
        );
      }
      if (!jwksUri) {
        throw new AuthConfigError(
          `OIDC discovery at ${discoveryUrl} has no jwks_uri`,
        );
      }
    }
    key = createRemoteJWKSet(new URL(jwksUri), {
      cacheMaxAge: env.jwksCacheTtlS * 1000,
      timeoutDuration: timeoutMs,
      agent: jwksUri.startsWith('https:')
        ? new https.Agent({ rejectUnauthorized: env.oidcVerifySsl })
        : undefined,
    });
  } else if (env.hs256Secret) {
    key = new TextEncoder().encode(env.hs256Secret);
  } else {
    const pem = (
      env.publicKeyPem ?? fs.readFileSync(env.publicKeyPath!, 'utf8')
    ).replace(/\\n/g, '\n');
    try {
      key = await importSPKI(pem, env.algorithms[0] ?? 'RS256');
    } catch (e) {
      throw new AuthConfigError(
        `AUTH_PUBLIC_KEY is not a valid public key: ${e}`,
      );
    }
  }

  const issuer = env.oidcIssuer ?? env.issuer;
  return {
    headerName: env.headerName,
    async verify(token) {
      try {
        const { payload } = await jwtVerify(token, key as any, {
          algorithms: env.algorithms,
          audience: env.audience,
          issuer,
          requiredClaims: ['exp'],
        });
        return { ok: true, subject: String(payload.sub ?? '') };
      } catch (e) {
        if (e instanceof errors.JWTExpired) {
          return { ok: false, detail: 'Token has expired' };
        }
        if (e instanceof errors.JWTClaimValidationFailed) {
          if (e.claim === 'aud')
            return { ok: false, detail: 'Invalid token audience' };
          if (e.claim === 'iss')
            return { ok: false, detail: 'Invalid token issuer' };
        }
        return { ok: false, detail: 'Invalid token' };
      }
    },
  };
}
