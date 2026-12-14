# Quota Management (phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per project × island-location CPU/memory/storage quotas: stored and served by the config plugin, viewed by members on a Quota page, edited by admins, changed through an admin-approved request that runs inside pluto, with usage filled by a pluggable sync.

**Architecture:** `config_quotas` in the config plugin's database behind `/api/config/quotas*` (membership-filtered). A scheduled sync writes usage from a configured source (`fake` in dev, none in prod). The requests plugin gains `internalAction` requests: on approval a registered in-process handler runs (`quota:set` calls the config plugin with a service token) instead of an Argo submit. Frontend pages live in `plugin-platform-requests`.

**Tech Stack:** Backstage new backend/frontend system, knex (SQLite in tests, Postgres in dev/prod), express-promise-router, zod, React + SVG, Jest + supertest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-09-quota-management-design.md`

## Global Constraints

- Units: CPU in **cores**, memory in **GiB**, storage in **GiB**; limits are non-negative integers.
- Default limit for any project × location is **0**; no "no quota" state.
- A location is space › network › region › island. Its key is the path string `space/network/region/island` (names never contain `/`).
- Location label: `region › island`; an island named `noIsland` labels as just `region`; when two labels collide, append ` (network)` to each colliding one.
- Usage is `null` until synced; `null` renders as unknown (grey ring, "usage not synced yet"), never as 0.
- Members see only their projects; admins (`platform.rbac.adminGroups`) see all. Enforced in the backend.
- `internalAction` requests are approved **only by admins**, never run Argo, and go `APPROVED → SUCCEEDED | FAILED`.
- JSON in `text` columns (tests run on SQLite), one responsibility per backend file, `applyDecision`/`policySatisfied` stay pure.
- `styles.ts` is one template literal; animation only with `steps()` inside `prefers-reduced-motion: no-preference`; no chart library.
- Run tests from `backstage/`: `CI=true node .yarn/releases/yarn-4.13.0.cjs test <paths>`; lint a package from its directory: `../../node_modules/.bin/backstage-cli package lint`; prettier only on changed files.
- Conventional commits; never hand-edit `CHANGELOG.md`.

**Builder's call (deviation from the spec's table):** one `location` column holding the path string instead of four name columns. Same identity, one key; the sync splits it into coordinates.

## Review Focus

1. A member requesting `GET /quotas?project=<someone else's>` → 403, not an empty list (Task 3).
2. `PUT /quotas` with a negative, fractional, string or missing limit, or a location not in the tree → 422 with `{detail}` (Task 3).
3. A quota row whose island disappeared after a re-import → omitted from `/quotas?project`, still listed for admins with `stale: true` so it can be cleaned up (Task 3).
4. An `internalAction` request approved by a non-admin member of its approver group → 403, state unchanged (Task 5).
5. A "Change quota" request whose `project` the requester is not a member of (form tampered) → `FAILED` with "requester is not a member of <project>", no quota written (Task 6).

---

### Task 1: Quota store and migration (config plugin)

**Files:**
- Create: `backstage/plugins/platform-config-backend/migrations/0002_quotas.js`
- Create: `backstage/plugins/platform-config-backend/src/quotaStore.ts`
- Test: `backstage/plugins/platform-config-backend/src/quotaStore.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Limits = { cpuCores: number; memoryGib: number; storageGib: number };
  export type Usage = { cpuCores: number | null; memoryGib: number | null; storageGib: number | null; syncedAt: string | null };
  export type QuotaRow = { project: string; location: string; limits: Limits; used: Usage; updatedBy: string | null; updatedAt: string | null };
  export class QuotaStore {
    static async create(database: DatabaseService): Promise<QuotaStore>; // runs migrations like ConfigStore.create
    list(filter?: { project?: string }): Promise<QuotaRow[]>;
    setLimits(project: string, location: string, limits: Limits, updatedBy: string): Promise<QuotaRow>;
    setUsage(project: string, location: string, used: Omit<Usage, 'syncedAt'>, syncedAt: Date): Promise<void>;
  }
  ```

Table `config_quotas`: `project` string, `location` string, `cpu_cores`/`memory_gib`/`storage_gib` integer not null default 0, `used_cpu_cores`/`used_memory_gib`/`used_storage_gib` float nullable, `used_synced_at`/`updated_at` timestamp nullable, `updated_by` string nullable; primary key (`project`, `location`). `setLimits`/`setUsage` upsert (`onConflict(['project','location']).merge(<only their own columns>)`), so a usage sync never resets limits and vice versa.

- [ ] **Step 1: Write the failing tests** (pattern of `store.test.ts`: `TestDatabases.create({ disableDocker: true })`, `it.each(databases.eachSupportedId())`)
  - `setLimits then list` → one row, `limits` as set, `used` all `null`, `updatedBy` as given.
  - `setUsage on a row with no limits` → row exists with limits `{0,0,0}` and the usage, `syncedAt` ISO string.
  - `setUsage after setLimits` keeps limits; `setLimits after setUsage` keeps usage.
  - `list({ project: 'payments' })` returns only that project's rows.
- [ ] **Step 2: Run** `CI=true node .yarn/releases/yarn-4.13.0.cjs test plugins/platform-config-backend/src/quotaStore` → FAIL (module not found).
- [ ] **Step 3: Implement** the migration and `QuotaStore`.
- [ ] **Step 4: Run** the same command → PASS.
- [ ] **Step 5: Commit** `feat(platform-config-backend): quota table and store`

### Task 2: Island locations (pure)

**Files:**
- Create: `backstage/plugins/platform-config-backend/src/locations.ts`
- Test: `backstage/plugins/platform-config-backend/src/locations.test.ts`

**Interfaces:**
- Consumes: `NodeRow` from `store.ts`.
- Produces:
  ```ts
  export type Location = { path: string; label: string; space: string; network: string; region: string; island: string };
  export function islandLocations(nodes: NodeRow[]): Location[]; // sorted by label
  ```

- [ ] **Step 1: Write the failing tests** with hand-built `NodeRow[]`:
  - island `compute-island-a` under `core-infrastructure/backbone-net/us-east` → `{ path: 'core-infrastructure/backbone-net/us-east/compute-island-a', label: 'us-east › compute-island-a' }`.
  - island `noIsland` under `sandbox/lab-net/us-west` → label `'us-west'`.
  - two islands both labelled `us-east › x` under networks `backbone-net` and `mgmt-net` → labels `'us-east › x (backbone-net)'` and `'us-east › x (mgmt-net)'`; a third, unique label stays bare.
  - no island nodes → `[]`.
- [ ] **Step 2: Run** `… test plugins/platform-config-backend/src/locations` → FAIL.
- [ ] **Step 3: Implement** `islandLocations`: walk each `island` node's parent chain for the four names; label rule from Global Constraints; collision check over the finished labels.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(platform-config-backend): island locations with short labels`

### Task 3: Quota routes, access and OpenAPI

**Files:**
- Create: `backstage/plugins/platform-config-backend/src/quotaRouter.ts`
- Modify: `backstage/plugins/platform-config-backend/src/router.ts` (mount it after the auth middleware; reuse `HttpError` — export it)
- Modify: `backstage/plugins/platform-config-backend/src/plugin.ts` (deps `userInfo: coreServices.userInfo`; read `platform.rbac.adminGroups`; build `QuotaStore`; pass `principalOf`)
- Modify: `backstage/plugins/platform-config-backend/catalog-info.yaml` (spec: the five new paths, tag `v1 - Infrastructure Config`, schemas `QuotaResponse`, `QuotaLocationsResponse`, `QuotaProjectsResponse`, `SetQuotaRequest`, with FastAPI-style titles like the rest)
- Test: `backstage/plugins/platform-config-backend/src/quotaRouter.test.ts`

**Interfaces:**
- Consumes: `QuotaStore` (Task 1), `islandLocations` (Task 2), `ConfigStore.loadNodes`, `listProjects`.
- Produces (HTTP, all under `/api/config`, all refuse external JWTs with 401 like `/nodes`):
  - `GET /quotas/projects` → `{ [project]: project }` — caller's projects that are catalog groups (admins/service: all). Map shape so `DynamicSelect` reads it.
  - `GET /quotas/locations` → `{ [label]: path }` from `islandLocations`.
  - `GET /quotas?project=p` → `{ project, quotas: Array<{ location, label, limits, used }> }` — **every** location, limits `{0,0,0}` and `used` nulls where no row; each entry also carries `usageStale: boolean` — `syncedAt` older than 3× the sync frequency (router option `usageStaleAfterMs`, from Task 4's frequency; default 15 min). 403 `{detail: 'Not a member of p'}` for a non-member user; 404 for an unknown project.
  - `GET /quotas` (admin/service only, else 403) → `{ quotas: Array<QuotaRow & { label: string | null; stale: boolean }> }` — stored rows; `stale` when the location no longer exists.
  - `PUT /quotas` body `{ project, location, cpuCores, memoryGib, storageGib }` (admin user or service credentials, else 403) → the updated row. 422 `{detail}` for a non-integer/negative limit, unknown project, or unknown location. `updatedBy`: the user ref, or for service callers the body's optional `updatedBy` (`request:<id>`).
  - Router option: `principalOf(credentials) => Promise<{ isAdmin: boolean; groups: string[]; userRef?: string }>` — `groups` are `ownershipEntityRefs`; membership of project `p` means `groups` includes `group:default/<p>`; service credentials resolve to `{ isAdmin: true, groups: [] }`.

- [ ] **Step 1: Write the failing tests** (supertest, `mockCredentials.user(...)`, stub `principalOf`, in-memory fakes for the stores):
  - member of `payments` → `GET /quotas?project=payments` 200, every location present, defaults `{0,0,0}`, `used.cpuCores === null`.
  - same user → `GET /quotas?project=checkout` 403 `{detail:'Not a member of checkout'}` *(Review Focus 1)*.
  - `GET /quotas/projects` for that user → `{ payments: 'payments' }`; for an admin → all projects.
  - non-admin `PUT /quotas` → 403; admin `PUT` with `cpuCores: -1`, `1.5`, `'4'`, missing → 422 each; unknown location → 422 *(Review Focus 2)*.
  - admin `PUT` valid → 200 and `updatedBy === 'user:default/admin'`; service `PUT` with `updatedBy: 'request:7'` → stored as given.
  - stored row on a removed island: absent from `/quotas?project`, present with `stale: true` in admin `GET /quotas` *(Review Focus 3)*.
  - external JWT on `/quotas` → 401.
  - existing `openapi.test.ts` drift test passes with the new paths.
- [ ] **Step 2: Run** `… test plugins/platform-config-backend` → new tests FAIL.
- [ ] **Step 3: Implement** `quotaRouter.ts`, mount it, wire `plugin.ts`, extend the spec.
- [ ] **Step 4: Run** `… test plugins/platform-config-backend` → PASS; `yarn tsc` clean; lint the package.
- [ ] **Step 5: Commit** `feat(platform-config-backend): quota API with membership checks`

### Task 4: Usage sync and the fake source

**Files:**
- Create: `backstage/plugins/platform-config-backend/src/quotaUsage.ts`
- Modify: `backstage/plugins/platform-config-backend/src/plugin.ts` (deps `scheduler: coreServices.scheduler`)
- Modify: `backstage/plugins/platform-config-backend/config.d.ts`
- Modify: `backstage/app-config.yaml` (dev: `platform.config.quotaUsage.source: fake`)
- Test: `backstage/plugins/platform-config-backend/src/quotaUsage.test.ts`

**Interfaces:**
- Consumes: `QuotaStore`, `Location` (path split into coordinates).
- Produces:
  ```ts
  export interface UsageSource { usage(project: string, at: Pick<Location,'space'|'network'|'region'|'island'>): Promise<{ cpuCores: number; memoryGib: number; storageGib: number }> }
  export function fakeUsageSource(): UsageSource; // deterministic: hash(project+path) → a fraction 0.2–0.9 of the row's limit; 0 limit → 0
  export async function syncUsage(store: QuotaStore, source: UsageSource, logger: LoggerService, now?: Date): Promise<{ synced: number; failed: number }>;
  ```
  Config (`config.d.ts`): `platform.config.quotaUsage.source?: 'fake'`, `platform.config.quotaUsage.frequency?: HumanDuration` (default `{ minutes: 5 }`). Unset source → no task scheduled. The fake needs the row's limits, so `usage` receives them via a closure built from `store.list()` inside `syncUsage` — the interface stays as above for the later `clouds` source.

- [ ] **Step 1: Write the failing tests:**
  - `syncUsage` over two rows writes usage and `syncedAt === now` for both → `{ synced: 2, failed: 0 }`.
  - a source that throws for one row → that row keeps its previous usage and `syncedAt`, result `{ synced: 1, failed: 1 }`, one `logger.warn`.
  - `fakeUsageSource` returns the same numbers twice for the same input, each ≤ the row's limit.
- [ ] **Step 2: Run** `… test plugins/platform-config-backend/src/quotaUsage` → FAIL.
- [ ] **Step 3: Implement;** in `plugin.ts` schedule `scheduler.scheduleTask({ id: 'config-quota-usage', frequency, timeout: { minutes: 2 }, fn })` only when `source` is set.
- [ ] **Step 4: Run** → PASS; `yarn tsc`.
- [ ] **Step 5: Commit** `feat(platform-config-backend): scheduled quota usage sync with a dev source`

### Task 5: Internal-action requests (requests plugin)

**Files:**
- Modify: `backstage/plugins/platform-common/src/index.ts` (`InternalAction` type; optional `internalAction` on `Request` and the create input)
- Create: `backstage/plugins/platform-requests-backend/migrations/0019_internal_action.js` (`internal_action` text nullable on the requests table)
- Modify: `backstage/plugins/platform-requests-backend/src/store.ts` (persist/read `internal_action` as JSON, beside `argo_submit`)
- Create: `backstage/plugins/platform-requests-backend/src/internalActions.ts`
- Modify: `backstage/plugins/platform-requests-backend/src/router.ts` (create schema; decide handler; new option `internalActions`)
- Modify: `backstage/plugins/scaffolder-backend-module-platform-actions/src/module.ts` (input `internalAction`, passed through like `argoSubmit`)
- Test: `backstage/plugins/platform-requests-backend/src/router.test.ts`, `src/internalActions.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // platform-common
  export interface InternalAction { name: string; params: Record<string, unknown> }
  // internalActions.ts
  export type InternalActionHandler = (request: Request) => Promise<void>; // throws to fail
  export type InternalActions = Record<string, InternalActionHandler>;
  export async function runInternalAction(actions: InternalActions, request: Request): Promise<{ ok: true } | { ok: false; error: string }>;
  ```
  Router: create body accepts `internalAction: { name: string, params: record }`; refused with 400 when combined with `argoSubmit`, with `kind` other than `CREATE`, or when `name` is not a key of `options.internalActions`. In `decide`: if `request.internalAction` and the caller is not admin → `NotAllowedError('Only admins approve this request')` before `applyDecision` *(Review Focus 4)*. On `APPROVED` with `internalAction`: `runInternalAction` instead of `submitWorkflow`; ok → `setState(id,'SUCCEEDED')`; error → `setWorkflow(id,{ error })` then `setState(id,'FAILED')` (same shape as a failed submit).

- [ ] **Step 1: Write the failing tests:**
  - create with an unknown action name → 400; with both `argoSubmit` and `internalAction` → 400.
  - non-admin approver in the template's approver group approves an internal request → 403, state still `PENDING_APPROVAL`.
  - admin approves; handler resolves → `SUCCEEDED`, `submitWorkflow` never called.
  - admin approves; handler throws `Error('boom')` → `FAILED`, workflow error `'boom'`.
  - `runInternalAction` with a missing handler → `{ ok: false, error: 'Unknown internal action x' }`.
- [ ] **Step 2: Run** `… test plugins/platform-requests-backend` → new tests FAIL.
- [ ] **Step 3: Implement** the type, migration, store, router changes and the action input.
- [ ] **Step 4: Run** `… test plugins/platform-requests-backend plugins/scaffolder-backend-module-platform-actions` → PASS; `yarn tsc`.
- [ ] **Step 5: Commit** `feat(platform-requests-backend): requests that run an internal action on approval`

### Task 6: The `quota:set` action

**Files:**
- Create: `backstage/plugins/platform-requests-backend/src/quotaSetAction.ts`
- Modify: `backstage/plugins/platform-requests-backend/src/plugin.ts` (register `{ 'quota:set': … }` as `internalActions`; deps `discovery`, `auth` already present or added)
- Test: `backstage/plugins/platform-requests-backend/src/quotaSetAction.test.ts`

**Interfaces:**
- Consumes: `InternalActionHandler` (Task 5); `PUT /api/config/quotas` (Task 3).
- Produces:
  ```ts
  export function createQuotaSetAction(deps: {
    groupsOf: (userRef: string) => Promise<string[]>; // the requester's memberOf, as adminLookup reads it
    isAdmin: (userRef: string) => Promise<boolean>;
    putQuota: (body: { project: string; location: string; cpuCores: number; memoryGib: number; storageGib: number; updatedBy: string }) => Promise<void>;
  }): InternalActionHandler;
  ```
  `params` = `{ project, location, cpuCores, memoryGib, storageGib }` (zod-validated; integers ≥ 0). `putQuota` in `plugin.ts`: `discovery.getBaseUrl('config')` + `auth.getPluginRequestToken({ onBehalfOf: await auth.getOwnServiceCredentials(), targetPluginId: 'config' })`; a non-2xx throws with the response's `detail`.

- [ ] **Step 1: Write the failing tests:**
  - requester in `group:default/payments`, params valid → `putQuota` called once with `updatedBy: 'request:<id>'`.
  - requester not in the project and not admin → throws `requester is not a member of payments`, `putQuota` not called *(Review Focus 5)*.
  - admin requester for any project → allowed.
  - `cpuCores: -2` → throws a validation error, `putQuota` not called.
  - `putQuota` rejects with `Error('unknown location')` → the handler rethrows it (so the request FAILS with that text).
- [ ] **Step 2: Run** `… test plugins/platform-requests-backend/src/quotaSetAction` → FAIL.
- [ ] **Step 3: Implement** and register.
- [ ] **Step 4: Run** → PASS; `yarn tsc`.
- [ ] **Step 5: Commit** `feat(platform-requests-backend): quota:set applies an approved quota change`

### Task 7: Quota page and rings (frontend)

**Files:**
- Modify: `backstage/plugins/platform-requests/src/platformConfigApi.ts`
- Create: `backstage/plugins/platform-requests/src/components/quota/QuotaRing.tsx`
- Create: `backstage/plugins/platform-requests/src/components/quota/QuotaPage.tsx`
- Modify: `backstage/plugins/platform-requests/src/plugin.tsx` (a `PageBlueprint` at `/quota`, title `Quota`, `noHeader: true`, a data-usage style icon)
- Modify: `backstage/plugins/platform-ui/src/styles.ts` (`.sc-quota*` rules)
- Test: `backstage/plugins/platform-requests/src/components/quota/QuotaPage.test.tsx`

**Interfaces:**
- Consumes: Task 3 routes.
- Produces (client): `getQuotaProjects(): Promise<string[]>`, `getQuotaLocations(): Promise<Array<{label: string; path: string}>>`, `getQuotas(project: string): Promise<Array<{ location: string; label: string; limits: Limits; used: Usage }>>`, `getAllQuotas()`, `setQuota(body)` — added to `PlatformConfigApi` and `PlatformConfigClient`.
- `QuotaRing({ label, unit, used, limit })`: SVG 170 px, track `#3d444d`-equivalent theme token, arc = `used/limit` (clamped to 1; `limit 0` → no arc). `used === null` → no arc, centre shows `limit` + `<unit> limit`, caption `usage not synced yet`; else centre `used` and `of <limit> <unit>`, legend Used / Available. `role="img"` with an `aria-label` stating the same numbers.

Page per mockups H/H2 (canvas boards `QuotaUser`, `QuotaUserZero`): native `PluginHeader` title `Quota` with a **Request a change** button (links to the Change quota template with `project` and `location` prefilled as query params); **Project** and **Location** dropdowns (`<select>` with labels); one card titled with the location label, "synced N min ago" when `syncedAt` is set, plus a "stale" badge when `usageStale`; three rings spread across the card (`justify-content: space-around`).

- [ ] **Step 1: Write the failing tests** (TestApiProvider with a stub config API):
  - shows only the caller's projects in **Project**; first project and first location selected by default.
  - synced location: ring `CPU` has aria-label `14 of 20 cores used`; "synced" caption present.
  - unsynced location: ring aria-label `limit 0 cores, usage unknown`; text `usage not synced yet`; no "0 used" anywhere.
  - changing **Location** re-renders the card title to that label.
- [ ] **Step 2: Run** `… test plugins/platform-requests/src/components/quota` → FAIL.
- [ ] **Step 3: Implement** client methods, ring, page, route, styles.
- [ ] **Step 4: Run** the quota tests plus `plugins/platform-ui/src/styles.test.ts` → PASS; `yarn tsc`; lint both packages.
- [ ] **Step 5: Commit** `feat(platform-requests): Quota page with usage rings`

### Task 8: Admin settings › Quota management

**Files:**
- Create: `backstage/plugins/platform-requests/src/components/admin/QuotasPage.tsx`
- Modify: `backstage/plugins/platform-requests/src/components/admin/AdminPage.tsx` (route `quotas`; link **Quota management** → `/admin/quotas` in the Infrastructure config card)
- Test: `backstage/plugins/platform-requests/src/components/admin/AdminPage.test.tsx`

**Interfaces:**
- Consumes: `getAllQuotas`, `getQuotaLocations`, `getQuotaProjects`, `setQuota` (Task 7). Uses `AdminSubPage` (`title="Quota management"`) for the breadcrumb header.

Per mockup I: filter input, **Add quota** (project + location dropdowns, then a new editable row), table Project | Location | CPU | Memory | Storage | Usage synced | Save; each resource cell `used / [limit input]` (used `—` when null); Save per row calls `setQuota`; a `stale` row shows its raw path with a "location removed" badge.

- [ ] **Step 1: Write the failing tests:**
  - hub shows **Quota management** linking to `/admin/quotas`.
  - table lists rows with label and `used / limit`; editing CPU to `32` and pressing that row's **Save** calls `setQuota` with `{ project, location, cpuCores: 32, memoryGib, storageGib }`.
  - a stale row shows "location removed".
- [ ] **Step 2: Run** `… test plugins/platform-requests/src/components/admin` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; `yarn tsc`; lint.
- [ ] **Step 5: Commit** `feat(platform-requests): admin quota management`

### Task 9: Change quota template, nav, docs

**Files:**
- Create: `deploy/dev/seed/software-templates/templates/change-quota/template.yaml`
- Modify: `deploy/dev/seed/software-templates/catalog-info.yaml` (target)
- Modify: `backstage/plugins/platform-ui/src/CustomNav.tsx` only if `/quota` does not land in the alphabetical rest (it should; verify)
- Modify: `docs/reference/config-api.md` (quota routes), `docs/how-to/prepare-for-production.md` (copy the template; usage source stays unset), `docs/reference/annotations.md` or the template how-to (the `internalAction` step input)

Template: parameters `project` (`DynamicSelect`, `pluginPath: config/quotas/projects`), `location` (`DynamicSelect`, `pluginPath: config/quotas/locations`), `cpuCores`/`memoryGib`/`storageGib` (integer, minimum 0), `reason` (string, multiline); one step `platform:request:submit` with `kind: CREATE`, `resourceName: quota-${{ parameters.project }}`, and `internalAction: { name: quota:set, params: { project, location, cpuCores, memoryGib, storageGib } }`; description "Needs platform admin approval. Applied as soon as it is approved."

- [ ] **Step 1: Verify by hand on the dev stack** (`yarn start`, sign in as `requester`): the template lists only `owners-payments`' project; submitting creates a `PENDING_APPROVAL` request; approving as `sam` (non-admin) is refused; approving as `admin` → `SUCCEEDED` and the Quota page shows the new limits; with `fake` usage the rings fill within one sync interval.
- [ ] **Step 2: Run the full gate:** `yarn tsc`, `yarn lint:all`, `CI=true node .yarn/releases/yarn-4.13.0.cjs test`, `yarn build:all` → all green.
- [ ] **Step 3: Commit** `feat: change-quota request template and quota docs`
