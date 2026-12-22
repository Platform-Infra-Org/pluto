/** Small, dependency-free MCP HTTP JSON-RPC client for the local read-only server. */
export class McpHttpClient {
  constructor({ url = 'http://127.0.0.1:3100/mcp', capabilityForRequest, fetchImpl = fetch } = {}) {
    if (typeof capabilityForRequest !== 'function') throw new Error('A trusted Backstage user capability provider is required');
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid MCP_URL protocol');
    if (parsed.protocol === 'http:' && !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) {
      throw new Error('MCP_URL outside localhost must use HTTPS');
    }
    this.url = parsed.toString();
    this.capabilityForRequest = capabilityForRequest;
    this.fetchImpl = fetchImpl;
    this.seq = 0;
  }

  async rpc(method, params = {}) {
    const id = ++this.seq;
    const capability = await this.capabilityForRequest(method,params);
    if(typeof capability!=='string'||!capability) throw new Error('Missing signed user capability');
    const res = await this.fetchImpl(this.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${capability}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`MCP HTTP ${res.status} — check signed user capability and server URL`);
    const raw = await res.text();
    if (raw.length > 2_000_000) throw new Error('MCP response exceeded size limit');
    const candidates = [];
    if (res.headers.get('content-type')?.includes('text/event-stream') || raw.includes('data:')) {
      let parts = [];
      for (const line of raw.split(/\r?\n/)) {
        if (line.startsWith('data:')) parts.push(line.slice(5).trimStart());
        if (line === '' && parts.length) { candidates.push(parts.join('\n')); parts = []; }
      }
      if (parts.length) candidates.push(parts.join('\n'));
    } else candidates.push(raw);
    for (const json of candidates) {
      if (!json || json === '[DONE]') continue;
      const envelope = JSON.parse(json);
      if (envelope.id !== id) continue;
      if (envelope.error) throw new Error(`MCP JSON-RPC error: ${envelope.error.message || 'unknown'}`);
      if (!envelope.result) throw new Error('MCP returned no result');
      return envelope.result;
    }
    throw new Error('MCP JSON-RPC response missing matching request ID');
  }
  async listTools() {
    return (await this.rpc('tools/list', {})).tools ?? [];
  }
  async callTool(name, args) {
    const result = await this.rpc('tools/call', { name, arguments: args });
    if (result.isError) throw new Error(result.content?.find(x => x.type === 'text')?.text?.slice(0, 180) || 'MCP tool error');
    const data = result.content?.find(x => x.type === 'text')?.text;
    if (!data) throw new Error(`MCP tool ${name} returned no JSON text`);
    return JSON.parse(data);
  }
}
