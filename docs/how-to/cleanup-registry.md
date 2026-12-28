# Cleanup registry

Pluto reads a named ConfigMap and creates one grouped cleanup per data entry.
Project members or admins can request DELETE. Only platform admins approve.

Cleanup is **off by default**: no registry polling, no Cleanup tab, no cleanup
actions. Turn it on with `platform.cleanup.enabled: true` in `app-config.yaml`,
or `platform.cleanup.enabled=true` in the Helm chart's values.

## Cleanup from failed provisioning

Use the ConfigMap data key as the request name. Supply the resource type or fallback
WorkflowTemplate in `state-json.$`. The entry can describe a partial deployment with no catalog
Resource, original workflow, or CREATE request.

```yaml
data:
  failed-stack-42: |
    {
      "state-json": {
        "$": "delete-stack",
        "resource_id": "vm-42",
        "disks": [{"id": "disk-7"}]
      }
    }
```

After approval, Pluto creates one linked DELETE for the person who requested
cleanup. It uses the registered Resource type when available, otherwise `$`.
Pluto looks up the same `platform.io/verb-delete` mapping as a regular DELETE,
including its workflow, entrypoint, namespace, parameters and result output.
The template owner supplies `ownerGroup`. Only admins can approve cleanup.

The linked DELETE has empty form parameters. Its `resourceData`, `requestJson`
and single `resourcesJson` item’s data come from the complete saved state,
including `$`. Catalog metadata supplies the entity, paths, title and owner when
available. Workflows for unregistered resources must tolerate missing metadata.
If there is no DELETE mapping, Pluto runs the WorkflowTemplate named by `$`
with the state as `request-json`. A failed template lookup blocks import.

Pluto accepts an object or a JSON-encoded object. Fields outside `state-json`
are ignored. Changing the state, including `$`, invalidates the reviewed snapshot.
Editing a catalog mapping does not retarget an existing request.
Use a new key for a new attempt.

A catalog-compatible `resource_id` optionally associates the target with a Resource.
Otherwise Pluto looks up the entry key. Catalog ownership grants the corresponding
project access. Unowned entries are admin-only. Restrict write access to this
ConfigMap to trusted producers because they select the WorkflowTemplate.

### When the state has no `$`

A new entry can still create a pending cleanup request, even if provisioning
stopped before it wrote a resource ID or type.

```yaml
data:
  failed-attempt-18: |
    {"state-json":{"children":[],"configured":false}}
```

An admin expands **Choose a DELETE workflow**, enters the exact WorkflowTemplate name in
the configured Argo namespace and clicks **Request DELETE**. This saves the
name for review. Approval is a separate step. A second submission cannot
replace the selected template. Use a new key to correct an already submitted
selection.

The selected workflow receives the captured value as the JSON-serialized
`request-json` parameter. Objects, arrays, strings, numbers, booleans and null
are accepted. A string containing an encoded object or array is decoded once.
The workflow must handle the supplied shape. A missing, blank or invalid `$` keeps the request pending for manual selection.
Pluto never submits an invalid name automatically. Missing `state-json` continues to use the other registry formats.

## Original workflow envelope

Each ConfigMap `data` value is JSON with three root fields: `$`, `owner`, and `request-json`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: cleanup-registry
  namespace: argo-workflows
data:
  failed-postgres-attempt-123: |
    {
      "$": "create-postgres-abc123",
      "owner": "group:default/payments",
      "request-json": {
        "linux-vm": {
          "children": {
            "a_record": {"children":"NONE","resource_id":"vm1-a"},
            "cname": {"children":"NONE","resource_id":"vm1-cname"},
            "resource_id":"vm1"
          },
          "configured": false
        },
        "dns-a-record": {
          "children":"NONE",
          "resource_id":"vm2-a"
        }
      }
    }
```

`$` is the actual original **Argo workflow instance name**, not a workflow
Template name or resource type. `request-json` contains the complete DELETE
scheme for this failed attempt. Top-level resource keys identify independent
DELETE roots. Nested children stay inside their parent's payload and are never
flattened into additional DELETE requests. A root ID may be directly on its
object or at `children.resource_id`. Conflicting/duplicate IDs are refused.

For multiple roots of one type, use an array:

```json
{
  "$": "create-postgres-abc123",
  "owner": "group:default/payments",
  "request-json": {
    "linux-vm": [{"resource_id":"vm1"}, {"resource_id":"vm2"}],
    "dns-a-record": {"resource_id":"vm3-a"},
    "dns-cname": {"record_name":"vm3.example.test","children":"NONE"}
  }
}
```

This is one approval for four deletions. The failed CNAME attempt can be included
without a catalog entity or physical ID: its exact DELETE payload supplies the
lookup fields. Pluto gives an uncataloged, unidentified root a stable local
label; the DELETE workflow must use its payload to locate the actual resource.
DELETE workflows must safely handle partial or absent resources and verify that
they are cleaning up the intended failed attempt.

A single resource's direct payload also works:

```json
{"$":"create-linux-vm-xyz","owner":"group:default/payments","request-json":{"resource_id":"vm1","configured":false}}
```

Its type comes from a matching catalog Resource or the linked original CREATE
request. Typed root keys are needed when neither source can identify the type.
Empty `request-json` objects, unknown DELETE mappings and malformed entries are
reported in admin diagnostics without starting workflows.

## Configuration

```yaml
platform:
  cleanup:
    enabled: true
    context: kind-platform      # local kubeconfig; omit for in-cluster identity
    namespace: argo-workflows
    configMap: cleanup-registry
    pollSeconds: 30
    typeAliases:               # optional names used by your DELETE schemes
      a_record: dns-a-record
      cname: dns-cname
    originProjectOwnerPath: owner
    originProjectOwnerPaths:   # optional per-origin resource type overrides
      postgres: project.owner
```

The Kubernetes identity needs only `get` on this named ConfigMap. See
`deploy/dev/cleanup-demo/registry-reader-rbac.yaml` and replace its example
service account for your deployment.

With the Helm chart, the registry is read from `argo.namespace` (it lives
with the workflows) and the chart creates that `get` Role there for you:

```yaml
platform:
  cleanup:
    enabled: true
    configMap: cleanup-registry
``` The reader never acknowledges/removes
entries or writes registry payloads. Argo execution uses `platform.argo`,
independently of the ConfigMap namespace/context. Origin workflow lookups use
`platform.argo.namespace`.

## Origin and project ownership for original workflow envelopes

Pluto resolves `$` through the original workflow's `platform.io/request-id`
label and its stored CREATE request. Failed CREATE requests are supported.
Stored workflow-name/namespace correlation also works after Argo TTL removes
the original workflow. The workflow name is retained even if no Pluto request
can be linked; the UI distinguishes this from a linked source.

For an existing Resource, its catalog `spec.type` selects its Template, and
`ownedBy` / `spec.owner` determines its project groups. For a partial Resource
that has no catalog entity, the typed root selects the DELETE Template. Project
ownership comes from the linked original CREATE Resource, when available, or
the configured owner field in that CREATE request's stored parameters. That
owner must resolve to a real catalog Group. A field inside `request-json` never
grants access by itself. New canonical entries require envelope ownership; legacy entries with unknown ownership are admin-only.

Project members must have access to every root to see or request a whole grouped
cleanup. Membership in a service Template's owning team grants no extra cleanup
access. The human who originally submitted CREATE is historical metadata only.
Admins can see and manage every cleanup. Project ownership is refreshed while
a cleanup is pending; the captured DELETE inputs and workflow mapping remain
unchanged. Child DELETEs expose only their own root's project scope.

## DELETE workflow contract for original workflow envelopes

The resource type's catalog Template declares `platform.io/verb-delete`:

```yaml
metadata:
  annotations:
    platform.io/resource-type: linux-vm
    platform.io/verb-delete: >-
      {"argoSubmit":{"namespace":"argo-workflows","workflowTemplate":"delete-linux-vm",
      "forwardParams":false,"parameters":{"request-json":"<< requestJson >>"}}}
```

Canonical cleanup always supplies an Argo parameter named `request-json`. Each
child receives its **own root object**, unchanged, including all nested children.
The DELETE WorkflowTemplate must declare this input. Other explicit parameter
mappings are retained; undeclared automatic forwarding of payload fields is
turned off. `<< paramsJson >>`, `<< resourceData >>` and the one-element
`<< resourcesJson >>` also refer to the captured registry root on these children,
so additional explicit mappings can use the same snapshot. Ordinary requests
keep their normal catalog/Git data resolution.

Pluto saves the root payloads, origin metadata and a hash of the entire envelope
before review. The detail page allows project owners/admins to inspect each
captured payload. Submission and approval re-read the ConfigMap and reject a
changed, missing or unavailable entry before workflows start. Editing an entry
does not silently change a reviewed request. Use a new key for a new failed
attempt; repeated scans of the same entry do not duplicate requests, even after
completion/rejection. Another active DELETE for any root blocks overlapping
cleanup requests.

The original workflow must checkpoint the payloads/returned identifiers that
its DELETE workflows need. Pluto does not infer which creation step failed or
reconstruct missing infrastructure identifiers from a failure message. Capture
the failed resource's resolved request JSON before executing it and update it
as creation outputs become available. Keep credentials out of registry payloads.

## Review and execution

1. Discovery creates an awaiting-cleanup record, without child requests/workflows.
2. A project member or admin clicks **Request DELETE**. This records who submitted
   it and creates an admin approval notification, without launching workflows.
3. An admin approves once. A `state-json.$` entry starts one linked DELETE using
   the saved DELETE mapping or fallback workflow. Original workflow envelopes start one linked
   DELETE per root using the template for its type.
4. The parent tracks every child. It succeeds only when all succeed; partial
   failures preserve successful child outcomes and identify the failed roots.

Execution is not transactional. Removing an entry does not cancel already-running
DELETEs. The Cleanup tab and home warning shortcut refresh every 15 seconds. The shortcut shows the number of visible pending entries and opens the Cleanup tab; DELETE submission and approval remain on that page. Admin diagnostics
show discovery/read issues without exposing payloads to unrelated projects.

## Local lab

`bash deploy/dev/cleanup-demo/up.sh` adds isolated catalog/WorkflowTemplate fixtures
without replacing other local catalog entries. All lab DELETEs are no-ops and
validate their payload source. Legacy examples remain in the lab ConfigMap.

Use **Create → Cleanup demo — failed Postgres request** and have an admin approve
that CREATE. Its no-op Argo workflow deliberately fails without creating real
infrastructure. Publish a canonical entry for the resulting workflow name:

```sh
python3 deploy/dev/cleanup-demo/publish-registry.py ACTUAL_CREATE_WORKFLOW_NAME
```

The publisher uses `canonical-entry.json`, preserves other entries and refuses
to change a ConfigMap without the local demo label. Both partial roots deliberately
have no catalog entities. Their Payments project access comes from the source
CREATE request's `owner` parameter. This exercises failed-origin linkage, project
submission, admin approval and DELETE payload delivery without Git data reads.

## Legacy entries

Previously imported legacy `state-json` requests and direct resource-tree entries remain supported
for compatibility and retain their linked Git DELETE behavior. The UI labels
that payload source as legacy. A
canonical envelope cannot silently replace an already-imported legacy snapshot
under the same ConfigMap data key.

The envelope's `owner` (or alias `requester`) must identify an existing catalog
Group. This group is recorded on the cleanup request and controls team visibility
and permission to request DELETE. Only platform admins can approve or reject
cleanup and operate its workflows. Other teams and the original individual
requester do not gain access without membership in the owning group. Admins can
see all cleanup requests. Ownership conflicting with known Resource or original
project ownership blocks import. An owner inside `request-json` does not grant
access. Existing legacy records retain their catalog ownership behavior.
