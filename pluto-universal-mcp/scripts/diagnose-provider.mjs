/** Safe provider-only probe: synthetic prompt and tool, never contacts Backstage. */
import { formatProviderError } from '../src/provider-error.mjs';
import { DEFAULT_MODEL, DEFAULT_API_URL } from '../src/qwen-agent.mjs';

if (process.env.ALLOW_EXTERNAL_API !== '1') {
  console.error('Set ALLOW_EXTERNAL_API=1 for a PUBLIC, SYNTHETIC-only provider probe.');
  process.exitCode = 2;
} else {
  const key = process.env.OPENROUTER_API_KEY || process.env.QWEN_API_KEY;
  const model = process.env.QWEN_MODEL || DEFAULT_MODEL;
  const url = process.env.QWEN_API_URL || DEFAULT_API_URL;
  if (!key) {
    console.error('OPENROUTER_API_KEY is not set in this terminal.');
    process.exitCode = 2;
  } else {
    const endpoint = new URL(url);
    if (!(endpoint.protocol === 'https:' || (endpoint.protocol === 'http:' && ['localhost','127.0.0.1'].includes(endpoint.hostname)))) {
      console.error('Only HTTPS (or localhost HTTP) is supported.');
      process.exitCode = 2;
    } else {
      console.log(`Checking model: ${model}`);
      console.log(`Endpoint: ${endpoint.origin}${endpoint.pathname}`);
      console.log('This sends a synthetic hello message and a dummy tool definition. No Backstage data.');
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://localhost',
            'X-Title': 'Backstage MCP Read-Only Provider Diagnosis',
          },
          body: JSON.stringify({
            model,
            messages: [{role:'user', content:'Reply briefly with the word OK.'}],
            tools: [{type:'function', function:{name:'dummy_tool',description:'Synthetic connectivity test',parameters:{type:'object',properties:{},additionalProperties:false}}}],
            tool_choice: 'auto',
            max_tokens: 100,
          }),
          signal: AbortSignal.timeout(90000),
        });
        if (!response.ok) {
          console.error(await formatProviderError(response, key));
          process.exitCode = 1;
        } else {
          const data = await response.json();
          const valid = Boolean(data.choices?.[0]?.message);
          console.log(valid ? `PASS: Provider HTTP ${response.status}, chat completion returned.` : `FAIL: HTTP ${response.status} but no chat message returned.`);
          if (!valid) process.exitCode = 1;
        }
      } catch (error) {
        console.error(`Provider request failed: ${String(error.message).slice(0, 240)}`);
        process.exitCode = 1;
      }
    }
  }
}
