# platform

Helm chart for the internal developer platform.

Deploys the portal and optionally Pluto Universal MCP. Postgres, the directory (AD), SSO and Bitbucket Data
Center are yours; the chart references them and never creates them.

```bash
helm upgrade --install platform deploy/prod/helm/platform \
  --namespace platform --create-namespace \
  -f my-values.yaml
```

Full guide, including the credential keys and the two production traps:
**docs/how-to/deploy-with-helm.md**.

## Quick reference

| Value | Meaning |
|---|---|
| `image.repository` / `image.tag` | defaults to the chart's appVersion |
| `secrets.existingSecret` | Secret holding every credential |
| `secrets.externalSecrets.enabled` | render an ExternalSecret to fill it |
| `postgres.*` | external database (no password here — it comes from the Secret) |
| `oidc.*` / `ldap.*` / `bitbucket.*` | SSO, directory, Git |
| `argo.*` | workflow engine; `proxyPath` keeps the token server-side |
| `mcp.*` | optional private HTTPS MCP deployment (disabled by default) |
| `platform.*` | RBAC groups, per-request secrets, retention, home page |
| `extraAppConfig` | merged over the generated config, last-wins |

Rendered config is a ConfigMap; the Deployment restarts on its checksum, so a
config-only `helm upgrade` actually rolls the pods.

## Optional Pluto Universal MCP

Use a Pluto image containing the AI chat backend and publish the separately built
`pluto-universal-mcp` image to your internal registry. The chart deploys MCP as
its own Deployment and ClusterIP Service. Both pods use the specified CA bundle.

Example override for a release named `platform` in namespace `platform`:

```yaml
mcp:
  enabled: true
  replicaCount: 2
  image:
    repository: registry.example.internal/pluto-universal-mcp
    tag: "0.9.5"
  backstageUrl: https://platform.example.com
  tlsSecret: pluto-mcp-tls
  caConfigMap: platform-internal-ca
  # Example if the HTTPS route is through the ingress-nginx namespace.
  # Adjust peers and destination port for the actual cluster routing.
  backstageEgress:
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: ingress-nginx
      ports:
        - protocol: TCP
          port: 443
extraEnv:
  - name: QWEN_API_URL
    value: https://approved-inference.example.internal/v1/chat/completions
  - name: QWEN_MODEL
    value: approved-model
  - name: QWEN_API_KEY
    valueFrom:
      secretKeyRef:
        name: pluto-inference
        key: api-key
```

Provide an existing TLS Secret (`tls.crt`, `tls.key`) with a certificate for the
generated service name, in this example
`platform-platform-pluto-universal-mcp.platform.svc.cluster.local`. Change
`mcp.clusterDomain` if necessary. The CA ConfigMap must contain `ca.crt` trusting
both MCP's certificate and the Backstage HTTPS origin, plus any other private CAs
Pluto needs. The chart sets Pluto's `MCP_URL` and `NODE_EXTRA_CA_CERTS`; remove
those two entries from `extraEnv` when enabling it. The MCP container only receives
the caller's user token at request time. It has no model key or service token.

Backstage's ordinary Service is HTTP; `mcp.backstageUrl` must instead point to
a reachable HTTPS endpoint with a trusted certificate. The NetworkPolicy allows
incoming requests from this release's Pluto pods, DNS for `kube-dns`, and the
explicit upstream egress rules. Check your CNI enforces NetworkPolicy, and adapt
DNS/upstream routing where cluster conventions differ. For OpenShift, set
`mcp.podSecurityContext.runAsUser` and `fsGroup` to null if required by your SCC.

MCP handles each request independently, so `mcp.replicaCount` can be increased
without sticky sessions. The chart prefers distinct nodes and creates a PDB
for multiple replicas. Rate and concurrency limits are per pod; use a shared
gateway for deployment-wide throttling. Health probes are process readiness only.

**Production gate:** the current MCP bridge forwards the caller's Backstage
bearer. Its audience-scoped token delegation design still needs security review
before production approval. Use this chart in staging first and verify real user
access, TLS and cross-pod requests. No public MCP ingress is installed.
