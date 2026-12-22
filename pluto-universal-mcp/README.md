# Pluto Universal MCP v0.9.5 — dynamic Catalog defaults

**Status: engineering candidate / staging-ready after platform verification. NOT signed off for production.**

A standalone Streamable HTTP MCP bridge for Pluto with **only an existing user Backstage bearer per request**, read-only tools, scoped Catalog permission checks, live user-authorized Catalog policy, technical metrics, TLS serving, and Kubernetes deployment examples. No chats, sessions, AI audit, MCP shared tokens, or model keys are kept here.

## New in v0.9.2

Templates are discovered dynamically by default from the caller-visible Backstage Catalog on each call. New and removed templates appear on subsequent queries after Catalog ingestion, without restarting MCP or editing source. `discover_templates` accepts `query`, `maxResults` (1–100) and `offset` (0–2000); `nextOffset`, `matched`, `scanTruncated` and `scope` describe pagination and scope. Scans are bounded to 20 upstream pages. Each call forwards the current user's token; correct Backstage Catalog permission policy is required. Catalog visibility is not permission to execute a template.

Catalog is the only runtime template policy; no opt-in is required. Use only synthetic/non-sensitive templates with external models unless data exposure is approved. This release preserves the eleven read-only tools. Its companion Platform AI v2.4.2 supports generic drafts for supported fields. Catalog visibility does not authorize submission or data disclosure.

## Carried forward from v0.8.0

`diagnose_failed_request({requestId})` verifies the request belongs to the current user (via `mine=1`), then returns a sanitized diagnostic category, confidence, evidence, limitations and suggested next steps. It never returns raw errors, logs, params, credentials or unapproved resource metadata. Unknown failures are explicitly reported as unknown. By default it does **not** query Scaffolder or live Argo.

**Optional deeper read:** `MCP_DIAGNOSTICS_DEEP_READ=1` calls the protected Backstage `/api/platform-requests/requests/:id` and `/api/platform-requests/requests/:id/workflow` endpoints **only after verifying the request belongs to the user**, and emits only whitelisted phase/state fields. This opt-in is permitted **only after** the v1.4.1 object-level authorization patch is installed and verified. It is not a direct live Argo query. Default is `0`.

## Carried forward from v0.7.0

Six additional read-only tools: `list_my_requests`, `get_my_request_status`, `list_actionable_requests`, `list_visible_resources`, `list_my_resources`, `get_resource_summary`. They use the authenticated user bearer. Request lookups use **`GET /api/platform-requests/requests?mine=1`** and never the unsafe raw `/requests/:id` endpoint. Results omit raw params, secrets, workflow logs and error strings; `list_my_resources` correlates successful CREATE requests with currently visible Catalog resources. Team approval queue reads only the platform-provided authorized `scope=actionable`. The companion Pluto v1.4.1 hotfix plugs three missing per-request authorization checks in the existing platform-requests backend.

When ChatGPT-like AI runs on public OpenRouter, the companion backend recognizes a narrow set of self-service questions and answers through MCP **directly**, without forwarding the returned user data to the model. More general AI interpretation requires the eventual vetted internal provider. Generic drafts are supported by the companion plugin; the existing human submission path remains limited to the vetted demo template.

**Production blocker:** This deployment currently forwards a Backstage access token to MCP and then to Backstage. The MCP HTTP authorization specification requires audience-scoped tokens and prohibits token passthrough. This must be redesigned/approved for production (e.g. audience-scoped user token to MCP + delegated downstream Backstage credentials). No static shared token is required from the user's perspective.

## What shipped

- Eleven read-only tools: four template tools, six request/resource tools and one diagnosis tool.
- Every MCP POST requires the user's Backstage token and calls `GET /api/ai-chat/auth/validate-user` on the backend. User token is forwarded to Catalog/Scaffolder/approved Backstage proxy only, never to the LLM. 401/403 from Catalog never grant a schema.
- Catalog discovery uses the calling user's token and queries the caller-visible Catalog.
- No template feature flags. Old restrictive configurations fail closed on startup until the administrator reviews and removes the old policy. Catalog visibility does not authorize external disclosure.
- Sanitizes secret defaults/credential metadata in model-facing schemas, with size and nesting limits. Unsupported custom UI fields are identified, not fabricated.
- Production HTTPS listener, `Origin` and `Host` guard, fixed Content-Length with maximum request size, request quotas, concurrent request cap, bounded upstream responses, limited logs, readiness/liveness, optionally technical aggregate Prometheus metrics.
- Non-root, read-only-container Kubernetes sample, TLS Secret/CA bundle, ClusterIP only and ingress/egress NetworkPolicy sample.

## Developer installation (Mac)

This service lives in the Pluto repository under `pluto-universal-mcp/`.
Run the commands in that directory. It has a separate npm lockfile and Docker
image, with independent `mcp-vX.Y.Z` Git release tags and `X.Y.Z` image tags.
The canonical Kubernetes deployment is the optional `mcp` component of the
[Pluto Helm chart](../deploy/prod/helm/platform/README.md#optional-pluto-universal-mcp).
The standalone `kubernetes/` manifests are retained as staging examples.

```bash
npm ci
npm test
npm run check
npm start
```

Backstage Platform AI v2.4.2 should be configured with `MCP_URL=http://127.0.0.1:3100/mcp`. No feature switches are required. No `QWEN_*` keys are needed by MCP itself (only by Backstage AI Backend).

With MCP running, in another terminal:

```bash
npm run smoke:health
npm run smoke:guard
```

## Production candidate configuration

- `MCP_DEPLOYMENT_MODE=production`: HTTPS server, `TLS_CERT_FILE` and `TLS_KEY_FILE` required, HTTPS `BACKSTAGE_BASE_URL` mandatory.
- `MCP_ALLOWED_HOSTS`: exact host headers; configure Service DNS, no wildcards.
- No mode export required. Legacy `MCP_DATA_MODE=catalog` is accepted for compatibility.
- `BACKSTAGE_PROXY_ALLOWLIST=/demo-options/,/approved-options/`: known prefixes only, only proxy paths present in live Scaffolder schema are used.
- `MCP_REQUESTS_PER_MINUTE` default 120, `MCP_MAX_INFLIGHT` default 32, `MCP_MAX_REQUEST_BYTES` default 131072; limits are per-replica, add a gateway quota if cluster-global limits are necessary.
- `MCP_ENABLE_METRICS=0` default, opt-in `/metrics` exposes aggregate counts only; permit scraping from trusted Prometheus pods via NetworkPolicy.

## Upgrade scope / compatibility

MCP v0.9 keeps **the original four tool names and argument types** used by Backstage v1.3.2. It does not change Pluto's UI or Backend files. Generic drafts in the companion Platform AI v2.4.2 use live user-scoped schemas. The actual submission route remains limited to the vetted Demo Resource template.

This package is an engineering candidate because dependency install, real MCP SDK protocol, Backstage's token audience behavior, production TLS/CA, and Kubernetes rollout are not verifiable in this offline environment. In addition, current MCP OAuth security guidance expects audience-scoped tokens and warns about token passthrough. The current direct user-token bridge may be acceptable only after an internal risk review and a restricted trusted network; do not expose it publicly.

**No internal Qwen integration in this release** per project plan. Do not send confidential template data through public model providers.

## New local smoke tests from Pluto chat

After upgrading the companion backend hotfix, send:

- `מה מצב הבקשות שלי`
- `האם בקשה 123 הסתיימה בהצלחה?`
- `אילו ריסורסים יצרתי?`
- `אילו משאבים קיימים לי?`
- `מה אני צריך לאשר?`

These deterministic queries **do not go through OpenRouter**. They use the matching read-only MCP tool and answer without storing chat history. Other requests can use the generic draft flow of the companion plugin.

## Release gate (not yet passed)

- Supply a reviewed, audience-correct delegated user authentication design. Token passthrough is not production-compliant under MCP HTTP authorization.
- Verify the checked-in `package-lock.json` against your internal dependency registry, then scan and approve the image.
- Run real MCP SDK protocol integration, `corepack yarn tsc` on Pluto, denied-user matrix, and a real Backstage/Argo/Kubernetes dry-run.
- Verify network and TLS policies against your namespace and trusted CA; image digest pinning and private registry.
- Validate supported generic drafting, keep generic submission out of scope and approve confidential data only for an approved model provider. The MCP cannot authorize arbitrary template execution by itself.

## v0.8.0 quick verification

After upgrading the MCP first and applying the **separate** Platform AI v1.5.0 UI patch, ask `למה בקשה 6 נכשלה?` (replace `6` with one of **your** failed request IDs), then validate the returned evidence is consistent with Pluto. Try an unknown ID and another user's ID: neither may reveal any request details. No new write operations are present.

### 0.9.3 resource/admin additions
`list_visible_requests` and `get_visible_request_status` query the default Pluto collection under the authenticated user token; Pluto scopes it to own/team/all for actual admins. Explicit admin scope and `get_admin_overview` require success from the actual admin-only `GET /api/platform-requests/cleanup/status` on each invocation. `get_maintenance_status` is authenticated read-only. Resource search can be paged and constrained to actual identity groups; resource summaries can link retained successful CREATE requests by exact resultRef only. No new environment variables or mutation tools. Raw cleanup entries, registry error strings, request params, logs, or credentials are not returned.

### 0.9.4 platform intelligence
New read tools: `list_quota_projects`, `get_quota_summary`, `list_catalog_identities`, `get_my_access`, `get_team_overview`. All use the validated Backstage user bearer, fixed GET routes, and the upstream authorization decision. Global quotas are stored rows only; usage freshness is unknown globally, and absent usage is not zero. No live infrastructure or log access, mutation, new credentials, or feature flags. See the bundle's README-HE for full deployment instructions.

### 0.9.5 action-intelligence companion
The MCP continues to expose read-only tools. Workflow gate summaries include a local display name and ordinal; the model receives ordinal and required-field counts, not raw node IDs/parameters. Actions are prepared and confirmed in the Backstage plugin using the signed-in user, not via MCP mutation tools. See the bundle README-HE for authorization matrix, confirmation and operational limitations.
