export interface Config {
  aiChat?: {
    /** Optional future config; the model connection is still set through process env. */
    demoEnabled?: boolean;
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
