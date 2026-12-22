# Kubernetes staging deployment

This is a production-oriented **deployment example**, NOT a pre-approved production release. It requires review of the actual Pluto namespaces, TLS certificate SANs, ingress traffic, network policies and cluster DNS.

1. Build with Node 22 and a committed lockfile (`npm install --package-lock-only` once on a trusted registry, then `npm ci`, then rebuild and scan image). Mirror the Node base image and dependencies to Artifactory, pin the base image digest, sign and scan.
2. Replace `REPLACE_WITH_INTERNAL_REGISTRY` with an internal image location. Put the deployment in your namespace (`platform` in the example).
3. Provision a Kubernetes Secret `pluto-universal-mcp-server-tls` (`tls.crt`,`tls.key`) where certificate SANs cover `pluto-universal-mcp.platform.svc.cluster.local` and, if needed, short service names. Certificates must rotate. Do NOT include user or service bearer tokens.
4. Create ConfigMap `platform-root-ca` with `ca.crt` trusting the Backstage HTTPS server. Backstage itself must have valid HTTPS; local plaintext is not permitted in `MCP_DEPLOYMENT_MODE=production`.
5. Update deployment `BACKSTAGE_BASE_URL`, `MCP_ALLOWED_HOSTS`, pod labels, egress network policy and Service port based on the real environment. Ensure the Backstage Backend can reach MCP on HTTPS port 443; no public ingress should be installed.
6. `kubectl -n platform apply -k kubernetes/` after reviewing the manifests. Check `kubectl -n platform rollout status deployment/pluto-universal-mcp`.
7. Configure Backstage AI Backend `MCP_URL=https://pluto-universal-mcp.platform.svc.cluster.local/mcp` and CA trust. Never use external OpenRouter with non-demo templates.
8. Confirm no requests are accepted without an actual user bearer, and only allowed template refs can be discovered and described.

**Important:** The MCP endpoint uses the caller's existing Backstage user token. This is an internal Pluto-specific token delegation bridge, NOT a general-purpose public OAuth MCP resource server. The current approach requires an architecture review for token audience binding and native Backstage OBO behavior before production approval, even with TLS and NetworkPolicy. Do not expose to the internet.

For v0.8.0, do not deploy to production until user-token audience/delegation has been approved. Use these manifests only in an isolated staging namespace.

The new diagnostic tool defaults to Pluto-only evidence. Leave `MCP_DIAGNOSTICS_DEEP_READ=0` unless the per-request workflow API is independently authorized and checked with denied-user tests.
