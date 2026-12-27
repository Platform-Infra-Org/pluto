import { randomUUID } from 'node:crypto';
import {
  AuthService,
  DiscoveryService,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { ConflictError, NotFoundError } from '@backstage/errors';
import {
  ArgoSubmitSpec,
  ChildWorkflow,
  isWorkflowFailure,
  SuspendedNode,
  WorkflowInfo,
  WorkflowNode,
} from '@internal/plugin-platform-common';
import { paramsToArgo } from './paramsToArgo';

/** Values available to `<< token >>` templating in an ArgoSubmitSpec. */
export interface ResolveCtx {
  requestId: number;
  resourceName: string;
  resourceType: string;
  requester: string;
  /**
   * The owning service team (`<< ownerGroup >>`), resolved at creation from the
   * `spec.owner` of the Template for this resourceType — the same value the
   * approval gate is enforced on, so a workflow that labels or notifies by
   * owner names the team that actually approved it.
   *
   * Absent when no owning template was found, which is the case that makes a
   * request admin-only. It then resolves to '' like any other missing token: a
   * workflow that cannot act without an owner should fail on the empty string
   * rather than proceed with one it invented.
   */
  ownerGroup?: string;
  params: Record<string, unknown>;
  /**
   * The resource's data JSON (for update/delete): the resolved
   * `platform.io/resource-data` annotation, else `spec.resourceData`, else `{}`.
   * Available as `<< resourceData >>` (full JSON) and `<< resourceData.field >>`.
   */
  resourceData?: Record<string, unknown>;
  requestJson?: unknown;
  /** Repo path of the resource's catalog file (`<< resourcePath >>`). */
  resourcePath?: string;
  /** Repo path of the resource's data file, from its ref (`<< resourceDataPath >>`). */
  resourceDataPath?: string;
  /**
   * Name of the per-request Kubernetes Secret (`<< secretName >>`), so the
   * WorkflowTemplate can `secretKeyRef` it. Pre-generated before submit.
   */
  secretName?: string;
  /**
   * The whole catalog entity for the resource, as the catalog parsed it —
   * `<< entityJson >>` for all of it, `<< entity.<path> >>` for one field.
   * Absent for CREATE, which has no entity yet.
   *
   * This is the escape hatch for anything the named tokens do not cover
   * (`spec.system`, `spec.type`, a `platform.io/*` annotation), so a template
   * needing one more field of the entity does not need a backend change.
   */
  entity?: Record<string, unknown>;
  /**
   * Every resource a bulk request acts on (`<< resourcesJson >>`), resolved at
   * submit time. Absent for a single-resource request.
   *
   * `data` is a nested **object**, not a JSON string. This was verified against
   * a live Argo rather than reasoned about, because the intuition points the
   * wrong way: substituting `{{item.data}}` happens inside a JSON string
   * context, so a *string* field has its quotes escaped and arrives as
   * `{\"region\":\"eu\"}` — which no consumer can pipe to `jq`. An object field
   * is serialized properly and arrives as clean JSON.
   */
  resources?: Array<{
    name: string;
    path: string;
    dataPath: string;
    data: Record<string, unknown>;
    /** The resource's own `spec.owner`; '' when it has none. */
    owner: string;
    /**
     * The resource's `metadata.title`, or '' when it declares none.
     *
     * Display text, never an identifier. `name` stays the only key a workflow
     * may resolve, delete or write a path from — titles are not unique and are
     * not what the catalog is keyed on. This is here so a workflow can say
     * "Deleting Orders Database (primary)" in a notification instead of
     * "Deleting 8f14e45f", not so it can look anything up.
     */
    title: string;
  }>;
}

/**
 * Walk a dotted path into a parsed object. Absent -> undefined.
 *
 * Longest key first at every level, because catalog keys contain dots
 * themselves: `metadata.annotations.platform.io/resource-data` has to find the
 * key `platform.io/resource-data`, not an object called `platform`. A plain
 * `split('.')` walk resolves every annotation to '' — silently, which is the
 * worst way for a template to be wrong.
 */
function pick(obj: unknown, path: string): unknown {
  if (!path) return obj;
  if (!obj || typeof obj !== 'object') return undefined;
  const rec = obj as Record<string, unknown>;
  const parts = path.split('.');
  for (let i = parts.length; i > 0; i--) {
    const key = parts.slice(0, i).join('.');
    if (key in rec) {
      const v = pick(rec[key], parts.slice(i).join('.'));
      if (v !== undefined) return v;
    }
  }
  return undefined;
}

/**
 * Resolve `<< token >>` occurrences in a string. Tokens: requestId,
 * resourceName, resourceType, requester, ownerGroup, paramsJson,
 * params.<field>, entity.<path>. Unknown tokens and missing params resolve to
 * ''. Pure.
 *
 * The `<< >>` delimiter is deliberately distinct from Scaffolder's `${{ }}`,
 * so these tokens pass through the template's nunjucks render untouched and
 * are resolved here, at submit time, against the request's runtime context.
 *
 * The token charset allows `/` and `-` so annotation keys are reachable
 * (`<< entity.metadata.annotations.platform.io/resource-data >>`).
 */
export function resolveTemplate(str: string, ctx: ResolveCtx): string {
  return str.replace(/<<\s*([\w./-]+)\s*>>/g, (_m, token: string) => {
    switch (token) {
      case 'requestId':
        return String(ctx.requestId);
      case 'resourceName':
        return ctx.resourceName;
      case 'resourceType':
        return ctx.resourceType;
      case 'requester':
        return ctx.requester;
      case 'ownerGroup':
        return ctx.ownerGroup ?? '';
      case 'paramsJson':
        return JSON.stringify(ctx.params ?? {});
      case 'requestJson':
        return JSON.stringify(
          ctx.requestJson !== undefined
            ? ctx.requestJson
            : ctx.resourceData ?? ctx.params ?? {},
        );
      case 'resourceData':
        // Absent or empty resource data resolves to an empty JSON object.
        return JSON.stringify(ctx.resourceData ?? {});
      case 'resourcesJson':
        return JSON.stringify(ctx.resources ?? []);
      case 'resourcePath':
        return ctx.resourcePath ?? '';
      case 'resourceDataPath':
        return ctx.resourceDataPath ?? '';
      case 'secretName':
        return ctx.secretName ?? '';
      case 'entityJson':
        return JSON.stringify(ctx.entity ?? {});
      default: {
        if (token.startsWith('params.')) {
          const v = ctx.params?.[token.slice('params.'.length)];
          return v === null || v === undefined ? '' : String(v);
        }
        if (token.startsWith('resourceData.')) {
          const v = ctx.resourceData?.[token.slice('resourceData.'.length)];
          return v === null || v === undefined ? '' : String(v);
        }
        if (token.startsWith('entity.')) {
          const v = pick(ctx.entity, token.slice('entity.'.length));
          if (v === null || v === undefined) return '';
          // A sub-object renders as JSON, not `[object Object]`, so
          // `<< entity.metadata.annotations >>` is usable as a workflow
          // parameter. The older `params.`/`resourceData.` tokens keep
          // `String()` — a template relying on an array rendering as `a,b`
          // must not change shape under it.
          return typeof v === 'object' ? JSON.stringify(v) : String(v);
        }
        return '';
      }
    }
  });
}

/** Resolve every value of a string map. Pure. */
export function resolveMap(
  map: Record<string, string> | undefined,
  ctx: ResolveCtx,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(map ?? {})) {
    out[k] = resolveTemplate(v, ctx);
  }
  return out;
}

/** Render a map as Argo's `k1=v1,k2=v2` submitOptions string. */
function kvString(map: Record<string, string>): string {
  return Object.entries(map)
    .map(([k, v]) => `${k}=${v}`)
    .join(',');
}

export interface ArgoConfig {
  baseUrl: string;
  namespace: string;
  /** WorkflowTemplate used when no per-type template exists (P3 adds per-type). */
  defaultTemplate: string;
  /**
   * If set, Argo REST calls go through the Backstage proxy at this path (e.g.
   * `/argo-workflows`) instead of `baseUrl` directly. The proxy endpoint
   * (`proxy.endpoints.<proxyPath>`) targets the real argo-server and injects
   * auth (token/mTLS) server-side — so credentials never live in this plugin.
   * Leave unset for a direct, unauthenticated dev argo-server.
   */
  proxyPath?: string;
}

/** Services the ArgoClient needs to reach argo-server through the proxy. */
export interface ArgoDeps {
  discovery: DiscoveryService;
  auth: AuthService;
}

export interface WorkflowStatus {
  name?: string;
  phase?: string;
  message?: string;
  /** The workflow's global output parameters (name -> value), if any. */
  outputs?: Record<string, string>;
  /** Suspend steps currently waiting. Empty when none are. */
  suspendedNodes: SuspendedNode[];
}

/** The subset of an Argo status node this plugin reads. */
export interface ArgoStatusNode {
  id: string;
  name?: string;
  displayName?: string;
  type?: string;
  phase?: string;
  message?: string;
  templateName?: string;
  templateRef?: { template?: string };
  podName?: string;
  startedAt?: string;
  children?: string[];
  inputs?: { parameters?: Array<{ name?: string; value?: string }> };
  outputs?: {
    parameters?: Array<{
      name?: string;
      value?: string;
      default?: string;
      description?: string;
      enum?: string[];
      valueFrom?: { supplied?: unknown };
    }>;
  };
}

/** Annotation on a suspend template naming the team that answers that gate. */
const A_APPROVER_GROUP = 'platform.io/approver-group';

/** A template definition, as far as its annotations go. */
export interface ArgoTemplateDef {
  name?: string;
  metadata?: { annotations?: Record<string, string> };
}

/**
 * The places a template's own definition — and so its annotations — can live on
 * a workflow. A status node carries only `templateName`, never the annotations.
 *
 * Observed against a live argo-server (2026-08-16): a step referenced from a
 * `WorkflowTemplate` leaves `spec.templates` **empty** and lands in
 * `status.storedTemplates`, keyed `namespaced/<workflowTemplate>/<template>`
 * with the bare template name in `.name`. Inline templates arrive in
 * `spec.templates`. Both are matched by name, so the key format is never parsed.
 */
export interface ArgoTemplateSource {
  spec?: { templates?: ArgoTemplateDef[] };
  status?: { storedTemplates?: Record<string, ArgoTemplateDef> };
}

/**
 * The suspend steps that are currently waiting.
 *
 * Argo has no "Suspended" phase: a waiting suspend node reports
 * `type: 'Suspend'` with `phase: 'Running'`, the same phase a busy container
 * step reports. Detection is the pair or nothing.
 *
 * A supplied output with a `default` can be resumed without an answer; one
 * without a default cannot. That is Argo's own semantics, so `required` is read
 * off the workflow rather than configured anywhere in this platform.
 *
 * `wf` is the workflow the nodes came off, used only to look a node's template
 * definition back up for its `platform.io/approver-group`. Pure.
 */
export function suspendedNodesOf(
  nodes: Record<string, ArgoStatusNode> | undefined,
  wf?: ArgoTemplateSource,
): SuspendedNode[] {
  // storedTemplates last: it is Argo's own resolved copy of what actually ran.
  const byName = new Map<string, ArgoTemplateDef>();
  for (const t of [
    ...(wf?.spec?.templates ?? []),
    ...Object.values(wf?.status?.storedTemplates ?? {}),
  ]) {
    if (t?.name) byName.set(t.name, t);
  }

  return Object.values(nodes ?? {})
    .filter(n => n.type === 'Suspend' && n.phase === 'Running')
    .map(n => ({
      id: n.id,
      name: n.displayName || n.name || n.id,
      templateName: n.templateName,
      message: n.message,
      // Left undefined when the template did not annotate; an empty annotation
      // stays an empty string, because "named nobody" is admin-only and must
      // not decay into "not named" (which is owner-may-resume).
      approverGroup: n.templateName
        ? byName.get(n.templateName)?.metadata?.annotations?.[A_APPROVER_GROUP]
        : undefined,
      inputs: (n.inputs?.parameters ?? [])
        .filter(pp => pp.name !== undefined)
        .map(pp => ({ name: pp.name as string, value: pp.value })),
      // Only outputs the step declared as `valueFrom: supplied: {}` may be set
      // on resume. Argo rejects anything else, and offering a field the API
      // refuses is worse than offering none.
      suppliedOutputs: (n.outputs?.parameters ?? [])
        .filter(
          pp => pp.name !== undefined && pp.valueFrom?.supplied !== undefined,
        )
        .map(pp => ({
          name: pp.name as string,
          description: pp.description,
          // Argo parameters carry enum/description/default of their own, so the
          // form is described by the workflow rather than configured here.
          enum: pp.enum?.length ? pp.enum : undefined,
          default: pp.default,
          required: pp.default === undefined,
        })),
    }));
}

const ROOT_WORKFLOW_UID = 'platform.io/root-workflow-uid';
const REQUEST_ID = 'platform.io/request-id';
const RUN_ID = 'run_id';
const PARENT_WORKFLOW_UID = 'platform.io/parent-workflow-uid';
const PARENT_NODE = 'platform.io/parent-node';
// Bounds Argo reads behind the request page, so a hung connection fails fast.
const ARGO_READ_TIMEOUT_MS = 10_000;
const RESUBMITTED_FROM = 'workflows.argoproj.io/resubmitted-from-workflow';

interface ArgoGraphWorkflow {
  metadata?: {
    name?: string;
    uid?: string;
    creationTimestamp?: string;
    labels?: Record<string, string>;
    annotations?: Record<string, string>;
    ownerReferences?: Array<{ kind: string; apiVersion: string; uid: string }>;
  };
  status?: {
    phase?: string;
    nodes?: Record<string, ArgoStatusNode>;
    compressedNodes?: string;
  };
}

// Argo's v2 format uses FNV-1a over the full node name. V1 uses the node ID.
function failedPodName(
  wf: ArgoGraphWorkflow,
  node: ArgoStatusNode,
): string | undefined {
  if (node.type !== 'Pod' || !isWorkflowFailure(node.phase)) return undefined;
  if (node.podName) return node.podName;
  const workflowName = wf.metadata?.name;
  const version =
    wf.metadata?.annotations?.['workflows.argoproj.io/pod-name-format'];
  if (version === 'v1' || !workflowName || !node.name) return node.id;
  if (workflowName === node.name) return workflowName;
  const template = node.templateRef?.template ?? node.templateName;
  const prefix = template ? `${workflowName}-${template}` : workflowName;
  let hash = 0x811c9dc5;
  for (const byte of Buffer.from(node.name, 'utf8')) {
    hash = Math.imul(hash ^ byte, 0x01000193);
  }
  return `${prefix.slice(0, 242)}-${hash >>> 0}`;
}

// A retry restamps the launching node, so a run created before the node's
// current start came from an earlier attempt. ISO-8601 UTC compares as text.
function isReplaced(
  wf: ArgoGraphWorkflow,
  launchNode: ArgoStatusNode | undefined,
): boolean {
  const created = wf.metadata?.creationTimestamp;
  return Boolean(
    created && launchNode?.startedAt && created < launchNode.startedAt,
  );
}

function graphNodes(wf: ArgoGraphWorkflow): WorkflowNode[] {
  return Object.values(wf.status?.nodes ?? {}).map(n => ({
    id: n.id,
    name: n.displayName || n.name || n.id,
    type: n.type,
    phase: n.phase,
    children: n.children ?? [],
    podName: failedPodName(wf, n),
  }));
}

/**
 * Thin client over the Argo Workflows REST API (argo-server). Submits a
 * WorkflowTemplate labelled with the request id and reads status back by that
 * label — the correlation mechanism for status + completion gating.
 */
export class ArgoClient {
  constructor(
    private readonly cfg: ArgoConfig,
    private readonly logger: LoggerService,
    private readonly deps?: ArgoDeps,
  ) {}

  label(requestId: number): string {
    return `${REQUEST_ID}=${requestId}`;
  }

  /**
   * Base URL + headers for an argo-server call. With `proxyPath` set, routes
   * through the Backstage proxy (which injects the upstream Argo auth) using a
   * service token; otherwise hits `baseUrl` directly (dev).
   */
  private async endpoint(): Promise<{
    base: string;
    headers: Record<string, string>;
  }> {
    if (this.cfg.proxyPath && this.deps) {
      const proxyBase = await this.deps.discovery.getBaseUrl('proxy');
      const { token } = await this.deps.auth.getPluginRequestToken({
        onBehalfOf: await this.deps.auth.getOwnServiceCredentials(),
        targetPluginId: 'proxy',
      });
      return {
        base: `${proxyBase}${this.cfg.proxyPath}`,
        headers: { Authorization: `Bearer ${token}` },
      };
    }
    return { base: this.cfg.baseUrl, headers: {} };
  }

  /** Origin projection only; workflow input payloads never leave this client. */
  async originFor(
    name: string,
  ): Promise<
    | {
        workflowName: string;
        namespace: string;
        uid?: string;
        requestId?: number;
      }
    | undefined
  > {
    const { base, headers } = await this.endpoint();
    const response = await fetch(
      `${base}/api/v1/workflows/${encodeURIComponent(
        this.cfg.namespace,
      )}/${encodeURIComponent(name)}`,
      { headers },
    );
    if (response.status === 404) return undefined;
    if (!response.ok)
      throw new Error(`Origin workflow lookup failed (${response.status})`);
    const workflow = (await response.json()) as {
      metadata?: {
        name?: string;
        namespace?: string;
        uid?: string;
        labels?: Record<string, string>;
      };
    };
    if (workflow.metadata?.name !== name)
      throw new Error('Origin workflow name mismatch');
    const id = workflow.metadata.labels?.['platform.io/request-id'];
    return {
      workflowName: name,
      namespace: workflow.metadata.namespace ?? this.cfg.namespace,
      uid: workflow.metadata.uid,
      requestId: id && /^[1-9]\d*$/.test(id) ? Number(id) : undefined,
    };
  }

  /**
   * Submit the workflow for a request from an optional per-request spec.
   * `spec` undefined = the resourceType template in cfg.namespace, every
   * request param forwarded as its own Argo parameter, request-id label.
   * Returns the created workflow name and the namespace it landed in.
   */
  async submitSpec(
    spec: ArgoSubmitSpec | undefined,
    ctx: ResolveCtx,
  ): Promise<{ name: string; namespace: string; uid?: string }> {
    const namespace =
      (spec?.namespace && resolveTemplate(spec.namespace, ctx)) ||
      this.cfg.namespace;
    const resourceKind = spec?.resourceKind ?? 'WorkflowTemplate';
    const resourceName =
      (spec?.workflowTemplate && resolveTemplate(spec.workflowTemplate, ctx)) ||
      ctx.resourceType;

    // Forwarded request params first, explicit `parameters` last: naming a
    // parameter in the spec overrides the forwarded value of the same name.
    // There is no implicit `request` blob any more — a template declares the
    // fields it reads, and one it does not declare is Argo's to reject.
    const auto =
      spec?.forwardParams === false ? {} : paramsToArgo(ctx.params ?? {});
    const parameters = Object.entries({
      ...auto,
      ...resolveMap(spec?.parameters, ctx),
    }).map(([k, v]) => `${k}=${v}`);

    // request-id label always wins (correlation key for status/completion).
    const labels = {
      [RUN_ID]: randomUUID(),
      ...resolveMap(spec?.labels, ctx),
      [REQUEST_ID]: String(ctx.requestId),
    };
    const annotations = resolveMap(spec?.annotations, ctx);

    const submitOptions: Record<string, unknown> = {
      labels: kvString(labels),
      parameters,
    };
    if (spec?.entrypoint) {
      submitOptions.entryPoint = resolveTemplate(spec.entrypoint, ctx);
    }
    if (spec?.serviceAccount) {
      submitOptions.serviceAccount = resolveTemplate(spec.serviceAccount, ctx);
    }
    if (spec?.generateName) {
      submitOptions.generateName = resolveTemplate(spec.generateName, ctx);
    }
    if (Object.keys(annotations).length) {
      submitOptions.annotations = kvString(annotations);
    }

    const { base, headers } = await this.endpoint();
    const submitWith = (template: string) =>
      fetch(`${base}/api/v1/workflows/${namespace}/submit`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          namespace,
          resourceKind,
          resourceName: template,
          submitOptions,
        }),
      });

    let res = await submitWith(resourceName);
    // Fallback to the default template ONLY when the caller did not pin a
    // workflowTemplate (preserves today's per-type-with-fallback behavior).
    if (
      !res.ok &&
      !spec?.workflowTemplate &&
      resourceName !== this.cfg.defaultTemplate
    ) {
      this.logger.warn(
        `no WorkflowTemplate '${resourceName}' (${res.status}); using default '${this.cfg.defaultTemplate}'`,
      );
      res = await submitWith(this.cfg.defaultTemplate);
    }
    if (!res.ok) {
      throw new Error(`argo submit failed: ${res.status} ${await res.text()}`);
    }
    const wf = (await res.json()) as {
      metadata?: { name?: string; uid?: string };
    };
    const name = wf.metadata?.name;
    if (!name) throw new Error('argo submit returned no workflow name');
    return { name, namespace, uid: wf.metadata?.uid };
  }

  /** Current status of the workflow for a request (by label), if any. */
  async statusFor(
    requestId: number,
    namespace: string = this.cfg.namespace,
    workflowName?: string,
  ): Promise<WorkflowStatus> {
    const sel = encodeURIComponent(this.label(requestId));
    const { base, headers } = await this.endpoint();
    const res = await fetch(
      `${base}/api/v1/workflows/${namespace}?listOptions.labelSelector=${sel}`,
      { headers },
    );
    if (!res.ok) throw new Error(`argo list failed: ${res.status}`);
    const data = (await res.json()) as {
      items?: Array<{
        metadata?: {
          name?: string;
          creationTimestamp?: string;
          labels?: Record<string, string>;
        };
        spec?: { templates?: ArgoTemplateDef[] };
        status?: {
          phase?: string;
          message?: string;
          outputs?: { parameters?: Array<{ name?: string; value?: string }> };
          nodes?: Record<string, ArgoStatusNode>;
          storedTemplates?: Record<string, ArgoTemplateDef>;
        };
      }>;
    };
    // A resubmit creates a NEW workflow and copies the request-id label, so more
    // than one item can match the selector. The newest is the live one. Argo
    // happens to list newest-first, but that is its default ordering and not a
    // documented contract, so sort instead of trusting it. RFC3339 timestamps
    // compare correctly as strings; a missing one sorts last rather than
    // throwing, since a malformed item must not hide a good one.
    const items = data.items ?? [];
    const tracked = workflowName
      ? items.find(item => item.metadata?.name === workflowName)
      : undefined;
    const runId = tracked?.metadata?.labels?.[RUN_ID];
    const wf = items
      .filter(item => {
        const labels = item.metadata?.labels;
        if (labels?.[ROOT_WORKFLOW_UID]) return false;
        // Preparation workflows may also carry the request ID. In the same run,
        // the recorded root and its Argo resubmission drive the request state.
        return (
          !runId ||
          labels?.[RUN_ID] !== runId ||
          item.metadata?.name === workflowName ||
          labels?.[RESUBMITTED_FROM] === workflowName
        );
      })
      .sort((a, b) =>
        (b.metadata?.creationTimestamp ?? '').localeCompare(
          a.metadata?.creationTimestamp ?? '',
        ),
      )[0];
    const outputs: Record<string, string> = {};
    for (const p of wf?.status?.outputs?.parameters ?? []) {
      if (p.name !== undefined && p.value !== undefined)
        outputs[p.name] = p.value;
    }
    return {
      name: wf?.metadata?.name,
      phase: wf?.status?.phase,
      message: wf?.status?.message,
      outputs,
      // The list response already carries status.nodes, so noticing a suspend
      // step costs no extra request — it was being parsed away.
      suspendedNodes: suspendedNodesOf(wf?.status?.nodes, wf),
    };
  }

  /**
   * All output parameters of a finished workflow (name -> value). The contract
   * is that a workflow exposes result values as **global** outputs (an output
   * parameter with `globalName`), which land in `status.outputs.parameters`.
   * We also scan node outputs as a forgiving fallback for workflows that omit
   * `globalName` (global wins on collision).
   */
  async outputsFor(
    workflowName: string,
    namespace: string = this.cfg.namespace,
  ): Promise<Record<string, string>> {
    const { base, headers } = await this.endpoint();
    const res = await fetch(
      `${base}/api/v1/workflows/${namespace}/${workflowName}`,
      { headers },
    );
    if (!res.ok) return {};
    const wf = (await res.json()) as {
      status?: {
        outputs?: { parameters?: Array<{ name?: string; value?: string }> };
        nodes?: Record<
          string,
          {
            outputs?: { parameters?: Array<{ name?: string; value?: string }> };
          }
        >;
      };
    };
    const out: Record<string, string> = {};
    const add = (params?: Array<{ name?: string; value?: string }>): void => {
      for (const p of params ?? []) {
        if (p.name !== undefined && p.value !== undefined)
          out[p.name] = p.value;
      }
    };
    for (const n of Object.values(wf.status?.nodes ?? {})) {
      add(n.outputs?.parameters);
    }
    add(wf.status?.outputs?.parameters); // global wins on collision
    return out;
  }

  /** The root DAG and the workflows associated with the same run. */
  async workflowGraphFor(
    workflowName: string,
    namespace: string = this.cfg.namespace,
  ): Promise<WorkflowInfo> {
    const { base, headers } = await this.endpoint();
    const collection = `${base}/api/v1/workflows/${encodeURIComponent(
      namespace,
    )}`;
    const res = await fetch(
      `${collection}/${encodeURIComponent(workflowName)}`,
      { headers, signal: AbortSignal.timeout(ARGO_READ_TIMEOUT_MS) },
    );
    if (res.status === 404) return { name: workflowName, nodes: [] };
    if (!res.ok) throw new Error(`argo workflow read failed: ${res.status}`);
    const root = (await res.json()) as ArgoGraphWorkflow;
    const graph = {
      name: workflowName,
      requestIdLabel: root.metadata?.labels?.[REQUEST_ID],
      runId: root.metadata?.labels?.[RUN_ID],
      phase: root.status?.phase,
      nodes: graphNodes(root),
    };
    const rootUid = root.metadata?.uid;
    if (!rootUid) return graph;

    try {
      const labels = [[ROOT_WORKFLOW_UID, rootUid]];
      if (graph.runId) labels.push([RUN_ID, graph.runId]);
      const lists = await Promise.all(
        labels.map(async ([key, value]) => {
          const selector = encodeURIComponent(`${key}=${value}`);
          const list = await fetch(
            `${collection}?listOptions.labelSelector=${selector}`,
            { headers, signal: AbortSignal.timeout(ARGO_READ_TIMEOUT_MS) },
          );
          if (!list.ok)
            throw new Error(`argo child workflow list failed: ${list.status}`);
          const { items } = (await list.json()) as {
            items?: ArgoGraphWorkflow[] | null;
          };
          return (items ?? []).filter(
            wf => wf.metadata?.labels?.[key] === value,
          );
        }),
      );
      type ChildRun = {
        uid: string;
        name: string;
        workflow: ArgoGraphWorkflow;
      };
      const childrenByParent = new Map<string, ChildRun[]>();
      const candidatesByUid = new Map<
        string,
        ChildRun & {
          metadata: NonNullable<ArgoGraphWorkflow['metadata']>;
        }
      >();
      for (const workflow of lists.flat()) {
        const metadata = workflow.metadata;
        const explicitRootUid = metadata?.labels?.[ROOT_WORKFLOW_UID];
        const requestIdLabel = metadata?.labels?.[REQUEST_ID];
        if (
          !metadata?.uid ||
          !metadata.name ||
          metadata.uid === rootUid ||
          metadata.name === workflowName ||
          (explicitRootUid && explicitRootUid !== rootUid) ||
          (requestIdLabel &&
            graph.requestIdLabel &&
            requestIdLabel !== graph.requestIdLabel) ||
          candidatesByUid.has(metadata.uid)
        )
          continue;
        candidatesByUid.set(metadata.uid, {
          uid: metadata.uid,
          name: metadata.name,
          metadata,
          workflow,
        });
      }
      const candidates = [...candidatesByUid.values()].sort(
        (a, b) =>
          (a.metadata.creationTimestamp ?? '').localeCompare(
            b.metadata.creationTimestamp ?? '',
          ) || a.name.localeCompare(b.name),
      );
      const knownUids = new Set(candidates.map(child => child.uid));
      for (const child of candidates) {
        const { metadata } = child;
        const owner = metadata.ownerReferences?.find(
          ref =>
            ref.kind === 'Workflow' &&
            ref.apiVersion.startsWith('argoproj.io/'),
        );
        const declaredParent =
          metadata.annotations?.[PARENT_WORKFLOW_UID] ?? owner?.uid;
        const parentUid =
          declaredParent && knownUids.has(declaredParent)
            ? declaredParent
            : rootUid;
        const siblings = childrenByParent.get(parentUid) ?? [];
        siblings.push(child);
        childrenByParent.set(parentUid, siblings);
      }

      // Argo returns compressed nodes as-is in a list. The named endpoint hydrates them.
      await Promise.all(
        candidates.map(async child => {
          if (
            !child.workflow.status?.compressedNodes ||
            child.workflow.status.nodes
          )
            return;
          try {
            const detail = await fetch(
              `${collection}/${encodeURIComponent(child.name)}`,
              { headers, signal: AbortSignal.timeout(ARGO_READ_TIMEOUT_MS) },
            );
            if (!detail.ok) return;
            const workflow = (await detail.json()) as ArgoGraphWorkflow;
            if (workflow.metadata?.uid === child.uid) child.workflow = workflow;
          } catch (e) {
            this.logger.warn(
              `could not load nodes for ${namespace}/${child.name}: ${e}`,
            );
          }
        }),
      );

      const childWorkflows: ChildWorkflow[] = [];
      const queue: ChildRun[] = [
        { uid: rootUid, name: workflowName, workflow: root },
      ];
      const seen = new Set([rootUid]);
      for (const parent of queue) {
        for (const child of childrenByParent.get(parent.uid) ?? []) {
          const { uid, name, workflow } = child;
          if (seen.has(uid)) continue;
          seen.add(uid);
          const launchNode = workflow.metadata?.annotations?.[PARENT_NODE];
          const parentNode = launchNode
            ? Object.values(parent.workflow.status?.nodes ?? {}).find(
                node => node.id === launchNode || node.name === launchNode,
              )
            : undefined;
          childWorkflows.push({
            name,
            uid,
            requestIdLabel: workflow.metadata?.labels?.[REQUEST_ID],
            phase: workflow.status?.phase,
            nodes: graphNodes(workflow),
            parentName: parent.name,
            parentNodeId: parentNode?.id,
            ...(isReplaced(workflow, parentNode) ? { replaced: true } : {}),
          });
          queue.push(child);
        }
      }
      return { ...graph, childWorkflows };
    } catch (e) {
      this.logger.warn(
        `could not load child workflows for ${namespace}/${workflowName}: ${e}`,
      );
      return { ...graph, childWorkflowsUnavailable: true };
    }
  }

  async retryWorkflow(
    workflowName: string,
    namespace = this.cfg.namespace,
    expectedUid?: string,
  ): Promise<string | undefined> {
    const { base, headers } = await this.endpoint();
    const path = [namespace, workflowName].map(encodeURIComponent).join('/');
    const res = await fetch(`${base}/api/v1/workflows/${path}/retry`, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        namespace,
        name: workflowName,
        restartSuccessful: false,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 404)
      throw new NotFoundError('Workflow is unavailable in Argo');
    if (res.status === 409) throw new ConflictError('Workflow changed in Argo');
    if (!res.ok) throw new Error(`Argo workflow retry failed: ${res.status}`);
    const workflow = (await res.json()) as ArgoGraphWorkflow;
    if (
      workflow.metadata?.name !== workflowName ||
      (expectedUid && workflow.metadata?.uid !== expectedUid)
    ) {
      throw new ConflictError('Argo returned a different Workflow after retry');
    }
    return workflow.status?.phase;
  }

  /** Read a bounded snapshot of one failed pod's main container. */
  async podLogsFor(
    workflowName: string,
    podName: string,
    namespace = this.cfg.namespace,
  ): Promise<string> {
    const { base, headers } = await this.endpoint();
    const query = new URLSearchParams({
      podName,
      'logOptions.container': 'main',
      'logOptions.follow': 'false',
      'logOptions.tailLines': '200',
      'logOptions.limitBytes': '65536',
    });
    const path = [namespace, workflowName].map(encodeURIComponent).join('/');
    const res = await fetch(`${base}/api/v1/workflows/${path}/log?${query}`, {
      headers,
      signal: AbortSignal.timeout(ARGO_READ_TIMEOUT_MS),
    });
    if (res.status === 404)
      throw new NotFoundError('Pod logs are unavailable in Argo');
    if (!res.ok) throw new Error(`Argo pod log read failed: ${res.status}`);

    const lines: string[] = [];
    for (const frame of (await res.text()).split('\n')) {
      if (!frame.trim()) continue;
      const { result, error } = JSON.parse(frame) as {
        result?: { podName?: string; content?: string };
        error?: { code?: number };
      };
      if (error?.code === 5)
        throw new NotFoundError('Pod logs are unavailable in Argo');
      if (error) throw new Error('Argo could not read the pod logs');
      if (result?.podName === podName && typeof result.content === 'string') {
        lines.push(result.content);
      }
    }
    return lines.join('\n');
  }

  /** Suspend steps waiting in a named workflow, read fresh. */
  async suspendedNodesFor(
    workflowName: string,
    namespace: string = this.cfg.namespace,
  ): Promise<SuspendedNode[]> {
    const { base, headers } = await this.endpoint();
    const res = await fetch(
      `${base}/api/v1/workflows/${namespace}/${workflowName}`,
      { headers },
    );
    if (!res.ok) return [];
    const wf = (await res.json()) as {
      spec?: { templates?: ArgoTemplateDef[] };
      status?: {
        nodes?: Record<string, ArgoStatusNode>;
        storedTemplates?: Record<string, ArgoTemplateDef>;
      };
    };
    return suspendedNodesOf(wf.status?.nodes, wf);
  }

  /**
   * Stop the workflow: the approver refused the gate.
   *
   * `/stop` rather than `/terminate` — it lets `onExit` handlers run, which is
   * how a workflow cleans up what it already created. Terminate would leave
   * half-provisioned resources behind with nothing to tidy them.
   */
  async stopWorkflow(
    workflowName: string,
    opts: { namespace?: string; message?: string } = {},
  ): Promise<void> {
    const namespace = opts.namespace ?? this.cfg.namespace;
    const { base, headers } = await this.endpoint();
    const res = await fetch(
      `${base}/api/v1/workflows/${namespace}/${workflowName}/stop`,
      {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          namespace,
          name: workflowName,
          message: opts.message,
        }),
      },
    );
    if (!res.ok) {
      throw new Error(`argo stop failed: ${res.status} ${await res.text()}`);
    }
    this.logger.info(
      `stopped ${workflowName}: ${opts.message ?? 'no reason given'}`,
    );
  }

  /**
   * Release one suspended node, optionally answering the questions it asked.
   *
   * Two calls, in this order and not the other one. `/set` supplies the values
   * the step declared as `valueFrom: supplied: {}`; `/resume` releases it. If
   * `/set` fails we stop, leaving the node suspended and retryable. Resuming
   * first and failing to set would let the workflow continue without the
   * answer, which nothing downstream can undo.
   *
   * The selector is `id=` and never `displayName=`: a suspend step inside a
   * loop produces several nodes sharing a display name, and releasing the wrong
   * iteration fails silently.
   */
  async resumeNode(
    workflowName: string,
    nodeId: string,
    opts: {
      namespace?: string;
      outputParameters?: Record<string, string>;
    } = {},
  ): Promise<void> {
    const namespace = opts.namespace ?? this.cfg.namespace;
    const { base, headers } = await this.endpoint();
    const json = { ...headers, 'Content-Type': 'application/json' };
    const nodeFieldSelector = `id=${nodeId}`;

    const supplied = Object.entries(opts.outputParameters ?? {});
    if (supplied.length > 0) {
      const res = await fetch(
        `${base}/api/v1/workflows/${namespace}/${workflowName}/set`,
        {
          method: 'PUT',
          headers: json,
          body: JSON.stringify({
            namespace,
            name: workflowName,
            nodeFieldSelector,
            // A JSON object encoded as a string, not the CLI's k=v form:
            // argo-server JSON-parses this field, and `decision=x` fails with
            // "invalid character 'd' looking for beginning of value".
            outputParameters: JSON.stringify(Object.fromEntries(supplied)),
          }),
        },
      );
      if (!res.ok) {
        throw new Error(
          `argo set outputs failed: ${res.status} ${await res.text()}`,
        );
      }
    }

    const res = await fetch(
      `${base}/api/v1/workflows/${namespace}/${workflowName}/resume`,
      {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({
          namespace,
          name: workflowName,
          nodeFieldSelector,
        }),
      },
    );
    if (!res.ok) {
      throw new Error(`argo resume failed: ${res.status} ${await res.text()}`);
    }
    this.logger.info(
      `resumed ${workflowName} node ${nodeId}${
        supplied.length ? ` with ${supplied.length} supplied output(s)` : ''
      }`,
    );
  }
}
