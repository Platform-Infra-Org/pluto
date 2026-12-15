# Config API in pluto — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve config-api's read surface from pluto at `/api/config/*` on Postgres, with config-api's inbound JWT auth, and add an admin-only Admin tab with a read-only coordinates view.

**Architecture:** New backend plugin `pluginId: 'config'` (`plugins/platform-config-backend`) with knex migrations, a thin store, pure resolver functions, an external-JWT verifier (jose) and an express router. Projects are catalog Groups in namespace `default`. Frontend: an `/admin` page in `plugin-platform-requests`, nav-gated via `ADMIN_NAV_HREFS`; `DynamicSelect` gains a `pluginPath` option so templates read `/api/config/coordinates/tree` directly.

**Tech Stack:** Backstage new backend system, knex (pg; SQLite in tests), `jose` ^5, express + `express-promise-router`, supertest, React + `@internal/plugin-platform-ui`.

**Spec:** `docs/superpowers/specs/2026-12-06-config-api-design.md`

## Global Constraints

- All Node commands from `backstage/`; CI = `yarn tsc` → `yarn lint:all` → `yarn test` → `yarn build:all`. All four pass at the end of every task that touches code.
- Conventional commits (`feat(config): …`, `docs: …`). Never hand-edit `CHANGELOG.md` or version fields.
- Response bodies, status codes and messages match config-api exactly (spec "The API" table). Errors are `{ "detail": … }`, never Backstage's `{ error: … }` shape.
- Env var names/defaults exactly as spec "Auth" table. `AUTH_ENABLED=false` never makes a route open.
- No route writes config data. No `POST /projects`.
- Design system: `styles.ts` is one template literal (no stray backticks, no backslash-digit); animation only `steps()` inside `prefers-reduced-motion: no-preference`; style Backstage components via `theme.tsx` keys.
- Register via `backend.add(...)` / Blueprints only; no core patching.
- Tests: SQLite only (`TestDatabases.create({ disableDocker: true })`), as in `store.test.ts`.

## Review Focus

1. **A pluto user's own Backstage token must still work when `AUTH_ENABLED=true`.** Backstage tokens are bearer JWTs too; the external verifier must only be tried after `httpAuth` rejects. → Task 4, `accepts a backstage user token while external auth is enabled`.
2. **Same name under two parents** (`us-east` under two networks): `/coordinates` lists it once, `/config` resolves the right branch. → Task 2, `resolves the branch the path names when a name repeats`.
3. **Unknown project** (`project=payment-gateway` with no such Group) → 422 with `loc: ["query","project"]`, not 404/500. → Task 4, `422s a project that is not a catalog group`.
4. **Catalog unreachable** on `/projects` or project validation → 503 `{detail}`, not a hang or open pass. → Task 4, `503s when the catalog is unreachable`.
5. **Naming `space` tokens are bare strings**, and `tenant-alpha` exists only in naming. → Task 1 import test and Task 2 `returns string tokens for a space`.

---

## File Structure

```
backstage/plugins/platform-config-backend/
  package.json                      # pluginId "config", bin-less; script "import-config-api"
  migrations/0001_init.js           # config_nodes, config_naming
  src/index.ts                      # default export platformConfigPlugin
  src/plugin.ts                     # wiring: store, verifier, catalog projects, router, startup seed
  src/store.ts                      # ConfigStore: loadNodes, loadNaming, replaceAll, isEmpty
  src/mongoImport.ts                # pure: Mongo docs -> rows
  src/resolve.ts                    # pure: resolveConfig, coordinateCatalog, coordinateTree, resolveNaming, validateCoordinates
  src/externalAuth.ts               # readAuthEnv, createExternalVerifier
  src/router.ts                     # express routes
  scripts/import-config-api.ts      # CLI: PG_CONNECTION + two mongoexport files
  (tests beside each src file)
deploy/dev/config-api/enterprise_configuration.json, naming_conventions.json   # config-api's seed data
backstage/plugins/platform-ui/src/DynamicSelectField.tsx       # + pluginPath
backstage/plugins/platform-ui/src/navVisibility.ts             # + '/admin'
backstage/plugins/platform-requests/src/configApi.ts           # ConfigClient
backstage/plugins/platform-requests/src/components/AdminPage.tsx (+ .test.tsx)
backstage/plugins/platform-requests/src/plugin.tsx, routes.ts  # admin page + route ref
docs/reference/config-api.md, docs/how-to/migrate-from-config-api.md, mkdocs.yml
```

Shared row types (defined in `store.ts`, used everywhere):

```ts
export type Level = 'root' | 'space' | 'network' | 'region' | 'island' | 'environment';
export type NodeRow = { id: number; parentId: number | null; level: Level; name: string; config: Record<string, unknown> };
export type NamingRow = { level: Exclude<Level, 'root'>; name: string; tokens: unknown };
export type Coordinates = Partial<Record<'space'|'network'|'region'|'island'|'environment'|'project', string>>;
export const LEVELS = ['space', 'network', 'region', 'island', 'environment'] as const;
```

---

### Task 1: Plugin package, schema, store and Mongo import mapper

**Files:**
- Create: `plugins/platform-config-backend/{package.json,migrations/0001_init.js,src/index.ts,src/store.ts,src/mongoImport.ts,src/store.test.ts,src/mongoImport.test.ts}`
- Create: `deploy/dev/config-api/enterprise_configuration.json`, `deploy/dev/config-api/naming_conventions.json` — config-api's `scripts/seed_config.py` `config_tree` and `naming_conventions`, as `mongoexport --jsonArray` output (an array holding one document, with an `_id`).

**Interfaces:**
- Produces: the row types above; `class ConfigStore { static create(database: DatabaseService): Promise<ConfigStore>; loadNodes(): Promise<NodeRow[]>; loadNaming(): Promise<NamingRow[]>; isEmpty(): Promise<boolean>; replaceAll(nodes: NewNode[], naming: NamingRow[]): Promise<void> }` where `NewNode = { key: string; parentKey: string | null; level: Level; name: string; config: Record<string, unknown> }` (keys are temporary path strings, e.g. `space/core-infrastructure/network/backbone-net`, resolved to ids inside the transaction).
- Produces: `mongoToRows(enterprise: unknown, naming: unknown): { nodes: NewNode[]; naming: NamingRow[] }` — accepts either a bare document or a one-element `--jsonArray` array; ignores `_id`.

- [ ] **Step 1: package.json** — copy `platform-requests-backend/package.json` shape; name `@internal/backstage-plugin-platform-config-backend`, `backstage.pluginId: "config"`, deps: `@backstage/backend-plugin-api`, `@backstage/plugin-catalog-node`, `@backstage/errors`, `express`, `express-promise-router`, `jose: ^5.0.0`, `knex`; devDeps as requests-backend. `files: ["dist","migrations"]`. Script `"import-config-api": "node -r @backstage/cli/config/nodeTransform.cjs scripts/import-config-api.ts"` (Backstage CLI's own TS transform; no new dependency). `yarn install`.

- [ ] **Step 2: migration `0001_init.js`**
  - `config_nodes`: `increments('id')`, `integer('parent_id').unsigned().nullable().references('id').inTable('config_nodes').onDelete('CASCADE')`, `string('level').notNullable()`, `string('name').notNullable()` (root row uses `''`), `jsonb`/`text('config')` — use `text` storing JSON (portable to SQLite, same as requests-backend), `unique(['parent_id','name'])`.
  - `config_naming`: `string('level')`, `string('name')`, `text('tokens')`, `primary(['level','name'])`.

- [ ] **Step 3: failing tests**

`mongoImport.test.ts` with the dev seed files loaded via `fs`:
```ts
it('maps the seed tree to one node per config', () => {
  const { nodes } = mongoToRows(enterprise, naming);
  expect(nodes.map(n => `${n.level}:${n.name}`)).toEqual([
    'root:', 'space:core-infrastructure', 'network:backbone-net', 'region:us-east',
    'island:compute-island-a', 'environment:staging', 'environment:production',
  ]);
  expect(nodes.find(n => n.name === 'production')!.config).toEqual({ cluster_size: 20, debug_mode: false });
  expect(nodes[0].config).toEqual({ global_timeout_ms: 3000, monitoring_provider: 'datadog' });
});
it('keeps naming tokens verbatim, including bare-string spaces', () => {
  const { naming: rows } = mongoToRows(enterprise, naming);
  expect(rows).toContainEqual({ level: 'space', name: 'tenant-alpha', tokens: 'alpha.tenant.com' });
  expect(rows).toContainEqual({ level: 'network', name: 'backbone-net', tokens: { host: 'bb', cname: 'net' } });
});
it('accepts a bare document as well as a jsonArray export', () => { /* same nodes from enterprise[0] */ });
it('throws naming the path on a node that is not an object', () => { /* space: { x: 5 } -> /space\/x/ */ });
```
`store.test.ts` (`it.each(databases.eachSupportedId())`): `replaceAll` then `loadNodes` returns 7 rows whose `parentId`s chain root→…→island and both environments share the island's id; a second `replaceAll` with fewer nodes leaves only those (full replace); `isEmpty()` true before, false after; `loadNaming` round-trips the string token.

- [ ] **Step 4: run** `yarn test plugins/platform-config-backend` → FAIL (modules missing).
- [ ] **Step 5: implement** `mongoImport.ts` (walk `space→network→region→island→environment` child maps, emitting parent before child), `store.ts` (`replaceAll` in one transaction: delete naming, delete nodes, insert nodes in order mapping `key→id`), `src/index.ts` exporting store types only for now.
- [ ] **Step 6: run** → PASS. `yarn tsc` clean.
- [ ] **Step 7: commit** `feat(config): config tables, store and Mongo import mapper`

---

### Task 2: Pure resolvers

**Files:** Create `src/resolve.ts`, `src/resolve.test.ts`

**Interfaces:**
- Consumes: `NodeRow`, `NamingRow`, `Coordinates`, `LEVELS` (Task 1).
- Produces:
  - `resolveConfig(nodes: NodeRow[], c: Coordinates): Record<string, unknown>` — root then each `LEVELS` child by `(parentId, name)`; `Object.assign` per layer; a missing node contributes nothing and stops the descent (config-api's `.get(…, {})` gives `{}` for everything below).
  - `coordinateCatalog(nodes: NodeRow[]): Record<(typeof LEVELS)[number], string[]>` — sorted, unique names per level.
  - `coordinateTree(nodes: NodeRow[]): Record<string, any>` — `{space:{network:{region:{island:[env…sorted]}}}}`.
  - `resolveNaming(rows: NamingRow[], c: Coordinates): Record<string, unknown>` — no level coordinate given (project ignored) → `{ network:{…}, region:{…}, island:{…}, environment:{…}, space:{…} }` every row grouped by level (empty object per level with no rows); otherwise each of the five keys → that row's tokens or `{}`. `rows.length === 0` → `{}`.
  - `validateCoordinates(c: Coordinates, allowed: Record<string, string[]>, required: boolean): ValidationIssue[]` with `type ValidationIssue = { loc: ['query', string]; msg: string; type: string; input: unknown }`. Missing & required → `{ type: 'missing', msg: 'Field required', input: null }`. Present, allowlist non-empty, not in it → `{ type: 'value_error', msg: \`Value error, '${v}' is not a valid ${field}\`, input: v }`. Empty allowlist → permissive. Field order: space, network, region, island, environment, project.

- [ ] **Step 1: failing tests** — build `nodes` from the Task 1 seed via `mongoToRows` + sequential ids (small helper in the test). Port config-api cases:
```ts
expect(resolveConfig(nodes, full)).toMatchObject({ cluster_size: 20, global_timeout_ms: 3000, debug_mode: false, aws_vpc_id: 'vpc-0a1b2c3d' });
expect(resolveConfig(nodes, { ...full, environment: 'staging' }).cluster_size).toBe(5);
expect(resolveConfig([], full)).toEqual({});
expect(coordinateCatalog(nodes)).toEqual({ space: ['core-infrastructure'], network: ['backbone-net'], region: ['us-east'], island: ['compute-island-a'], environment: ['production', 'staging'] });
expect(coordinateTree(nodes)).toEqual({ 'core-infrastructure': { 'backbone-net': { 'us-east': { 'compute-island-a': ['production', 'staging'] } } } });
expect(resolveNaming(naming, { network: 'backbone-net', environment: 'staging' })).toEqual({ network: { host: 'bb', cname: 'net' }, environment: { host: 'stg', cname: 'stage' }, region: {}, island: {}, space: {} });
expect(Object.keys(resolveNaming(naming, {}))).toEqual(expect.arrayContaining(['network','region','island','environment','space']));
```
  Plus Review Focus: `resolves the branch the path names when a name repeats` (add a second network `edge` with its own `us-east` config `{aws_vpc_id:'vpc-edge'}`; catalog lists `us-east` once; resolving via `edge` yields `vpc-edge`), `returns string tokens for a space` (`resolveNaming(naming,{space:'tenant-alpha'}).space === 'alpha.tenant.com'`), and validation: missing region required → one `missing` issue at `['query','region']`; `project:'intruder-app'` with allowed `['payment-gateway']` → `value_error` whose msg contains `intruder-app`; empty allowlist accepts anything; omitted & not required → no issue.
- [ ] **Step 2: run** `yarn test plugins/platform-config-backend/src/resolve.test.ts` → FAIL.
- [ ] **Step 3: implement** `resolve.ts`.
- [ ] **Step 4: run** → PASS.
- [ ] **Step 5: commit** `feat(config): cascade, catalog, tree, naming and coordinate validation`

---

### Task 3: External JWT verification (config-api's auth)

**Files:** Create `src/externalAuth.ts`, `src/externalAuth.test.ts`

**Interfaces:**
- Produces:
  - `type AuthEnv = { enabled: boolean; oidcIssuer?: string; oidcVerifySsl: boolean; oidcTimeoutS: number; jwksUrl?: string; jwksCacheTtlS: number; publicKeyPem?: string; publicKeyPath?: string; hs256Secret?: string; audience?: string; issuer?: string; algorithms: string[]; headerName: string }`
  - `readAuthEnv(env: NodeJS.ProcessEnv): AuthEnv` — defaults: enabled `false` (true only for `true`/`1`/`yes`, case-insensitive), verifySsl `true`, timeout `10`, jwks TTL `3600`, algorithms `["RS256"]` (JSON array; a bare comma list also accepted), header `Authorization`.
  - `class AuthConfigError extends Error`
  - `createExternalVerifier(env: AuthEnv, fetchImpl?: typeof fetch): Promise<ExternalVerifier | undefined>` — `undefined` when `!enabled`. Throws `AuthConfigError` when enabled with zero or >1 materials (materials: `oidcIssuer`, `jwksUrl`, `publicKeyPem|publicKeyPath` counted as one, `hs256Secret`; `oidcIssuer`+`jwksUrl` together count as one — the URL overrides discovery), or when discovery fails / has no `jwks_uri`. Discovery runs here (startup). Expected `iss` = `oidcIssuer` if set, else `issuer`.
  - `type ExternalVerifier = { headerName: string; verify(token: string): Promise<VerifyResult> }`, `type VerifyResult = { ok: true; subject: string } | { ok: false; detail: 'Invalid token' | 'Token has expired' | 'Invalid token audience' | 'Invalid token issuer' }`.
  - `bearerFrom(headerValue: string | undefined): string | undefined` — `Bearer <non-empty>` only (`'Bearer'`, `'Bearer  '`, `'Basic abc'`, `'token-without-scheme'` → undefined).
- Approach: `jose.createRemoteJWKSet(url, { cacheMaxAge: ttl*1000, timeoutDuration })` for JWKS/OIDC; `importSPKI` for PEM; `TextEncoder` secret for HS256; `jwtVerify(token, key, { algorithms, audience, issuer, requiredClaims: ['exp'] })`. Map `JWTExpired`→expired, `JWTClaimValidationFailed` with `claim==='aud'`→audience, `'iss'`→issuer, anything else→`Invalid token`. `AUTH_OIDC_VERIFY_SSL=false` on discovery: fetch discovery and JWKS with an `undici` `Agent({ connect: { rejectUnauthorized: false } })` as `dispatcher` (undici is already in the tree; add it to the plugin's dependencies). With `createRemoteJWKSet`, pass a custom `[jose.customFetch]` only if jose 5 supports it; otherwise fetch the JWKS yourself and use `createLocalJWKSet`, refreshing after `jwksCacheTtlS`.

- [ ] **Step 1: failing tests** — generate RS256 keys with `jose.generateKeyPair('RS256')`, sign with `SignJWT` (`exp` +5m, `kid`). Port config-api's `test_auth.py` cases against `verify()`: valid → ok; expired → `Token has expired`; other key → `Invalid token`; garbage → `Invalid token`; RS512 rejected with `["RS256"]`, accepted with `["RS256","RS512"]`; audience mismatch → `Invalid token audience`; issuer mismatch → `Invalid token issuer`; missing `exp` → `Invalid token`; HS256 secret mode works. `createExternalVerifier` throws `AuthConfigError` for enabled+no material and for PEM+HS256 both set; returns undefined when disabled. OIDC: a stub `fetchImpl` serving `/.well-known/openid-configuration` → `{ jwks_uri }` and a local `http.createServer` serving the JWKS (`exportJWK` with `kid`, `alg`) — token verifies and `iss` is enforced as the issuer; discovery 404 → `AuthConfigError`. `readAuthEnv` defaults and parsing. `bearerFrom` table.
- [ ] **Step 2: run** → FAIL.
- [ ] **Step 3: implement** `externalAuth.ts`.
- [ ] **Step 4: run** → PASS.
- [ ] **Step 5: commit** `feat(config): config-api compatible inbound JWT auth`

---

### Task 4: Router, plugin wiring, backend registration

**Files:**
- Create `src/router.ts`, `src/router.test.ts`, `src/plugin.ts`; modify `src/index.ts` (default export plugin), `packages/backend/src/index.ts` (+ `backend.add(import('@internal/backstage-plugin-platform-config-backend'))`), `packages/backend/package.json` (dep `workspace:^`).

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces: `createRouter(opts: { httpAuth: HttpAuthService; store: Pick<ConfigStore,'loadNodes'|'loadNaming'>; listProjects: () => Promise<string[]>; verifier?: ExternalVerifier; logger: LoggerService }): Promise<express.Router>`.
- Routes (all `GET`): `/projects`, `/coordinates`, `/coordinates/tree`, `/config`, `/naming`, and `/nodes` → `{ nodes: NodeRow[], naming: NamingRow[] }` (pluto credential only; an external JWT gets 401 `Not authenticated`).
- Auth middleware order: `httpAuth.credentials(req, { allow: ['user', 'service'] })`; on throw, if `verifier` and `bearerFrom(req.header(verifier.headerName))` → `verify`, failure → 401 `{detail}`; no token → 401 `{detail:'Not authenticated'}` + `WWW-Authenticate: Bearer`.
- `/config` & `/naming`: validate against `coordinateCatalog(nodes)` + `{ project: await listProjects() }`; issues → 422 `{ detail: issues }`. Body `metadata` has all six keys, `null` where omitted. 404 messages verbatim from the spec. `/projects` empty → 404 `{detail:'The project inventory catalog is empty.'}`. `listProjects` throwing → 503 `{detail:'Catalog unavailable'}`.
- `plugin.ts`: deps `logger, httpAuth, httpRouter, database, auth, rootConfig, catalog: catalogServiceRef`. `httpRouter.addAuthPolicy({ path: '/', allow: 'unauthenticated' })`. `verifier = await createExternalVerifier(readAuthEnv(process.env))` (throws → startup fails, as in config-api). `listProjects` = `catalog.getEntities({ filter: { kind: 'group', 'metadata.namespace': 'default' }, fields: ['metadata.name'] }, { credentials: await auth.getOwnServiceCredentials() })` → names sorted. Startup seed: if `platform.config.importDir` is set and `store.isEmpty()`, read `enterprise_configuration.json` + `naming_conventions.json` from it, `mongoToRows`, `replaceAll`, log one line. Add `config.d.ts` for `platform.config.importDir?: string`; set it in the snippet `scripts/backstage-up.sh` writes to `app-config.local.yaml` (`importDir: ../deploy/dev/config-api`, relative to `backstage/`), never in `app-config.yaml`.

- [ ] **Step 1: failing router tests** (supertest over `express().use(await createRouter(...))`, `mockServices.httpAuth()` — default user principal; `mockServices.httpAuth({ defaultCredentials: mockCredentials.none() })` for the unauthenticated cases). Port `test_routes.py` with projects `['authentication-service','data-warehouse-pipeline','notification-engine','payment-gateway']`:
  - `/projects` 200 list; empty → 404 detail contains `empty`.
  - `/coordinates` 200 values + projects; empty store → 200 empty arrays.
  - `/coordinates/tree` exact body from spec; empty → `{coordinates:{},projects:[]}`.
  - `/config` full → `cluster_size 20`, `global_timeout_ms 3000`, `metadata.environment 'production'`; missing region → 422 `detail[0].loc == ['query','region']`; empty store with full coords → 404.
  - `/naming` none → five keys; `network=backbone-net&environment=staging` tokens; empty → 404; `network=ghost-net` → 422 `loc ['query','network']`.
  - Review Focus: `422s a project that is not a catalog group`; `503s when the catalog is unreachable`; `accepts a backstage user token while external auth is enabled` (verifier stub that would reject; default user creds → 200).
  - Auth: no creds, no verifier → 401 `{detail:'Not authenticated'}` + header; no creds + valid external token (stub verifier ok) → 200; invalid → 401 with the verifier's detail; custom `headerName` honoured and `Authorization` then ignored; `/nodes` with external token only → 401.
- [ ] **Step 2: run** → FAIL.
- [ ] **Step 3: implement** `router.ts`, `plugin.ts`, registration, `config.d.ts`, backstage-up snippet.
- [ ] **Step 4: run** `yarn test plugins/platform-config-backend` → PASS; `yarn tsc` clean.
- [ ] **Step 5: smoke** — `yarn start` (stack up), then `curl -s -H "Authorization: Bearer <static token from app-config.local.yaml>" localhost:7007/api/config/coordinates/tree` → seeded tree with dev LDAP groups as `projects`.
- [ ] **Step 6: commit** `feat(config): serve the config API at /api/config`

---

### Task 5: (dropped — user chose a one-time JSON import by pluto on startup via `platform.config.importDir`, built in Task 4)

---

### Task 6: Templates read the real tree; demo tree removed

**Files:**
- Modify `plugins/platform-ui/src/DynamicSelectField.tsx` (+ test), `plugins/platform-requests-backend/src/router.ts:417-457` (drop `'coordinate-tree'` + its comment), `router.test.ts:1193-1204` (drop the test), `deploy/dev/seed/software-templates/templates/coordinate-demo/template.yaml`, `docs/how-to/add-a-dynamic-select-field.md`.

**Interfaces:**
- Produces: `ui:options.pluginPath?: string` — `<pluginId>/<rest>`; resolved as `${await discovery.getBaseUrl(pluginId)}/${rest}`. Exactly one of `url` / `proxyPath` / `pluginPath`; error message becomes ``ui:options requires `url`, `proxyPath` or `pluginPath` ``.

- [ ] **Step 1: failing test** in `DynamicSelectField.test.tsx`: with `pluginPath: 'config/coordinates/tree', treePath: 'coordinates'` and a discovery mock returning `http://b/api/config`, the fetch goes to `http://b/api/config/coordinates/tree` and the first space is offered.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** template: every level `{ pluginPath: config/coordinates/tree, treePath: coordinates, … }`; update the comment and description; add a `project` field: `DynamicSelect` with `{ pluginPath: config/coordinates/tree, treePath: projects }` (`walkTree` turns the array into options).
- [ ] **Step 6:** how-to: replace `/infra/coordinate-tree` and the demo proxy instructions with `pluginPath: config/coordinates/tree`; keep the `proxyPath` section for genuinely external APIs.
- [ ] **Step 7:** `yarn test plugins/platform-ui plugins/platform-requests-backend` PASS; commit `feat(platform-ui): DynamicSelect reads backend plugins directly; coordinate demo uses /api/config`

---

### Task 7: Admin tab with read-only coordinates view

**Files:**
- Modify `plugins/platform-ui/src/navVisibility.ts` (`ADMIN_NAV_HREFS` += `'/admin'`, doc comment updated) + its test.
- Create `plugins/platform-requests/src/configApi.ts`, `components/AdminPage.tsx`, `components/AdminPage.test.tsx`; modify `routes.ts` (`adminRouteRef`), `plugin.tsx` (`adminPage` PageBlueprint: path `/admin`, title `Admin`, icon `@material-ui/icons/Settings`, + `configApi` ApiBlueprint).
- Styles: add classes to `plugins/platform-ui/src/styles.ts` only if existing `.sc-*` card/list classes can't express it; `yarn test plugins/platform-ui/src/styles.test.ts` must pass.

**Interfaces:**
- Produces: `configApiRef`, `class ConfigClient { getNodes(): Promise<{ nodes: NodeView[]; naming: NamingView[] }>; getProjects(): Promise<string[]> }` (types mirror backend `NodeRow`/`NamingRow`, declared locally in `configApi.ts`; `getProjects` maps a 404 to `[]`).
- Pure helpers exported from `AdminPage.tsx` (tested): `buildTree(nodes): TreeNode[]` (`TreeNode = NodeView & { children: TreeNode[] }`, children sorted by name) and `resolvedAt(nodes, id): { key: string; value: unknown; from: Level; overridden: boolean }[]` — cascade root→node; `from` = level that set the winning value; `overridden` = an ancestor also set that key.

Page content (spec "UI"): header counts (spaces / islands / environments / projects); left: expandable tree (keyboard: buttons with `aria-expanded`); right: selected node's own config (`JsonTree`), resolved table with `from` and an "overrides" marker, naming tokens for that level+name; projects list linking to `/catalog/default/group/<name>`; empty state text `No coordinates loaded yet — see "Migrate from config-api" in the docs.` Non-admin typing `/admin` still sees the page (read-only; nav hiding is decluttering, per `navVisibility.ts`).

- [ ] **Step 1: failing tests** — `navItemVisible('/admin', false) === false`, `(…, true) === true`. `resolvedAt` on the seed for `production`: `cluster_size` `{ value: 20, from: 'environment', overridden: true }`, `aws_vpc_id` `{ from: 'region', overridden: false }`. Render test with a `TestApiProvider` stub: shows `core-infrastructure`, expanding down to `production` and selecting it shows `cluster_size` `20` marked as overriding; empty stub shows the empty-state text.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** `yarn start`, sign in as an admin: Admin tab visible, tree renders; as a non-admin: tab absent.
- [ ] **Step 6:** commit `feat(platform-requests): admin tab with read-only coordinates view`

---

### Task 8: Docs and final checks

**Files:** Create `docs/reference/config-api.md` (routes, bodies, status codes, auth env table incl. the `AUTH_ENABLED=false` difference, `AUTH_EXCLUDE_PATHS` ignored, `AUTH_OIDC_VERIFY_SSL` caveat if applicable, Helm: pass vars via `extraEnv`), `docs/how-to/migrate-from-config-api.md` (mongoexport → `PG_CONNECTION=… yarn workspace @internal/backstage-plugin-platform-config-backend import-config-api …` → compare `project_registry` with catalog Groups → switch callers' base URL to `https://<pluto>/api/config` → retire Mongo); add both to `mkdocs.yml` nav; add the plugin row to `docs/reference/plugins.md` and the plugin table in `CLAUDE.md`.

- [ ] **Step 1:** write docs.
- [ ] **Step 2:** full CI locally: `yarn tsc && yarn lint:all && yarn test && yarn build:all` → all pass.
- [ ] **Step 3:** commit `docs: config API reference and migration guide`
