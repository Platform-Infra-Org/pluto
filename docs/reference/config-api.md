# Reference: config API (`/api/config`)

Infrastructure coordinates (`space → network → region → island → environment`,
plus `project`), the config that cascades down them, and naming tokens. Served
by `backstage-plugin-platform-config-backend` (plugin id `config`) from pluto's
Postgres. It replaces the standalone config-api; bodies, status codes and
messages are the same, so a caller only changes its base URL from
`…/api/v1/infra` to `https://<pluto>/api/config`.

Everything is read-only. The data arrives once by import (see **[Migrate from
config-api](../how-to/migrate-from-config-api.md)**); projects are the
catalog's groups in the `default` namespace and are managed there, not here.

## Routes

All `GET` unless noted. Coordinates are query parameters.

| Route | Returns | Errors |
|---|---|---|
| `/projects` | `{ "projects": [...] }` — group names, sorted | `404 {"detail": "The project inventory catalog is empty."}` |
| `/coordinates` | `{ "space": [...], "network": [...], "region": [...], "island": [...], "environment": [...], "projects": [...] }` — every value per level, sorted | — (empty arrays when nothing is loaded) |
| `/coordinates/tree` | `{ "coordinates": { space: { network: { region: { island: [env, …] } } } }, "projects": [...] }` | — (`{"coordinates": {}, "projects": []}` when empty) |
| `/config?space&network&region&island&environment&project` | `{ "metadata": {…}, "configurations": {…} }` — `config` merged root → environment, deeper wins | `422` when any of the six is missing or unknown; `404 {"detail": "No matching configuration metrics located."}` |
| `/naming?…` (all optional) | `{ "metadata": {…}, "naming_parts": {…} }` — tokens per supplied level (`{}` where none); with no level given, the whole dictionary | `422` for an unknown value; `404 {"detail": "Target translation guidelines missing."}` |
| `/nodes` | `{ "nodes": [...], "naming": [...] }` — the raw rows, for the Admin settings › Coordinates page | pluto credentials only |

### Quota routes

These routes exist only with
[`platform.quota.enabled: true`](configuration.md#platformquota); otherwise they
answer `404`.

Per-project quotas, per island location. Members see their own projects;
admins and service callers (including `externalAccess` tokens) see all. Only
admin users and the requests plugin (`plugin:platform-requests`, applying an
approved `change-quota` request) may `PUT`. A `change-quota` request may only
raise limits — `quota:set` reads this project's quotas first and fails the
request on any decrease; admins lower quotas directly.

| Route | Returns | Errors |
|---|---|---|
| `GET /quotas/projects` | `{ "<project>": "<project>" }` — the caller's projects (a `DynamicSelect` map) | — |
| `GET /quotas/locations` | `{ "<label>": "<path>" }` — island locations | — |
| `GET /quotas?project=` | `{ "project", "quotas": [{ "location", "label", "limits", "used", "usageStale" }] }` — one row per location, zero limits where unset; `used` is `null` until synced | `403` not a member; `404` unknown project; `422` empty project |
| `GET /quotas` (no `project`) | `{ "quotas": [...] }` — every stored row, with `label` and `stale` | `403` non-admin |
| `PUT /quotas` | body `{ project, location, cpuCores, memoryGib, storageGib, updatedBy? }`; returns the stored row. Limits are integers `0`–`2147483647` | `403` non-admin user, or any service other than the requests plugin; `422` bad limit, unknown project or location |

`updatedBy` is honoured only for the requests plugin (the `quota:set` internal
action sends `request:<id>`); users are recorded as themselves. Usage is
filled by a scheduled sync, `platform.config.quotaUsage.source` (only `fake`,
dev-only, exists; unset leaves usage unknown; any other value logs a warning
and syncs nothing) every
`platform.config.quotaUsage.frequency` (default 5 minutes).

`metadata` echoes all six coordinates, `null` where omitted.

**422** bodies have FastAPI's shape, as config-api did:

```json
{ "detail": [ { "loc": ["query", "project"], "msg": "Value error, 'intruder-app' is not a valid project", "type": "value_error", "input": "intruder-app" } ] }
```

A supplied value must exist at its level somewhere in the tree (or be a
catalog group, for `project`). A level with nothing loaded accepts anything.

If the catalog cannot be reached, routes that need projects answer
`503 {"detail": "Catalog unavailable"}`.

## OpenAPI (Swagger)

The spec is hand-written, inline in
`backstage/plugins/platform-config-backend/catalog-info.yaml`, which is also
the API's catalog entity (`api:default/config-api`, owned by
`platform-admins`). Open **API explorer** (`/api-docs`, also linked from
Admin settings › Operator tools) → **Infrastructure Config API** →
**Definition** for Swagger UI. Titles and summaries are config-api's own.

*Try it out*: every route is a `GET`, so each parameter is a field (no JSON
body, as there was only for config-api's `POST /projects`). Press
**Authorize** and paste a token: a `backend.auth.externalAccess` static token
(in dev, the one in `app-config.local.yaml`), or an SSO JWT when
`AUTH_ENABLED=true`. In the **Servers** list pick *This pluto*, or *Local dev
backend* when the app runs on `yarn start` (frontend and backend on different
ports).

`src/openapi.test.ts` validates the spec and fails when the router serves a
route the spec does not describe, or the other way round: change both
together.

**Registering it.** The dev stack reads the entity straight from the repo (a
`file` location in `app-config.yaml`). Production configs replace that
location list, so there it is a manual step: copy `catalog-info.yaml` into the
catalog repo and list it in that repo's Location, and allow `API` on that
location's `rules` (they allow `Location, Resource, Group, User` by default).

## Auth

Every route accepts either:

- a **pluto credential** — a signed-in user, or a Backstage service token
  (`backend.auth.externalAccess`); or
- when `AUTH_ENABLED=true`, an **external bearer JWT** (SSO/OIDC), verified
  with config-api's rules and env variables.

Nothing is ever open. This is the one deliberate difference from config-api:
there, `AUTH_ENABLED=false` (the default) served every route to anyone; here it
only switches the external-JWT path off. `/nodes` never accepts an external JWT.

| Env variable | Default | Meaning |
|---|---|---|
| `AUTH_ENABLED` | `false` | Accept external JWTs |
| `AUTH_OIDC_ISSUER` | — | Discover the JWKS from `<issuer>/.well-known/openid-configuration` at startup; also the expected `iss` |
| `AUTH_OIDC_VERIFY_SSL` | `true` | TLS verification for discovery and JWKS fetches |
| `AUTH_OIDC_TIMEOUT` | `10` | Seconds, discovery and JWKS fetches |
| `AUTH_JWKS_URL` | — | Explicit JWKS endpoint; skips discovery |
| `AUTH_JWKS_CACHE_TTL` | `3600` | Seconds to cache keys |
| `AUTH_PUBLIC_KEY_PEM` / `AUTH_PUBLIC_KEY_PATH` | — | Offline public key (`\n` escapes in the PEM are accepted) |
| `AUTH_HS256_SECRET` | — | Shared secret |
| `AUTH_AUDIENCE` | — | Expected `aud`; unset skips the check |
| `AUTH_ISSUER` | — | Expected `iss` for the non-OIDC materials |
| `AUTH_ALGORITHMS` | `["RS256"]` | JSON array (a comma list also works) |
| `AUTH_HEADER_NAME` | `Authorization` | Header carrying `Bearer <jwt>` |

With `AUTH_ENABLED=true`, exactly one material must be set (the OIDC issuer
and/or JWKS URL count as one); none, several, or a failed discovery **stops
the backend from starting**. Tokens must carry `exp`. 401 bodies:
`Not authenticated` (with `WWW-Authenticate: Bearer`), `Invalid token`,
`Token has expired`, `Invalid token audience`, `Invalid token issuer`.

`AUTH_EXCLUDE_PATHS` has no equivalent and is ignored — Backstage owns its own
health and metrics routes.

In Helm, pass these through `extraEnv` (secrets via a `secretKeyRef`).

## Storage

Two tables in the plugin's database (`backstage_plugin_config`):
`config_nodes` (one row per tree node, `parent_id` linking it up, a single
`root` row for global config) and `config_naming` (`level`, `name`, `tokens`).
