/** Show only a short provider-supplied error code/message, never entire API responses. */
export async function formatProviderError(response, apiKey = '') {
  const status = Number(response.status);
  const hint = status === 401 ? 'invalid or expired API key'
    : status === 402 ? 'insufficient credits'
    : status === 404 ? 'model or matching provider endpoint unavailable'
    : status === 429 ? 'rate limit or free-tier quota'
    : 'provider rejected the request';
  let providerMessage = '';
  let code = '';
  try {
    const raw = await response.text();
    // Only parse JSON error objects. Never echo arbitrary HTML, prompts or headers.
    const data = JSON.parse(raw);
    const err = data?.error;
    if (typeof err?.message === 'string') providerMessage = err.message;
    if (['string','number'].includes(typeof err?.code)) code = String(err.code);
  } catch { /* Keep a safe fallback when the provider sends non-JSON. */ }
  const redact = value => String(value)
    .replaceAll(apiKey || '\u0000', '[REDACTED]')
    .replace(/sk-(?:or-v1-)?[A-Za-z0-9_-]{12,}/g, '[REDACTED]')
    .replace(/[\x00-\x1f\x7f]+/g, ' ')
    .slice(0, 440);
  const detail = providerMessage ? `: ${redact(providerMessage)}` : '';
  return `Qwen API HTTP ${status} (${hint})${code ? ` [code ${redact(code)}]` : ''}${detail}`;
}
