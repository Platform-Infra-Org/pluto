# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.21.0] - 2026-12-30

### Added

- Submit a request from the chat, and open the review on its summary

### Changed

- Construct Intl.DateTimeFormat with new

### Fixed

- Show times in the user's local time, as the request pages do
- Act on "my request", count approved requests that went on, and always show the list

## [1.20.0] - 2026-12-29

### Added

- Fill lists of machines in the chat at full width, and add the Linux VM template

## [1.19.0] - 2026-12-28

### Added

- Fill lists of objects in the chat, at any depth

## [1.17.1] - 2026-12-28

### Added

- Finish drafts on the creation page and make replies reliable

## [1.17.0] - 2026-12-27

### Added

- Multi-draft chat, live fixes and lint for the AI plugins
- Support cleanup of unregistered resources from saved state
- Let admins choose a DELETE workflow for cleanup state without $

### Changed

- Keep only the two newest AI chat upgrade backups

### Fixed

- Align cleanup dispatch with regular DELETE request fields
- Keep incomplete cleanup entries pending for manual workflow selection
- Show captured cleanup state in request parameters

## [1.16.0] - 2026-12-24

### Added

- Draft complex requests, add the quota switch, and merge the Pluto UI updates (#50)

### Changed

- Use pod credentials for in-cluster cleanup and log sanitized sync failures (#44)

## [1.15.1] - 2026-12-23

### Fixed

- Embed the default Pluto logo in the app bundle (#45)

## [1.15.0] - 2026-12-23

### Added

- Use theme-aware sculpted Pluto branding (#43)

## [1.14.0] - 2026-12-23

### Added

- Integrate Pluto Universal MCP with independent releases
- Add a Redis config demo template (#37)
- Improve bilingual Pluto interface and design system
- Improve Pluto bilingual UI and design foundations (#36)
- Add the platform AI assistant and make the backend safe for multiple replicas (#38)

### Changed

- Ilay changes

### Fixed

- Align sidebar tests with merged navigation
- Include request checkpoint component in UI PR
- Align Pluto controls, page titles, and Hebrew Catalog

## [1.12.1] - 2026-12-15

### Fixed

- Build the production image in two stages, 1.73 GB to 763 MB (#33)

## [1.12.0] - 2026-12-15

### Fixed

- Stop the full suite timing out; deterministic importOnce errors (untested)

## [1.11.0] - 2026-12-13

### Added

- Configure OIDC catalog identity mapping per deployment
- Config tables, store and Mongo import mapper
- Cascade, catalog, tree, naming and coordinate validation
- Config-api compatible inbound JWT auth
- Serve the config API at /api/config
- DynamicSelect reads backend plugins directly; coordinate demo uses /api/config
- Admin tab with read-only coordinates view
- Admin settings hub and OpenShift-style coordinates topology
- Coordinates view as a tree with the resolved config
- Collapsible coordinate tree, shared card styling
- Rename Admin to Admin settings with a shield icon
- Naming panel shows the space's domain on its own line
- OpenAPI spec for /api/config in the API explorer
- Quota table and store
- Island locations with short labels
- Quota API with membership checks
- Scheduled quota usage sync with a dev source
- Requests that run an internal action on approval
- Quota:set applies an approved quota change
- Quota page with usage rings
- Admin quota management
- Change-quota request template and quota docs
- Quota:set only raises limits and records what it replaced
- Change-quota form shows the current quota and only accepts raises
- Quota requests show before → after on the request page
- Visualizer and maintenance under Admin settings; trim Settings
- Add nina, a user in no group (no project)
- Admin › Sidebar visibility — choose who sees each sidebar page
- Sidebar visibility redesign — drag to reorder, audience toggles, preview drawer
- Quota rings fill with a stepped ease-out and the number counts up with the arc
- Configurable cleanup registry namespace and ConfigMap, with read RBAC
- Search, owner/type/created filters and 12-per-page cards
- Stamp platform.io/created-at on create
- Send the old template list to the request catalog, tidy the form's back button
- Back button above the title, roomier categories, Create links straight to it
- Location/visibility changed badges and Set as new default
- Add catalog identity pickers and preserve cleanup approvals (#28)

### Changed

- Seed a region without islands (eu-north/noIsland)
- Projects are default-namespace groups named without PLATFORM_
- Cleanup registry always in argo.namespace, no separate value
- Bold resource names, Related Requests at metadata size

### Fixed

- Fixed conflict
- Keep external tokens off /nodes however the path is spelled
- Hebrew no longer mirrors the page layout
- Compact coordinates text, back link above admin titles
- Admin sub-page title as gear, Admin link, page
- Admin breadcrumb title at 18px, not page-title size
- Admin breadcrumb is its own body-size header
- Admin breadcrumb beats the global 29px h1 rule
- Admin breadcrumb at Backstage's page-bar size (14px)
- Admin sub-pages use Backstage's own page header
- Coordinate tree scrolls sideways, names stay on one line
- Name each naming token in its row
- Naming panel full width under the config table; dark-mode level badges
- Hebrew mirrors translated pages again; Admin settings stays left-to-right
- Swagger wording matches config-api; Try it out reaches the dev backend
- Swagger schemas are config-api's models, not helpers
- Swagger models and fields carry FastAPI-style titles
- Cap quota limits at the int4 maximum
- Notify the requester when a decision ends the request
- Clear stale quotas on project switch
- Validate quota limits and keep drafts across filtering
- Only the requests plugin writes quotas
- Keep internal requests off Argo, match nested groups
- Show what an internal request applies, no Argo re-check
- Quota in the nav, admin table lists every project and location
- Clearer quota management rows
- A 0 quota limit shows as a faint placeholder
- Flag a quota decrease instead of showing it as success
- Change-quota limits prefill on first load, current beside each input
- Keep the quota limits box while another location loads
- Quota limits are whole numbers and never below what is in use
- Quota usage is stored whole and non-negative
- Round usage already stored up to whole numbers
- A quota limit's error replaces its used caption
- Centre the page bar's actions vertically
- Centre labels in Backstage UI buttons
- Collapsed-rail picker overlap, LTR JSON and quota table in Hebrew, quota ring fill
- Smoother quota ring fill; locked Admin row is just a greyed select
- Quota rings fill twice as fast (0.3s)
- Sidebar visibility — space the changed badge, set the buttons apart, smoother preview slide
- Sidebar preview columns stay aligned when a title or entry wraps
- Admin settings cards line up their header rules and links
- Admin settings cards end at their last link
- Show projects without the PLATFORM_ prefix in quota screens
- Home page projects are the user's groups in namespace default
- Hebrew range labels, add Last year, All for any time
- Let the template form use the full card width
- Highlight only New request on its pages when it has a sidebar item
- Pass no resource rather than null to the back link

### Removed

- Drop the location heading from the quota card
- Drop the box around the quota limit inputs
- Drop the New limits heading from the quota field
- Drop Admin › Projects; line the page bar up with the page

## [1.10.0] - 2026-12-09

### Added

- Improve Pluto UX and enable cleanup
- Improve request catalog and team membership UX
- Polish Pluto navigation and request experience
- Show related Argo workflows in request graphs (#30)

### Changed

- Improve template return navigation and request catalog readability
- Refine Pluto button sizing and page layouts (#31)

### Fixed

- Use browser-resolvable local OIDC host
- Allow local Pluto frontend CORS origin
- Allow dev frontend as auth popup origin
- Expose cleanup in local frontend config
- Make Pluto buttons visibly interactive
- Pass lint type and test checks

## [1.9.1] - 2026-11-30

### Added

- Discover orphaned resources and gate DELETE workflows
- Add catalog identity pickers

### Changed

- Initial commit
- Adjust sidebar sign-out and admin group membership

### Fixed

- Resolve PR validation failures
- Consistent template form labels, stepper numbers and catalog identity pickers (#29)

## [1.9.0] - 2026-11-29

### Added

- Add AI chat and streamline platform navigation

### Removed

- Drop hidden branch values from template forms

## [1.8.2] - 2026-10-14

### Fixed

- Release version collision (#26)

## [1.8.1] - 2026-10-13

### Fixed

- Avoid existing version tags (#25)

## [1.8.0] - 2026-10-13

### Added

- Adjusted UI to be more friendly, changed font, bigger font, notfication bell, adjusted requester on requests page to display the display name instead of name, added start-over button on the requests page, reformated the way the notifcation is built, added support for 'awiting input' to diplsay the team name
- Improve request navigation and repeat workflows
- Changed font, added new styles and links
- Added new UI Features (#23)

### Fixed

- Register notifications frontend plugin
- Clarify approvals and improve home dashboard

## [1.7.0] - 2026-10-08

### Added

- Added feature to see who the requester waiting for
- Added feature to requester to see which team needs to approve their request

### Changed

- Blank space

## [1.6.2] - 2026-10-01

### Fixed

- Suspend gate visibility (#19)

## [1.6.1] - 2026-08-25

### Fixed

- List the pluto card in the chart's home sections (#18)

## [1.6.0] - 2026-08-25

### Added

- Maintenance mode, security updates, and six fixes (#17)

## [1.5.1] - 2026-08-23

### Fixed

- Grafana config and nested example (#16)

## [1.5.0] - 2026-08-19

### Added

- Cascading select fixes, tree polling, and the Egyptian potion (#15)

## [1.4.0] - 2026-08-19

### Added

- Forms potions grafana cards (#14)

## [1.3.0] - 2026-08-17

### Added

- Search field and team approvals (#13)

## [1.2.0] - 2026-08-16

### Added

- Changed the UI themes (#12)

## [1.1.0] - 2026-08-14

### Added

- Platform UI tasks (#11)

## [1.0.1] - 2026-08-12

### Fixed

- Graph text and edit dialog (#10)

## [1.0.0] - 2026-08-11

### Added

- Pass the owning service team to Argo as << ownerGroup >>
- Declare the schema's blind spots and make the namespace configurable
- Forward request params to Argo as named parameters
- Show resource titles, and every resource a request created
- The ref helpers and schema declarations themselves
- Example templates for param forwarding and multi-resource results

### Fixed

- Tell everyone who can approve that a request needs approval
- Stop graph labels overflowing, bound the catalog graph, unstyle the task page

## [0.5.0] - 2026-08-11

### Added

- Configure template header images at runtime
- Show params that are serialised JSON as subtrees
- Theme the catalog graph, and one starfield across every graph
- Traversal, dagre layout and url state for a catalog graph
- Replace the catalog graph with a React Flow one
- Shared graph direction picker, and export the layout helpers
- Direction pickers on the relations and workflow graphs
- Offer APIs, catalog import and the visualizer to admins only

### Changed

- Bump appVersion off 0.1.0
- Minimal starfield, and an Explore graph button on the card
- Centre the starfield, and share the accent hover with the new button
- Declare the catalog graph dependencies
- Force the edge label backing over react-flow's own stylesheet

### Fixed

- Update every icon link, and match the sidebar tile
- Size the empty-state sprite at 2x, not 1.5x
- Antialias sprites, follow the accent in forms, unclip JSON
- Style card headers by classes production keeps
- Style only what a production build keeps
- Anchor the picker to a corner, and stop it snapping on drag
- Recolour secondary controls, restore the loading cells, tree the params
- Only offer the raw/parsed toggle when there is something to parse
- Stop the picker following a hover, and selecting text mid-drag
- Recolour the last controls still using the frozen palette
- Put the highlighted graph node back on the picked accent
- Show the stars, link to the catalog graph, drop its sidebar entry
- Distinguish the rooted graph node from its children
- Keep an unbounded depth, and darken the edge labels
- Restore the app visualizer's graph styling
- One edge per node pair, and handles that follow the direction
- Put the workflow direction picker in the card header
- Declare platform-ui's missing deps and clear the lint errors

## [0.4.1] - 2026-08-10

### Fixed

- Load one production overlay, not two
- Package the migrations directory

## [0.4.0] - 2026-08-09

### Added

- Status text colours as light/dark pairs, with a contrast guard

### Fixed

- Parameterise the pod securityContext
- Set command, not just args, or the entrypoint mangles argv
- Make the image runnable under an arbitrary uid
- Make status text legible in dark mode

## [0.3.0] - 2026-08-08

### Added

- Ship Pixelify Sans in place of Silkscreen
- Render the pixel face as Pixelify Sans

### Fixed

- Exclude docs and merge commits, and stop eating features
- Re-derive the type scale for a narrower pixel face
- Keep the tour dialogue off the element it is describing

## [0.2.0] - 2026-08-08

### Added

- Merge resource edits over the full document
- A request can name many resources
- Platform:request:submit accepts resourceNames
- Show every resource a bulk request names
- Resolve every resource of a bulk request into << resourcesJson >>
- Send resource data to the delete workflow and preview it
- Give the example resource nested and typed data
- Bulk-delete workflow and its software template
- Clamp and parse helpers for the picker position
- Drag the colour picker anywhere on screen
- Remember where the picker was dragged to
- Rattle the potions while the picker is dragged

### Fixed

- Distinguish an unresolvable resource from an empty one
- Edit the whole resource document, not just its scalars
- Emit resourcesJson data as an object, not a JSON string
- Guard the batch refusal against regression
- Follow the system theme when none has been chosen
- Fail the request when its workflow cannot be submitted
- Capture the pointer only once a press becomes a drag

## [0.1.0] - 2026-08-07

### Added

- Add the pixel sprite set and its rect renderer
- Draw the mark and favicon from the pixel sprite grid
- Self-host Silkscreen and square the design tokens
- Saturate the palette with a verified per-scheme foreground
- Pixel treatment for buttons, cards, inputs and dialogs
- Pixel sidebar with an active-row marker
- State sprites beside the status badges
- Step-based animation for running and settled states
- Ambient CRT texture, bobbing empty states and a blinking caret
- Dress the native Backstage pages and make the sidebar draggable
- Soften the geometry and mark native titles with the caret
- One pixel face everywhere, not just on chrome
- Ancient Greek pixel art on the template headers
- Glob a drop-in branding folder at build time
- Generate cycling template-header CSS from an image list
- Use supplied images as template headers, cycling across cards
- Add the EXPIRED terminal state
- Pure retention planner with per-state windows
- Store operations to expire and delete stale requests
- Scheduled retention task with dry-run
- Colour template header text from the image behind it
- Merge request retention and the header/dialog fixes
- Ship the hellenic template header images
- Loading indicators march in cells instead of easing
- Menu cursor on table rows
- Square pixel scrollbars
- Dither tints instead of alpha washes, and fix badge contrast
- Double-framed command windows for dialogs and the picker
- Dither-wipe dialogs in like a scene change
- Amphora, key, laurel, helm and torch sprites
- Approval progress as a counted segmented bar
- Three cycling scenes in the built-in header art
- Press start on the sign-in gate
- Optional fantasy screen names behind a branding flag
- Tab ticker while a request is in flight
- Arcade-panel empty states
- Konami code easter egg
- Turn on the fantasy screen names
- Approve and resume a suspended workflow step
- Provision With Review — a clickable suspend-gate example
- Stop action, and suspend fields described by the workflow
- The colour picker is a shelf of potions
- Turn the fantasy screen names back off
- Merge the 8-bit flare pass and the suspend approval gate
- Record recently visited pages per user
- Recently visited card on home
- Favourite templates card on home
- Quickstart step definitions
- Quickstart tour, once per user and replayable
- Rupee and creature sprites
- Workflow progress from leaf nodes only
- Experience bar with level-up and game-over
- Tour button opposite the title, and a home grid of equals
- The experience bar reads status, not the picked accent
- Open the catalog on Resource instead of Component
- Merge the home, quickstart and experience-bar pass
- Helm chart for production, and close a guest-auth hole

### Changed

- Build the product instead of the deleted stack
- Commit with plain git instead of the Gitea contents API
- Lift provisioning out of the plugin wiring
- Adopt the checks + release-pr + release-manual pipeline
- Style Backstage components through the theme, not hashed classes
- Stop tracking specs/
- Commit the specs/ ignore rule
- Split deploy into prod and dev, and say so in the README

### Fixed

- Make yarn lint:all pass so CI can run it
- Unbreak the image build after the cleanup
- Caret placement, heading scale, and pixel-art template headers
- Refuse a retention window shorter than a day
- Single-bordered native buttons, and readable header titles
- Round the dialog surface so popups match the cards
- One colour picker per screen
- Step the workflow graph edges and respect reduced motion
- Real stars on the tour button, sidebar-style hover, wider standing requests
- Replace the tone ternary with a lookup
- Keep the backend bearer token and session secret out of git
- Stub the bundler-only branding glob under Jest
- Lowercase the image name before tagging
- Make the branding glob parseable by Jest and analysable by rspack
- Pin the MkDocs toolchain so setup-python has a cache key
- Make the release App optional, and give the manual release permissions

### Removed

- Drop unused dependencies and dead config
- Drop the DisabledSecretStore null object
- Drop the unused MinIO service

## [0.0.0] - 2026-08-03

### Added

- Fastapi skeleton + healthz
- Db session + alembic baseline
- Vite+headless skeleton, router, api client
- Keycloak jwt validation
- Principal + group→role rbac
- Rbac fastapi dependencies + /api/me
- Oidc pkce login, route guard, role gating
- Status model + failed-step extraction
- Submit + get client
- Watch stream + proven failed-step reporting
- Resource index model
- Ownership resolution
- Git sync worker
- Git webhook + reconcile
- Rbac-filtered catalog api
- Resource list + detail
- Request + audit models
- Approval policy engine
- State machine + policy-satisfied guard
- Approver authz + admin bypass
- Payload validation + staleness
- Request api
- Request form + approval queue
- Workflow binding + param map
- Approved->submit executor
- Watcher + failed-step persistence
- Reindex on success
- Status api + live node tree
- Trigger submit+watch on APPROVED
- Model + service
- Event -> recipient mapping
- Sse stream + pg fan-out
- Notification center
- Definition model + pinned versioning + retire guard
- Shared schema form renderer + formalize E05/E06 seams
- Groups picker
- File upload -> artifact repo
- External-api option source poller
- Onboarding approval lane
- Service builder + onboarding queue
- Auditor role + audit views
- Dashboard aggregation apis + management actions
- Resilience — startup reconcile + stuck-workflow timeout
- Otel observability + secret-safe structured logs
- Admin dashboard
- Accessibility pass
- Wire SPA auth glue for browser login
- Docker-compose stack + Keycloak realm + seed catalog
- Run scripts, README, and authenticated API smoke test
- Role-aware navigation shell
- Theme system + switcher
- Modern restyle across all pages
- Clickable home cards + request entry points (New request CTA, type picker, per-resource Request update/delete)
- Manifest schema + parser + type assignability
- Function block model
- Derive service-block manifests
- Registry + admin-gated blocks api
- Seed v1 built-in function blocks
- Block-onboarding screen
- Graph model + validation
- Wave grouping
- Emit build-json.j2
- Emit workflowtemplate (per-verb)
- Generate() orchestration + recursion
- Generate preview endpoint
- Graph types + block/generate client
- Graph palette + canvas
- Node inspector
- Per-verb graph tabs
- Live generated preview
- Definition graphs + generated
- Compose+regenerate on save
- Opt-in verbs + editable + versioned
- Drift detection vs pinned versions
- Review generated yaml + print-for-git
- Jinja render/resolve engine
- Api-call + secretRef
- Json-extractor + set-value
- Git-commit
- Argo wrappers + runner image
- New-block form (structured manifest_json), logout returns home, approved onboarding makes type requestable (available endpoint + form derived from graph request fields), onboarding review shows generated WorkflowTemplate + jinja
- Block manifest entrypoint (templateRef.template)
- Block form IO type choice boxes + entrypoint + edit existing
- Richer example resources with payload + mapping (orders-db, audit-logs)
- Resource edit (prefilled JSON) → UPDATE approval, delete → DELETE approval
- Import entity screen — upload JSON, choose type → CREATE approval
- F3 groups registry (JSON/CSV import) + projects mapped to a group
- F3 admin Projects + Groups panels
- Emoji icon picker for block creation (searchable grid) replacing the free-text icon field
- Per-service id_field + id-field-options endpoint
- ID-field choice box in the graph builder
- Add resource dependency-graph endpoint + demo seed refs
- Scaffold create-app shell (Backstage 1.53, yarn 4)
- Docker stack (postgres, keycloak, gitea, minio) + backstage OIDC client
- Seed gitea catalog + templates repos
- Kind cluster + argo workflows + seed templates
- Keycloak OIDC sign-in + postgres backend
- Ingest catalog resources + templates from gitea
- Custom platform theme (indigo/violet, light+dark)
- Backstage-up/down orchestration + README
- Shared request/approval types + permissions
- Pure approval state machine (policySatisfied + applyDecision)
- Knex-backed RequestsStore + 0001_init migration
- HTTP router with permission checks + workflow hook
- Wire platform-requests plugin, drop TodoList example
- RBAC permission policy + seeded users/groups
- Frontend plugin (queue + detail + approvals)
- Submit + poll Argo on approval, gate request completion
- Platform:request:submit action + demo template
- Pure generator for Scaffolder template + Argo WorkflowTemplate
- Gitea + argo-server publisher
- Router, plugin wiring, backend registration and config
- Service Builder UI + publisher fixes (basic-auth, POST-create)
- Edit/delete via approval + catalog-writer
- Native notifications + Argo workflow DAG view
- Allow admins + service-owners to self-approve
- Modern shadcn-flavored theme + Platform logo
- Shadcn design layer + live color-scheme picker
- Custom shadcn nav replacing the Backstage sidebar (as a plugin)
- Single platform-ui plugin + reskin native Backstage pages
- Polish nav (collapsible, aligned, stylish), calmer palette, bui accent
- Reskin native graphs + fix hashed-class selectors
- React-Flow-style graphs (dark canvas + dots), smaller nodes, compact headers
- DynamicSelect — API-driven choice box with configurable polling
- DynamicSelect as a Scaffolder field extension
- DynamicSelect field can call APIs via the Backstage proxy
- Shadcn React Flow relations graph card (replaces catalog-graph)
- Add ArgoSubmitSpec type + request fields
- Persist argoSubmit spec + workflow namespace
- Configurable submit with ${{ token }} resolver
- Wire per-request submit spec end-to-end
- Configurable home page, TechDocs, richer Argo action schema, theme fixes
- Greek-temple logo glyph instead of a plain color block
- Edit/delete resources inline on the entity page
- Per-team service-owner approvals (template owner = service owner)
- My requests / For approval tabs + scoped visibility
- Session restore on refresh, 3rd "All requests" tab, filter + sort
- Show timestamps (created column + created/updated + approval times)
- Generate templates to current standards (owner, annotation, argoSubmit)
- Status-change notifications + created-resource link from workflow output
- Resource Data tab with a collapsible JSON tree
- << resourceData >> token + per-verb update/delete workflow config
- Resource-data ref supports dir:/url: prefixes (like techdocs-ref)
- Resolve resource/data file paths from the annotation (any layout)
- Move users to LDAP; Keycloak federates + Backstage ingests them
- Route Argo REST calls through a configurable Backstage proxy
- Step 1 — SecretStore interface + Kubernetes impl + config + RBAC
- Steps 2-8 — wire per-request Secret lifecycle end to end
- Register a Secret scaffolder field + wire the postgres example live
- Add secrets.schema to the provision-postgres example
- Eye-icon show/hide toggle on the Secret field
- Read the catalog from Bitbucket Data Center in production
- Rotate the envelope key without re-encrypting
- Configurable platform mark and tab icon
- Ship a Poseidon trident mark and wire it up

### Changed

- Initial planning docs + gitignore
- Containers, k8s dev deploy, CI pipeline
- Track empty package __init__
- Jsonschema type stubs + is_stale nullable sha
- Dedupe CI, remove dead BFF-session-cookie scaffolding
- Unify node inputs under input_bindings in the generator
- Unify inputs in the graph inspector into one Inputs section
- Resource detail: form view + raw-JSON toggle + dependency graph
- Resource form/raw toggle + dependency graph + id-field choice box
- Dependency graph: include parents (bidirectional traversal + signed layout)
- Use << token >> delimiter for submit templating
- Make the reskin upgrade-resilient (stable hooks + companions)
- Lint clean the secret-lifecycle files (eqeqeq, no-nested-ternary, useless-ctor)
- Ignore the Backstage dev-server log

### Fixed

- Run alembic upgrade head via initContainer before BFF starts
- Enforce aud/iss, in-memory token store, jwks kid refresh
- Accurate failed-step — ignore recovered retries, deterministic multi-leaf choice
- Validate N_OF_M n, scope read endpoints, real staleness re-confirm, 409 on non-pending
- Live-Argo end-to-end acceptance (skipped without cluster)
- Exactly-once submit via deterministic workflow name + AlreadyExists handling
- Short-lived SSE replay session, id-only durable pg_notify, redact access_token in logs
- Upload size pre-check (413), declare boto3, version-pin execution binding
- Clear mypy debt (E04 catalog + E08 fields/onboarding)
- Mypy-clean overview aggregation
- Auditor strict read-only, ownership validation, axe table coverage, safer stuck-timeout, rm .DS_Store
- Playwright browser verification of login + core flows
- Scope vitest to src/, exclude playwright e2e specs
- Client-side <Link> navigation so in-memory token survives resource/request/notification clicks
- Pre-paint theme script (no FOUC) + e2e specs for resource-click regression and redesign/theme verification
- Validate OutRef targets exist (clean error, no KeyError) + cleanups
- Parse-safe generate endpoint, request-field + main-body wiring, node deletion
- Assert zero-verb definition is rejected
- Assert set-value sandbox blocks real escape payloads
- Graph editor loads blocks from API + live generate round-trip
- /edit returns clean error (not 500) on non-GenerationError generation failures
- Align node input/output handles with labeled rows, enum config/literal as choice box, request fields in a sub-tab
- Draggable nodes, canvas fills column height (aligned with sidebars), theme React Flow canvas/controls/attribution/handles to the motif
- Map-input sub-editor uses isBinding (not 'kind' in v) so a body key named 'kind' isn't hidden
- Keep CORS headers on unhandled 500s so failed fetches surface as HTTP errors, not browser NetworkError
- NetworkError regression (no failed /api fetches) + scope stale Resources nav selector
- New-block form, logout→home, onboarded type available to request
- Block edit + choice-box types, admin projects/groups panels, resource edit/delete + import entity
- Dedupe platform-rbac module registration
- Shrink graph nodes (cap zoom-to-fit)
- Dependency graph svg fills its canvas (no smaller inner box)
- Custom themed sign-in page + home table overflow
- Scroll wide tables instead of clipping them
- Portal dialogs to body so they aren't trapped behind the graph
- Checkout service-owner fixture (user sam, team checkout, template + workflow)
- Read workflow output from node outputs, not just global
- Expose resource-ref as a global workflow output (globalName)
- Show owner team as bare name, not group:namespace/name
- Edit reads/writes resource data from the annotation or the yaml
- Use inline SVG for the eye toggle so it can't render invisibly
- Rename custom secret field to PlatformSecret to beat the built-in
- Generate the tab icon from the built-in glyph too

### Removed

- Drop roles + RBAC policy mode; make admin/auditor groups configurable
- Remove catalogWriter; workflows own Git; resource-data is a file ref
- Remove the service builder plugins
- Delete the legacy pre-Backstage stack

<!-- generated by git-cliff -->
