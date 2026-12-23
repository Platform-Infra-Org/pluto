export interface Config {
  aiChat?: {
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
    /**
     * The model that checks each chat message is about the platform. Unset
     * fields are taken from `model`; its key is sent only to its own `url`.
     */
    topicModel?: {
      /** Full chat-completions URL. */
      url?: string;
      /** Model id the endpoint expects. */
      name?: string;
      /**
       * Bearer token for the endpoint, if it needs one.
       * @visibility secret
       */
      apiKey?: string;
    };
    /** Saved conversations (the chat's History tab). */
    history?: {
      /**
       * Days a conversation is kept after it was last used, then deleted.
       * Must be above 0. Defaults to 30.
       */
      retentionDays?: number;
      /**
       * Newest conversations kept per user; starting one more deletes that
       * user's oldest. With a fixed size cap per conversation (256 KB) this
       * bounds what one user can store. Defaults to 50.
       */
      maxConversationsPerUser?: number;
    };
    /** The chat's read-only tools (registered as Backstage actions). */
    tools?: {
      /**
       * Restricts the proxy paths a template's DynamicSelect may be resolved
       * through, e.g. `/demo-options/`. Each must start and end with `/`.
       * Unset: any path a template the user can see declares.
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
