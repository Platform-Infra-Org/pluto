# How to author a software template

Goal: add a new requestable resource type by writing a Scaffolder template that
files a request and submits an Argo workflow.

## 1. Create the template file

Add `templates/<name>/template.yaml` to the software-templates repo. The minimum:

### Template catalog tags

Pluto groups the template catalog by category, then operation. Keep the first
three `metadata.tags` in this order: operation (`create` or `delete`),
category (`vm`, `db`, `ad`, or `general`), and resource (for example
`virtual-machine`, `postgres`, or `git-resource`). For example:

```yaml
metadata:
  tags:
    - create
    - db
    - postgres
```

The catalog shows category-operation sections such as `DB / Create` and
`DB / Delete`. Additional tags can follow the first three.

### Catalog user and group selectors

For fields that should select Catalog identities but submit only the entity's
short name, use Pluto's `CatalogUserPicker` or `CatalogGroupPicker`:

```yaml
parameters:
  - title: Project membership
    properties:
      member:
        type: string
        title: User to add
        ui:field: CatalogUserPicker
        ui:options:
          showCatalogOnlyToggle: true
      group:
        type: string
        title: Platform project
        ui:field: CatalogGroupPicker
        ui:options:
          showCatalogOnlyToggle: true
```

The user selector displays the Catalog username; the group selector displays
`spec.profile.displayName` or the catalog title (falling back to its entity
name). Both form values are simple names such as `gaia` or `platform`. Both
selectors only include entities from the `default` namespace. With
`showCatalogOnlyToggle: true`, each field has a switch that is on by default
and restricts entry to catalog choices; switch it off to enter free text.
Choose a different visible label per field with `displayField`. Supported
values are `metadata.name`, `metadata.title`, `spec.profile.displayName`, and
`entityRef`. If the selected property is missing, the picker falls back to the
entity's display name or short name. This changes only the option label; the
submitted value stays `metadata.name`.
Forward those values from the template's submit step in the usual way, for
example
`params.member: ${{ parameters.member }}`.

For example, to show a user's Catalog display name instead of their username:

```yaml
member:
  type: string
  title: User to add
  ui:field: CatalogUserPicker
  ui:options:
    showCatalogOnlyToggle: true
    displayField: spec.profile.displayName
```

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: my-thing
  title: My Thing
  annotations:
    platform.io/resource-type: my-thing          # ties requests back to this template
  # verb-update / verb-delete annotations enable edit/delete (see below)
spec:
  owner: group:default/<team>                     # THIS team owns approvals
  type: database                                  # the Create page category
  parameters:
    - title: Details
      required: [name]
      properties:
        name: { type: string, title: Name }
        size: { type: string, title: Size, default: small }
  steps:
    - id: submit
      action: platform:request:submit
      input:
        resourceType: my-thing
        resourceName: ${{ parameters.name }}
        kind: CREATE
        params:
          size: ${{ parameters.size }}
        resultOutput: resource-ref                # workflow output → linked on the request
        argoSubmit:
          namespace: argo
          workflowTemplate: git-ops               # the shared create/update/delete workflow
          entrypoint: create
          parameters:
            name: "<< resourceName >>"
            type: "my-thing"
            owner: "group:default/<team>"
            data: "<< paramsJson >>"
  output:
    links:
      - title: Open request
        url: /requests/${{ steps.submit.output.requestId }}
```

To change something inside Backstage instead of running a workflow (today
only `quota:set`, see `change-quota`), replace `argoSubmit` with
`internalAction: { name, params }`. It is CREATE-only, cannot be combined with
`argoSubmit` or cleanup, and only a platform admin can approve it: approval runs
the action in-process and the request goes straight to `SUCCEEDED` or `FAILED`.
Whatever the action returns on success is stored on the request as
`internalResult` — `quota:set` returns `{ before: { cpuCores, memoryGib,
storageGib } }`, the limits it replaced, which the request page shows as
before → after. `quota:set` and the `QuotaLimits` form field work only with
`platform.quota.enabled: true` (see
[Configuration](../reference/configuration.md#platformquota)). `quota:set` only
raises limits: a value below the quota at approval time fails the request.

Two templating layers meet here — keep them straight:
`${{ parameters.x }}` is **Scaffolder** (form input); `<< token >>` is resolved by
**the backend at submit time**. See **[Submit tokens](../reference/tokens.md)**.

### `spec.type` is the Create page category

`spec.type` is free text, and it is what the Create page's category filter
lists — the seed templates use `database`, `service`, `git`, `bulk` and `demo`.
Pick the family the template belongs to, not a name unique to this one
template: a category with a single member filters nothing. Backstage renders it
capitalised, so prefer a single lowercase word (`database`, not
`managed-database`, which shows as "Managed-database").

It is **not** `platform.io/resource-type`. That annotation is what resolves the
owning team, and therefore who may approve a request — two templates claiming
the same one can hand approval rights to the wrong group. `spec.type` has no
effect on approvals, resolvers, RBAC or the request lifecycle; it is a label for
humans browsing the Create page. Several templates may share a category while
each keeps its own resource type.

### Your own workflow: no `parameters` block at all

Every request param is forwarded to Argo as its own named parameter, so a
workflow of your own needs no wiring — just declare the fields it reads:

```yaml
# in the WorkflowTemplate
arguments:
  parameters:
    - { name: size, value: "small" }   # ← the request's params.size
```

```yaml
# in the template — nothing to say
argoSubmit:
  namespace: argo
  workflowTemplate: my-thing
```

`git-ops` above is the other shape: it consumes the whole param set as one
`data` blob (which becomes the resource's data file) rather than field by field,
so it names `data: "<< paramsJson >>"` explicitly and ignores the forwarded
parameters. Anything named in `parameters` wins over the forwarded value of the
same name; `forwardParams: false` suppresses the forwarding entirely. See
**[Submit tokens](../reference/tokens.md)** for the coercion rules.

### Show workflows launched by a workflow

Pluto's request graph can follow separate Argo Workflows created by a
dispatcher or a provisioning step. In the same namespace, Pluto groups
Workflows whose `metadata.labels.run_id` matches the non-empty `run_id` on
the request's root Workflow. Pluto generates a unique `run_id` for each
submission unless the template's Argo submit spec supplies one. A launcher can
copy it to its children with `run_id: "{{workflow.labels.run_id}}"`. Without
launcher metadata, Pluto shows the matching Workflows alongside one another.

Workflows may also be linked using `platform.io/root-workflow-uid` on the
child Workflow objects. For children of the root, Argo's
[`{{workflow.uid}}` variable](https://argo-workflows.readthedocs.io/en/release-3.5/variables/)
provides the value for the root label.

```yaml
metadata:
  labels:
    platform.io/root-workflow-uid: "{{workflow.uid}}"
  annotations:
    platform.io/parent-workflow-uid: "{{workflow.uid}}"
```

When one child launches another, pass the original root UID through and reuse
it for `platform.io/root-workflow-uid`. Set
`platform.io/parent-workflow-uid` to the immediate launcher's Workflow UID,
or use an Argo Workflow owner reference if the launcher already sets one.
To draw the connection from the specific step, set the child's
`platform.io/parent-node` annotation to the launching
`status.nodes[].id` or full `status.nodes[].name` in that parent. If the
launcher supplies only the Workflow UID, the graph connects at the workflow
level. Add the metadata when submitting each child, before it starts running.

For a launcher running in a container or script step, read the node ID from its
pod and copy the value into the child Workflow's `platform.io/parent-node`
annotation. [Argo initializes this pod annotation](https://github.com/argoproj/argo-workflows/blob/v3.5.11/workflow/controller/workflowpod.go#L148-L159).

```yaml
env:
  - name: PLUTO_PARENT_NODE
    valueFrom:
      fieldRef:
        fieldPath: "metadata.annotations['workflows.argoproj.io/node-id']"
```

The root Workflow drives the request's outcome. If a request should stay in
progress until all child work completes, the root must wait for the child
results and propagate their failures. Pluto reads the graphs from Argo, so
their availability after completion depends on Argo's retention and archive.

Pluto decides the request graph from labels only, never from Workflow or step
names. The Workflow carrying the request's `platform.io/request-id` is the
request's main Workflow, and it alone drives the request's status. Related
Workflows with the same request label are folded into its box, which carries the main Workflow's name.
Each resource Workflow, one that shares the main Workflow's `run_id` but has
no request label, gets a box of its own. Until the first resource Workflow
exists, the graph shows the main Workflow's own steps. The same labels work for
create, update and delete requests across resource kinds.
Failed resource runs open a tab below the graph with the failed Pod's recent
main-container logs. The Argo identity used by the Pluto backend needs
permission to read Pod logs in the workflow namespace, and the logs must still
be available to Argo.
Platform admins have two retries, and each names the Workflow it restarts and
asks for confirmation first. Both use Argo's retry operation, which reruns
failed steps in new Pods and retains successful steps.

- **Retry child workflow**, from a failed resource Workflow's box in the graph
  or its pod-log tab, retries that child only. Pluto verifies that Argo returns the same Workflow name and UID.
  It does not touch the main Workflow, so it does not change the request's
  status. A main Workflow that launches and waits for its children in one step
  has already failed with the child and stays failed.
- **Retry main workflow**, from the main Workflow's box in the graph
  (the box named after it, or its top step when it has no children) once it has
  failed, retries the main Workflow and moves the request back to in progress. A failed step that launches a child
  Workflow runs again and launches a new child; the earlier child stays in the
  graph. The request then follows the main Workflow to its outcome.

A child that carries `platform.io/parent-node` is marked *replaced* in the
graph when its launching step has run again since the child was created.
Without that annotation Pluto cannot tell which step launched a child, so the
earlier and the new child appear side by side.

For a manual test, install
`backstage/plugins/platform-requests-backend/test-fixtures/argo-retry.yaml`
in a test namespace and set the test request's Argo submit spec to
`workflowTemplate: pluto-retry-test` and `forwardParams: false`. The Workflow
service account needs permission to create and watch Workflows in that
namespace. Resume the approval step in Pluto and open both failed resource
tabs. Retry either child as a platform admin and compare its name and UID in
Argo before and after. Each child deliberately fails on every attempt.

### Worked examples you can run

Five templates in `deploy/dev/` exist only to demonstrate a mechanism, and all
are runnable against the dev stack:

| Template | Shows |
|---|---|
| **Param Forwarding (demo)** — `templates/param-forwarding-demo` with `argo/param-echo.yaml` | Five form fields mapped **once** under `params`, four of them reaching Argo with no second mapping. It names only `note` in `argoSubmit.parameters`, which collides with the form field on purpose, so one run proves both forwarding and precedence. The workflow writes nothing; it prints what it received, so the run log is the evidence — a number arriving as a string, an array as compact JSON, and a blank field absent rather than empty. |
| **Provision Git Resources (bulk)** — `templates/bulk-provision` with `argo/bulk-provision.yaml` | One request creating several resources, returning their names as a JSON array so the request page links to each. |
| **Coordinates (demo)** — `templates/coordinate-demo` | Five dependent `DynamicSelect` fields walking one tree: changing a parent clears the children it invalidates, a level with a single option fills itself, and all five share one request. Needs `platform.demoOptions: true`. See **How-to → Add a live (DynamicSelect) field**. |
| **Linux machine (demo)** — `templates/linux-machine-demo` with `argo/param-echo.yaml` | The assistant's complex request: two pages it drafts from chat — a group from `MyGroupsPicker`, dependent `DynamicSelect` fields walking one tree, and a required `PlatformSecret` admin password the chat never sees, so the request is finished on the creation page. Creates nothing. Needs `platform.demoOptions: true`. See **[Set up the AI assistant](set-up-the-ai-assistant.md)**. |
| **Linux array** — `templates/linux-array` with `argo/param-echo.yaml` | The same request with every machine in one required `machines` list instead of top-level fields. Creates nothing. Needs `platform.demoOptions: true`. |

The mapping lives in **one** place, the request's `params`:

```yaml
params:                          # written once
  region: ${{ parameters.region }}
  size: ${{ parameters.size }}
argoSubmit:
  workflowTemplate: param-echo   # no `parameters` block restating the above
```

One thing to expect when testing: a WorkflowTemplate's own
`arguments.parameters` are defaults, and a parameter you *stop* forwarding falls
back to its default rather than disappearing. The step still receives a value —
just the template's, not yours. Delete the default too if you want its absence
to be an error.

### File uploads

`ui:field: PlatformFile` puts a browser-picked file straight in S3 and gives
the form the object's path — the bytes never pass through Backstage:

```yaml
valuesFile:
  type: string
  title: Values file
  ui:field: PlatformFile
  ui:options:
    accept: .yaml,.yml,.json
  description: Uploaded to S3; the workflow receives the s3:// path.
```

Forward it like any other field (`valuesFile: ${{ parameters.valuesFile }}`
under `params`) — the workflow receives the value as an ordinary string:
`s3://<bucket>/<key>`.

It needs a `platform.uploads` block on the backend (bucket, region, `keyPrefix`,
`maxBytes`, `allowedExtensions`, `urlTtlSeconds` — see
[Configuration](../reference/configuration.md)) and three things on the S3 side:

- **CORS** on the bucket allowing `PUT` from the Backstage origin, with
  `Content-Type` and `Content-Length` in `AllowedHeaders` — the upload signs
  both, so a stricter CORS policy rejects the browser's PUT before it reaches
  the length check.
- The S3 endpoint added to `backend.csp.connect-src`, or the browser's PUT is
  blocked by Backstage's own CSP before it leaves the page.
- A lifecycle rule on the key prefix so an upload nobody ever submits (the user
  picked a file, then abandoned the form) eventually expires instead of
  accumulating forever.

A file is **not** a secret. Anything sensitive belongs in `ui:field:
PlatformSecret` instead, which encrypts it and keeps it out of params, logs and
Git — `PlatformFile`'s value is a plain S3 path, visible wherever the request's
params are.

### Repeating rows the user can duplicate

An array field gets a per-row copy button — which duplicates the row *with its
current values* — from one option:

```yaml
mounts:
  type: array
  title: Mounts
  ui:options:
    copyable: true
  items:
    type: object
    properties:
      path: { type: string, title: Path }
      readOnly: { type: boolean, title: Read only, default: false }
```

This is RJSF's own feature, not a platform field extension. Making **Add**
itself copy the previous row is not supported, and would remove the only way to
get an empty row.

## 2. Enable edit & delete

Add verb annotations so the resource's **Manage resource** card works. They point
at `git-ops` update/delete and pass the paths the backend resolves for you:

```yaml
metadata:
  annotations:
    platform.io/resource-type: my-thing
    platform.io/verb-update: '{"argoSubmit":{"namespace":"argo","workflowTemplate":"git-ops","entrypoint":"update","parameters":{"name":"<< resourceName >>","dataPath":"<< resourceDataPath >>","data":"<< paramsJson >>"}},"resultOutput":"resource-ref"}'
    platform.io/verb-delete: '{"argoSubmit":{"namespace":"argo","workflowTemplate":"git-ops","entrypoint":"delete","parameters":{"name":"<< resourceName >>","path":"<< resourcePath >>","dataPath":"<< resourceDataPath >>"}}}'
```

## 3. Set the owner = the approving team

`spec.owner` is the **service owner**: only that group (or an admin) can approve
create/update/delete requests for this type. Use a real LDAP group. See
**[Configure RBAC](configure-rbac.md)**.

## 4. Publish + pick it up

Commit the template to the software-templates repo, then register/refresh:

```bash
bash deploy/dev/gitea-seed.sh          # push the repo
# then refresh the templates Location:
curl -X POST .../api/catalog/refresh -d '{"entityRef":"location:default/platform-templates"}'
```

Your type now appears under **Create**.

## Prefer not to hand-write it?

Use the **Service Builder** UI — it generates a standards-compliant template
(owner, `resource-type` annotation, `argoSubmit`, verb annotations) from a form.
