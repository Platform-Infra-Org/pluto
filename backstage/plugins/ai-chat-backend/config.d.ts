export interface Config {
  aiChat?: {
    /** Optional future config. */
    demoEnabled?: boolean;
    /**
     * The chat's model: any OpenAI-compatible chat-completions endpoint
     * (Cloudflare Workers AI, OpenRouter, vLLM, Ollama...). The chat stays off
     * unless both `url` and `name` are set.
     */
    model?: {
      /** Full chat-completions URL, e.g. https://.../v1/chat/completions */
      url?: string;
      /** Model id the endpoint expects, e.g. @cf/qwen/qwen3.8-27b */
      name?: string;
      /**
       * Bearer token for the endpoint, if it needs one.
       * @visibility secret
       */
      apiKey?: string;
    };
    /** The chat's read-only tools (registered as Backstage actions). */
    tools?: {
      /**
       * Proxy path prefixes a template's DynamicSelect may be resolved through,
       * e.g. `/demo-options/`. Each must start and end with `/`.
       * Defaults to `['/demo-options/']`.
       */
      proxyAllowlist?: string[];
      /**
       * Let `diagnose_failed_request` read the request and workflow endpoints
       * after confirming the request is the caller's own. Defaults to false.
       */
      diagnosticsDeepRead?: boolean;
    };
  };
}
