/** Strict start-up configuration; no secrets/tokens managed by the MCP process. */
import { backstageOrigin } from './auth-guard.mjs';
import { createTemplatePolicy } from './template-policy.mjs';
const loopback = new Set(['127.0.0.1', 'localhost', '::1']);
function positiveInt(env, key, defaultValue, max) {
  const value = Number(env[key] ?? defaultValue);
  if (!Number.isSafeInteger(value) || value < 1 || value > max) throw new Error(`Invalid ${key}`);
  return value;
}
export function readRuntimeConfig(env = process.env) {
  for (const key of ['BACKSTAGE_TOKEN', 'MCP_AUTH_TOKEN', 'MCP_SCOPE_SECRET']) {
    if (env[key]) throw new Error(`${key} is forbidden; forward the actual Backstage user token`);
  }
  const mode = env.MCP_DEPLOYMENT_MODE ?? 'local';
  if (!['local', 'production'].includes(mode)) throw new Error('MCP_DEPLOYMENT_MODE must be local or production');
  const port = positiveInt(env, 'PORT', mode === 'production' ? 3443 : 3100, 65535);
  const host = env.HOST || (mode === 'production' ? '0.0.0.0' : '127.0.0.1');
  if (mode === 'local' && !loopback.has(host)) throw new Error('Local MCP must bind to loopback');
  if (mode === 'production' && (!env.TLS_CERT_FILE || !env.TLS_KEY_FILE)) {
    throw new Error('Production MCP requires TLS_CERT_FILE and TLS_KEY_FILE');
  }
  const baseUrl = backstageOrigin(env.BACKSTAGE_BASE_URL || 'http://127.0.0.1:7007');
  if (mode === 'production' && !baseUrl.startsWith('https://')) {
    throw new Error('Production Backstage API must use HTTPS');
  }
  const defaultHosts = mode === 'local' ? [`127.0.0.1:${port}`, `localhost:${port}`] : [];
  const allowedHosts = env.MCP_ALLOWED_HOSTS ? env.MCP_ALLOWED_HOSTS.split(',').map(s=>s.trim().toLowerCase()) : defaultHosts;
  if (!allowedHosts.length || allowedHosts.some(s=>!s || s.includes('/') || s.includes('*') || s.length > 255)) {
    throw new Error('MCP_ALLOWED_HOSTS must explicitly list trusted Host headers');
  }
  // An old explicitly restrictive deployment must not silently gain access during migration.
  // The previous Catalog setting is harmless; no variable is needed for normal startup.
  if ((env.MCP_DATA_MODE && env.MCP_DATA_MODE !== 'catalog') ||
      env.MCP_APPROVED_TEMPLATES || env.MCP_ENABLE_APPROVED_TEMPLATES === '1') {
    throw new Error('Legacy restrictive template policy detected. Review the deployment data policy before removing MCP_DATA_MODE/MCP_APPROVED_TEMPLATES/MCP_ENABLE_APPROVED_TEMPLATES. Catalog is now the default.');
  }
  const templatePolicy = createTemplatePolicy();
  const proxyPrefixes = (env.BACKSTAGE_PROXY_ALLOWLIST || '/demo-options/').split(',').map(s=>s.trim());
  if (!proxyPrefixes.length || proxyPrefixes.some(p=>!/^\/[a-zA-Z0-9/_-]+\/$/.test(p)||p.includes('..'))) {
    throw new Error('Invalid BACKSTAGE_PROXY_ALLOWLIST');
  }
  return Object.freeze({
    mode,host,port,baseUrl,allowedHosts:Object.freeze(allowedHosts),
    tlsCertFile:env.TLS_CERT_FILE,tlsKeyFile:env.TLS_KEY_FILE,
    templatePolicy,proxyPrefixes:Object.freeze(proxyPrefixes),
    maxRequestBytes:positiveInt(env,'MCP_MAX_REQUEST_BYTES',131072,1048576),
    maxInflight:positiveInt(env,'MCP_MAX_INFLIGHT',32,1024),
    rateLimit:positiveInt(env,'MCP_REQUESTS_PER_MINUTE',120,5000),
    metricsEnabled:env.MCP_ENABLE_METRICS==='1',
  });
}
