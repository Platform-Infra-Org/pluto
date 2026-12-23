# How-to: prepare for production

This repo boots the whole platform — Backstage, Keycloak, OpenLDAP, Gitea,
Argo-on-kind, Postgres — on one machine with **throwaway dev credentials**, by
design, so it runs out of the box. Going to production is a configuration and
infrastructure exercise, not a code rewrite: the plugin code is already
production-shaped.

Production loads `app-config.yaml` **and** `app-config.production.yaml` on top,
so anything you set in the production file wins.

## 1. Externalise every secret

The base config carries inline dev secrets on purpose. Move each to an
`${ENV_VAR}` reference in `app-config.production.yaml` and inject it from your
secret manager.

| Config key | Dev value | Production |
|---|---|---|
| `backend.auth.externalAccess[].options.token` | generated into `app-config.local.yaml` (gitignored) | absent entirely, or a strong `${…}` — it is a static bearer token |
| `auth.session.secret` | generated into `app-config.local.yaml` (gitignored) | `${AUTH_SESSION_SECRET}` |
| `auth.providers.oidc.*.clientSecret` | `backstage-dev-secret` | `${OIDC_CLIENT_SECRET}` |
| `backend.database.connection.password` | `backstage` | `${POSTGRES_PASSWORD}` (already done in the production file) |
| `catalog.providers.ldapOrg.default.bind.secret` | `admin` | `${LDAP_BIND_SECRET}` |
| `platform.secrets.encryptionKey` | unset (dev sets a throwaway locally) | `${PLATFORM_SECRET_KEY}` — see [secret lifecycle](../explanation/secrets-lifecycle.md) |
| `proxy.endpoints./demo-options.headers.Authorization` | `Bearer dev-smoke-token…` | the upstream API's real key |

## 2. Auth

- **Remove the `guest` provider — with `null`, not by omission.**

  ```yaml
  auth:
    providers:
      guest: null
  ```

  Backstage **merges** config objects across files: a production file that
  simply leaves `guest` out inherits it from `app-config.yaml`, and the guest
  provider is an auth bypass. Only `null` removes a key.

  Verified against `@backstage/config`: with the key omitted,
  `auth.providers` reports `["oidc","guest"]` and guest is readable; with
  `guest: null` it reports `["oidc"]`.
- Set `auth.environment: production` and add a `production:` block under the
  `oidc` provider — the demo only defines `development:`.
- Leave `backend.auth.dangerouslyDisableDefaultAuthPolicy` **unset**.
- Configure the OIDC client to return the claim selected in
  `oidc.signInMapping` as a string in UserInfo. The chart defaults to
  matching the directory-managed `sAMAccountName` to the catalog user name. See
  [Identity and LDAP](../explanation/identity-and-ldap.md).

## 3. Replace the local demo services

- **Git.** Dev uses Gitea on `localhost:3001`; production uses Bitbucket Data
  Center, already wired in `app-config.production.yaml` via
  `integrations.bitbucketServer` and the `catalog.locations` entries. That covers
  **reads**. The **write** path is the `git-ops` Argo workflow — point its
  `repoUrl` parameter at the real repo and give `creds` an account with push
  access.
- **`host.docker.internal`** in `git-ops.yaml` is a Docker-Desktop shim for
  reaching Gitea on the host. In a real cluster, use the VCS's real URL.
- **Identity.** Local Keycloak + OpenLDAP → your IdP and directory. The
  federation and `catalog.providers.ldapOrg` config carry over; repoint
  `target`/`connectionUrl`, use LDAPS, and a real bind secret. If your catalog
  ingests into a namespace other than `default`, set `platform.catalog.namespace`
  to match — resource links and requester notifications are built from it.
- **Argo.** kind plus a plain-HTTP port-forward on `:2746` → a real Argo
  Workflows cluster. Set `platform.argo.proxyPath` to a `proxy.endpoints` entry
  that targets the real argo-server and injects the token or mTLS **server-side**;
  the client then routes everything through the proxy. Leave `proxyPath` unset
  only for a dev argo-server running `--auth-mode=server --secure=false`.
- **TLS everywhere**, and real `app.baseUrl` / `backend.baseUrl` values instead
  of `localhost:7007`.
- **Grafana**, if the dashboard mounts are used: unset by default, so nothing
  to do unless you want them. See
  [Embed a Grafana dashboard](embed-a-grafana-dashboard.md) for
  `platform.grafana`, the matching `backend.csp.frame-src` entry, Grafana's own
  `allow_embedding`, and the authentication trade-offs.
- **S3 uploads**, if any template uses `ui:field: PlatformFile`: unset by
  default, so nothing to do unless a template needs it — `POST
  /uploads/presign` 501s until `platform.uploads` is set. See
  [Author a template](author-a-template.md#file-uploads) for
  `platform.uploads` and the bucket-side CORS, CSP `connect-src` and
  lifecycle-rule requirements.

## 4. Hardening

- Scope `backend.reading.allow` to the real hosts (production already points it
  at the Bitbucket host).
- Give the backend's Kubernetes service account only `create` and `delete` on
  Secrets in the workflow namespace — it never reads them back.
- Drop or rotate the static `externalAccess` token; it exists for seed scripts
  and smoke tests.

## 5. Config API (replacing config-api)

Pluto serves `/api/config` itself; nothing ships config-api's data or its
Swagger entry to production by default.

- **Data, once.** Export config-api's two Mongo collections, mount them, set
  `platform.config.importDir` (Helm: `extraVolumes`/`extraVolumeMounts` plus
  `extraAppConfig`). Pluto imports on start while its tables are empty; then
  remove the mount and the key. Steps: **[Migrate from
  config-api](migrate-from-config-api.md)**.
- **Projects.** Every `project` a caller sends must be a catalog group in the
  `default` namespace (from LDAP). Compare config-api's `project_registry`
  with `GET /api/config/projects` before switching callers.
- **Callers' tokens.** To keep existing SSO tokens working, pass config-api's
  `AUTH_*` variables through Helm `extraEnv` (secrets via `secretKeyRef`).
  Unlike config-api, pluto never serves anonymously — callers without SSO
  need a `backend.auth.externalAccess` token. Such a token can read every
  project's quotas but never write them: `PUT /quotas` is refused (403) for
  every service except the requests plugin, so quota changes go through an
  admin or an approved `change-quota` request.
- **Swagger.** Copy `backstage/plugins/platform-config-backend/catalog-info.yaml`
  into the catalog repo, list it in that repo's Location, and add `API` to the
  catalog location's `rules` (in `app-config.production.yaml` and the Helm
  `configmap-app-config.yaml`). The dev-only `file` location in
  `app-config.yaml` does not apply.
- **Quotas.** Applies only with `platform.quota.enabled: true` (off by
  default). Copy `deploy/dev/seed/software-templates/templates/change-quota/`
  into the production templates repo and list it in that repo's Location (the
  Quota page's "Request a change" button links to it by that name). Leave
  `platform.config.quotaUsage.source` unset until the clouds-team usage sync
  exists; usage then shows as unknown. The `fake` source is dev-only.
- **Database.** Nothing to do beyond what the other plugins need: the plugin's
  tables (`config_nodes`, `config_naming`) live in its own database, created
  the same way as the others'.
- **Cut-over.** Change each caller's base URL from `…/api/v1/infra` to
  `https://<pluto>/api/config`, then retire config-api and Mongo.

## What already needs no change

The plugin suite itself, per-team RBAC driven by LDAP groups, the
request/approval state machine, completion-gated Argo tracking, notifications,
the workflow-owns-Git model, and the config-driven admin/auditor groups, home
page and `argoSubmit` / `resource-data` conventions.

## Pre-flight checklist

- [ ] Every secret in `app-config.production.yaml` as `${ENV}`; nothing sensitive in `app-config.yaml`
- [ ] `guest` provider removed; `auth.environment: production`; OIDC `production` block present
- [ ] Bitbucket reads configured; `git-ops` `repoUrl` + `creds` point at the real repo
- [ ] `host.docker.internal` replaced
- [ ] IdP, LDAPS and Argo (TLS + auth) endpoints real; `platform.argo.proxyPath` set
- [ ] TLS and real base URLs; `backend.reading.allow` scoped
- [ ] `platform.secrets.encryptionKey` set from the secret manager
- [ ] If embedding Grafana: `platform.grafana` set, `backend.csp.frame-src`
      widened to match, and Grafana's own `allow_embedding = true`
- [ ] If any template uses `PlatformFile`: `platform.uploads` set, and the
      bucket's CORS, `backend.csp.connect-src` and lifecycle rule configured
- [ ] A retention policy decided: either `platform.requests.retention.enabled`
      with windows that suit your compliance position, or a deliberate choice to
      keep every request forever
- [ ] Config API: data imported (then `importDir` removed), projects match catalog groups, `AUTH_*` set if callers use SSO, `config-api` API entity registered and `API` allowed on the catalog location
- [ ] `yarn tsc`, `yarn lint:all` and `yarn test` green
- [ ] Smoke: LDAP login, request → approve → workflow, edit, delete, Resource Data tab
