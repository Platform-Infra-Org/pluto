# Explanation: per-team RBAC

Access control has two independent layers. Keeping them separate is the key idea.

## The gate vs. the policy

- **The gate** answers *who may approve at all*: a platform **admin**, or a member
  of the request's **owning team**. Enforced in the state machine, which has the
  request's `ownerGroup`.
- **The policy** answers *how many* of those allowed approvals are needed: `SINGLE`
  or `N_OF_M`.

A regular user can't approve someone else's team's request even if they're allowed
to approve their own team's — the gate is per-request.

## Service owner = template owner

"Which team owns this?" is answered by **template ownership**. A request's
`ownerGroup` is resolved at creation from the `spec.owner` of the Scaffolder
template for its `resourceType` (matched by the `platform.io/resource-type`
annotation). CREATE, UPDATE and DELETE all resolve the *same* template owner — so
a team that owns a type owns everything done to instances of it.

If no owning template is found, the request is **admin-only** (a safe default).

## Admins and auditors are just groups

There are no elaborate roles. Two configurable group lists
(`platform.rbac.adminGroups` / `auditorGroups`) decide:

- **admin** → bypasses the gate, sees all requests, and is the only one who
  may write to the catalog directly (register or unregister a location, create
  or delete an entity);
- **auditor** → read-only (the permission policy denies create/approve/delete);
- everyone else → scoped to their own + their teams' requests.

Everything else is a **raw group membership** check (`ownerGroup ∈ your groups`),
sourced from LDAP. We deliberately removed a separate "role" indirection because it
was a 1:1 rename of two groups and bought nothing.

## Visibility follows the same rule

`GET /requests` is scoped server-side: admins see everything; others see their own
requests plus their teams' — owned by the team, or carrying a suspend step that
named the team as its `platform.io/approver-group`. The three request tabs are
views over that scoping: **My** is the caller's own; **All** is the team scope;
**For approval** (`scope=actionable`, also the home card) is what is waiting on
the caller — pending requests they may approve and suspend steps they may
resume, decided by the same functions the approve and resume routes enforce.

## Notifications follow the same rule

"Approval needed" goes to **everyone the gate would let approve**: the configured
`platform.rbac.adminGroups` plus the request's `ownerGroup`, deduped — an admin
who is also on the owning team is notified once. The list is resolved once at
plugin start and handed to the notifier, so the recipients cannot drift away
from the gate by being read from config twice.

An admin-only request (no owning template found) has no `ownerGroup`, so it
notifies the admin groups alone. A suspend step notifies admins and whoever may
resume it — its named group, or the owner if it names none — and the owner is
not told about a step another team answers. Decisions and terminal outcomes go
to the requester only.

Notifications are **best-effort**: a failure is logged and never breaks the
request flow. That is worth knowing when they appear not to arrive — check the
backend log, not the request state.

## The sidebar is decluttering, not access control

Operator tools are offered to admins only — **APIs** (`/api-docs`), **Register
Existing Component** (`/catalog-import`), **Visualizer** (`/admin/visualizer`)
and **Maintenance** (`/admin/maintenance`), all linked from **Admin settings**.
They are operator tooling, and a self-service user has no errand that starts
there. The list lives in `plugins/platform-ui/src/navVisibility.ts`, and the
admin test is the same group membership the backend policy uses.

This is a *sidebar* rule and nothing more. Each route still resolves if it is
typed into the address bar, and it is meant to: what may actually be done on a
page is decided by the permission policy on the backend, which is the only
check a URL cannot walk around. Hiding a link declutters; it never protects.

That is why **Register Existing Component** is also closed on the backend: the
policy denies catalog writes (`catalog.entity.create`/`delete`,
`catalog.location.create`/`delete`) to anyone who is not an admin. In Pluto the
catalog is written by the git-ops workflow, so a person writing to it directly
is an operator fixing something by hand. The same rule keeps those writes out
of reach of MCP clients, which act with the signed-in user's permissions; and
`/api/mcp-actions/v1` exposes only read-only tools in the first place
(`backend.actions.pluginSources`: `auth` and `ai-chat`).

## Where it could go further

Service-owner scope is currently flat per type — any owning-team member can
approve any request for that type. The *designed* `COMPOSITE` policy (in the graph
builder) extends this to require approvals from the owners of the specific
services a composite is built from, in an admin-chosen count/order.
