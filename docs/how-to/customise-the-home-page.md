# How-to: customise the home page

The homepage greets the signed-in user and shows their platform projects above
the configured dashboard cards. The greeting uses the directory display name
from the Backstage User entity when available, with the sign-in profile and
account name as fallbacks. Names can use Hebrew, English, or both.

## Configure project onboarding

Backstage reads the signed-in user's group ownership references from the
existing directory integration. The dashboard displays group names beginning
with `PLATFORM_`, matched without regard to case. When available, it shows the
group's directory display name.

For users without platform projects, **Create a project** opens the request
template list with the text filter `platform project`. **Join an existing
project** opens the list with the text filter `member`, which also finds
`members`. Users can change the filter and select the template they need.

Set `platform.home.createProjectUrl` or `platform.home.joinProjectUrl` to
override a shortcut. When the join override opens a specific local Scaffolder
form, Pluto prefills the `member` parameter with the signed-in user's catalog
reference, for example `user:default/gaia`. Set
`platform.home.joinProjectUserField` to use a different parameter name or
`platform.home.joinProjectUserValue: username` to send a bare username.
The default filtered list does not carry member data into the selected form.

The development LDAP fixture uses team names like `checkout`, so it shows the
no-project state by default. Search results depend on the templates published
to the catalog.

## Choose the cards

```yaml
platform:
  home:
    title: Welcome to Pluto
    subtitle: Start and track infrastructure requests, or review requests that need your input.
    sections:
      - quickActions
      - awaitingCleanup
      - standingRequests
      - pendingApprovals
      - favouriteTemplates
      - pluto
    maxItems: 8
```

`sections` is an explicit list, so **a card missing from it is not rendered**.
That includes new cards after an upgrade: add the key or it will not appear.

| Section | Shows |
|---|---|
| `quickActions` | makes the **Requests** card on Home clickable |
| `ownedResources` | a count and summary cards for catalog resources you own |
| `standingRequests` | your requests still in flight |
| `pendingApprovals` | requests you may decide |
| `awaitingCleanup` | a prominent notice for cleanup requests pending approval |
| `recentlyVisited` | pages you opened, newest first (5) |
| `favouriteTemplates` | up to 6 starred templates under **Requests → My requests** |
| `pluto` | decorative planet in the Requests card |

Cards follow the configured order in a responsive grid. The **Requests** card
sits below the greeting and project memberships. The cleanup notice spans the full width above the request
queues by default. My resources and Recently visited are optional sections.
The open requests card shows a message when there are no open requests.
Reviews, resources, and cleanup appear when they have items or a status to
report. Team approval work is available
from the Requests page's **For approval** tab, including both initial approvals
and suspended workflow inputs the current user may handle.

## Recently visited and favourites

Neither needs enabling beyond the section key.

- **Recently visited** records a page about a second after you land on it,
  deduped by path so a page you bounce through repeatedly does not crowd out
  others. Home itself and the sign-in handshake are not recorded. Template
  pages are omitted from the Home card.
- **Favourite templates** reads the same stars the Create page already writes.
  Star a template there and it appears under **Requests → My requests**. There is no separate favourites
  list to maintain.

Both are stored **per user** in the user-settings backend, not in the browser,
so they follow the person to another machine. That requires
`@backstage/plugin-user-settings-backend` in the backend (it is registered by
default in `packages/backend/src/index.ts`).

## The quickstart tour

The tour runs **once per user** and can be replayed from **Take the tour**,
at the top right of Home.

It is versioned rather than a boolean: raising `QUICKSTART_VERSION` in
`plugins/platform-ui/src/quickstart/steps.ts` offers a materially changed tour
again, exactly once, without a migration.

Steps are data in the same file:

```ts
{
  id: 'requests',
  selector: '.sc-nav-item[href="/requests"]',
  title: 'Requests are the record',
  body: 'Every request waits for an approver, then runs a workflow…',
}
```

A step whose `selector` matches nothing is **skipped** rather than shown
framing empty space, with a warning in development. If you restyle something a
step points at, that is where you will hear about it.

That also makes a step safe to point at something only some people have: the
assistant step targets `.platform-ai-launcher`, which exists only when
`aiChat.model` is configured, and everyone else simply does not see it. Give
each new `title` and `body` a Hebrew entry in
`plugins/platform-ui/src/language.tsx`, or Hebrew users get the English.

## Change what the catalog opens on

Not home, but the same kind of change — the catalog defaults to Component and
this platform is mostly Resources:

```yaml
app:
  extensions:
    - catalog-filter:catalog/kind:
        config:
          initialFilter: resource
```

See **[Configuration keys](../reference/configuration.md)** for the rest of the
filter extensions, which work the same way.
