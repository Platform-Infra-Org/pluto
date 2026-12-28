import { validCleanupTemplate } from './cleanupEnvelope';
import type { createCleanupRegistrySync } from './cleanupRegistry';
import {
  BackstageCredentials,
  HttpAuthService,
  LoggerService,
  PermissionsService,
  RootConfigService,
} from '@backstage/backend-plugin-api';
import {
  ConflictError,
  InputError,
  NotAllowedError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  isDeletable,
  mayAccessCleanup,
  isPreparationWorkflow,
  isWorkflowFailure,
  Request as PlatformRequest,
  RequestState,
  SuspendedNode,
  WorkflowInfo,
} from '@internal/plugin-platform-common';
import express from 'express';
import Router from 'express-promise-router';
import { z } from 'zod/v3';
import {
  requestApprovePermission,
  requestCreatePermission,
  requestDeletePermission,
  uploadCreatePermission,
} from './permissions';
// Type-only: plugin.ts imports createRouter from here, and a type import is
// erased at compile time, so the cycle never exists at runtime.
import type { ReconcileOutcome } from './plugin';
import { applyDecision, mayResumeNode } from './stateMachine';
import { actorIdOf, mayStopWorkflow } from '@internal/plugin-platform-common';
import type { ResourceProvenance } from './resourceProvenance';
import { RequestsStore } from './store';
import { Cipher } from './crypto';
import { filterSuppliedOutputs } from './suspend';
import { presignUpload, UploadConfig, validateUpload } from './uploads';
import { InternalActions, runInternalAction } from './internalActions';

/**
 * Resolves the acting user's admin flag + raw group memberships (from their
 * catalog ownership), for per-team approval decisions and list scoping.
 */
export type PrincipalResolver = (
  credentials: BackstageCredentials,
) => Promise<{ isAdmin: boolean; groups: string[] }>;

/**
 * Admin-ness for a user named by ref rather than held as a credential — the
 * only way to answer for a service-principal submission, where the acting
 * credential is the Scaffolder's, not the human's. See maintenance.ts.
 */
export type AdminLookup = (userRef: string) => Promise<boolean>;

/**
 * Whether `userRef` may bulk-delete every one of `resourceNames` (all of one
 * `resourceType`) — the same union the permission policy's catalog gate
 * answers: admin, the resource's own owner, or the resourceType's
 * service-owner. Named by ref rather than held as a credential, for the same
 * reason as {@link AdminLookup}: the Scaffolder posts as a service and names
 * the human in the body.
 */
export type MayDeleteLookup = (
  userRef: string,
  resourceType: string,
  resourceNames: string[],
) => Promise<MayDeleteVerdict>;

/**
 * The answer, plus the names that produced it.
 *
 * Not a bare boolean: a user who ticked five boxes and got a 403 naming only
 * the *type* learns nothing — every name in the batch is of that type. `denied`
 * is what the refusal reads out, so they know which tick to untick.
 */
export interface MayDeleteVerdict {
  allowed: boolean;
  /** The names the caller may not delete. Empty when `allowed`. */
  denied: string[];
}

export interface RouterOptions {
  cleanupRegistry?: ReturnType<typeof createCleanupRegistrySync>;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  store: RequestsStore;
  /** Optional so the router stays constructible from tests without a config fixture. Backs `platform.uploads`. */
  config?: RootConfigService;
  /**
   * Optional so the router stays constructible from tests with three lines of
   * fakes. Only the delete route uses it, and there it is the point: the row is
   * about to stop existing, so this log is the only surviving record of who
   * removed it.
   */
  logger?: LoggerService;
  /** Resolves the acting user's roles + groups (per-team approval). */
  principalResolver?: PrincipalResolver;
  /** Resolves admin-ness for a named requester (maintenance-mode gate). */
  adminLookup?: AdminLookup;
  /** Resolves bulk-delete ownership for a named requester (admin/owner/service-owner). */
  mayDeleteLookup?: MayDeleteLookup;
  /** Resolves the owning service team (group ref) for a resourceType. */
  ownerResolver?: (resourceType: string) => Promise<string | undefined>;
  /** The catalog Resource owner used for cleanup visibility and approvals. */
  cleanupOwnerResolver?: (
    name: string,
    resourceType: string,
  ) => Promise<string | undefined>;
  /** Server-side CREATE history lookup; client-supplied identities are never trusted. */
  cleanupProvenanceResolver?: (
    name: string,
    type: string,
  ) => Promise<ResourceProvenance>;
  /** Resolves per-verb Argo submit config for UPDATE/DELETE (from the template). */
  verbConfigResolver?: (
    resourceType: string,
    kind: string,
  ) => Promise<{ argoSubmit?: unknown; resultOutput?: string } | undefined>;
  /** Resolves a resource's data (from its ref'd file or spec.resourceData). */
  resourceDataFor?: (resourceName: string) => Promise<Record<string, unknown>>;
  /**
   * Can *these* credentials see this resource? Answered by re-reading the
   * entity from the catalog as the caller, so the catalog's own permission
   * filter — the conditional decision the RBAC module returns — stays the
   * single source of truth for visibility.
   *
   * Deliberately not an ownership predicate. `mayDeleteLookup` and the RBAC
   * policy already had to be taught to agree with each other; a third
   * hand-written copy of "admin, owner or service-owner" would be a third thing
   * to keep in step. Asking the catalog is the same question by construction.
   *
   * Absent = no user may read resource data. Fails closed like
   * {@link MayDeleteLookup}: an unwired gate must not be an open one.
   */
  resourceVisibleTo?: (
    credentials: BackstageCredentials,
    resourceName: string,
  ) => Promise<boolean>;
  /** Called on APPROVED before flipping to IN_PROGRESS. No-op until P2. */
  submitWorkflow?: (request: PlatformRequest) => Promise<void>;
  /** In-process handlers a request may name instead of a workflow. Default none. */
  internalActions?: InternalActions;
  /** Envelope cipher for user-provided secrets; absent when no key is configured. */
  cipher?: Cipher;
  /** Whether platform.secrets is enabled (gates requests that need a Secret). */
  secretsEnabled?: boolean;
  /** Called after a request is created (for approver notifications). */
  onCreated?: (request: PlatformRequest) => Promise<void>;
  /** Called after an approve/reject decision resolves (for requester alerts). */
  onDecided?: (request: PlatformRequest) => Promise<void>;
  /** Resolve the request's workflow graph from Argo. */
  workflowGraphFor?: (
    name: string,
    namespace?: string,
  ) => Promise<WorkflowInfo>;
  retryWorkflow?: (
    name: string,
    namespace?: string,
    uid?: string,
  ) => Promise<string | undefined>;
  podLogsFor?: (
    workflow: string,
    pod: string,
    namespace?: string,
  ) => Promise<string>;
  /** Read the suspend steps currently waiting, straight from Argo. */
  suspendedNodesFor?: (
    name: string,
    namespace?: string,
  ) => Promise<SuspendedNode[]>;
  /** Stop a running workflow (the approver refused the gate). */
  stopWorkflow?: (
    name: string,
    opts: { namespace?: string; message?: string },
  ) => Promise<void>;
  /**
   * Re-read Argo and mirror the workflow's phase onto the request — the same
   * step the poller runs, shared so the two cannot drift (see plugin.ts).
   */
  reconcileRequest?: (request: PlatformRequest) => Promise<ReconcileOutcome>;
  /** Release one suspended node, optionally supplying its declared outputs. */
  resumeNode?: (
    name: string,
    nodeId: string,
    opts: { namespace?: string; outputParameters?: Record<string, string> },
  ) => Promise<void>;
}

const policySchema = z.union([
  z.object({ mode: z.literal('SINGLE') }),
  z.object({ mode: z.literal('N_OF_M'), n: z.number().int().min(1) }),
]);

const newRequestSchema = z
  .object({
    cleanupKey: z.string().min(1).max(1024).optional(),
    kind: z.enum(['CREATE', 'UPDATE', 'DELETE']),
    resourceType: z.string(),
    // One of these two is required — a request must say what it acts on. The
    // refine below is the only place that is enforced.
    resourceName: z.string().optional(),
    resourceNames: z.array(z.string().min(1)).min(1).optional(),
    params: z.record(z.unknown()).optional(),
    scaffolderTaskId: z.string().optional(),
    policy: policySchema.optional(),
    // Loose: the spec is validated/normalized when building the Argo submit body.
    argoSubmit: z.record(z.any()).optional(),
    // Runs in-process on approval instead of a workflow (admin-approved only).
    internalAction: z
      .object({ name: z.string().min(1), params: z.record(z.unknown()) })
      .optional(),
    // Argo output parameter to read on success (created resource ref/URL).
    resultOutput: z.string().optional(),
    // Secret fields to materialise at approval (see SecretFieldSpec).
    secretSpec: z
      .array(
        z.object({
          name: z.string(),
          source: z.enum(['generate', 'provided']),
          length: z.number().int().positive().optional(),
        }),
      )
      .optional(),
    // Plaintext values for `provided` secret fields. Encrypted the instant they
    // arrive and never persisted in the clear; dropped from the stored request.
    secretValues: z.record(z.string()).optional(),
    // Only honored for service callers (the Scaffolder action creating on behalf
    // of the initiating user); ignored for user callers (requester = the actor).
    requester: z.string().optional(),
  })
  .refine(d => Boolean(d.resourceName) || Boolean(d.resourceNames?.length), {
    message: 'resourceName or resourceNames is required',
  });

const decisionSchema = z.object({ note: z.string().optional() });

const presignSchema = z.object({
  filename: z.string().min(1),
  size: z.number().int().positive(),
  contentType: z.string().min(1),
});

/**
 * Stopping, optionally from one gate.
 *
 * Argo cannot stop a single node — `/stop` ends the run — so refusing a gate
 * and abandoning the request are one operation reached from two places, and
 * `nodeId` is which. Present: the caller is refusing that step, and the step's
 * own approver group decides. Absent: the caller is abandoning the request, and
 * the request-level gate decides.
 */
const stopSchema = z.object({
  nodeId: z.string().min(1).optional(),
  note: z.string().optional(),
});

const resumeSchema = z.object({
  nodeId: z.string().min(1),
  note: z.string().optional(),
  /** Values for outputs the step declared as `supplied`; anything else is dropped. */
  parameters: z.record(z.string()).optional(),
});

/** `user:default/admin` -> `admin`. */
/** Defined in platform-common, because the suspend panel compares against it. */
const actorId = actorIdOf;

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { httpAuth, permissions, store } = options;
  const principalResolver: PrincipalResolver =
    options.principalResolver ?? (async () => ({ isAdmin: false, groups: [] }));
  const adminLookup: AdminLookup = options.adminLookup ?? (async () => false);
  const mayDeleteLookup: MayDeleteLookup =
    options.mayDeleteLookup ??
    (async (_u, _t, names) => ({ allowed: false, denied: names }));
  const submitWorkflow = options.submitWorkflow ?? (async () => undefined);
  const internalActions = options.internalActions ?? {};
  const cipher: Cipher | undefined = options.cipher;

  const router = Router();
  router.use(express.json());

  // User identity for approval/creation; throws for non-user callers.
  const actorOf = async (req: express.Request) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    return { credentials, actor: actorId(credentials.principal.userEntityRef) };
  };

  router.get('/cleanup/status', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const { isAdmin } = await principalResolver(credentials);
    if (!isAdmin)
      throw new NotAllowedError(
        'Cleanup registry status requires admin access',
      );
    res.json(
      (await options.cleanupRegistry?.sharedStatus()) ?? {
        enabled: false,
        entries: [],
      },
    );
  });

  router.post('/requests', async (req, res) => {
    const parsed = newRequestSchema.safeParse(req.body);
    if (!parsed.success) throw new InputError(parsed.error.toString());
    const { requester: onBehalf, secretValues, ...data } = parsed.data;

    // Service callers (the Scaffolder action) create on behalf of a named user;
    // user callers create for themselves and must hold the create permission.
    const credentials = await httpAuth.credentials(req, {
      allow: ['user', 'service'],
    });
    let requester: string;
    if (credentials.principal.type === 'service') {
      if (!onBehalf) {
        throw new InputError('service callers must set `requester`');
      }
      requester = onBehalf;
    } else {
      requester = actorId(credentials.principal.userEntityRef);
      const [decision] = await permissions.authorize(
        [{ permission: requestCreatePermission }],
        { credentials },
      );
      if (decision.result !== AuthorizeResult.ALLOW) {
        throw new NotAllowedError('Not allowed to create requests');
      }
    }

    if (data.internalAction) {
      if (
        data.argoSubmit ||
        data.kind !== 'CREATE' ||
        data.cleanupKey ||
        data.secretSpec?.length
      ) {
        throw new InputError(
          'internalAction requires a CREATE request without argoSubmit or secretSpec',
        );
      }
      if (!Object.hasOwn(internalActions, data.internalAction.name)) {
        throw new InputError(
          `Unknown internal action ${data.internalAction.name}`,
        );
      }
    }

    if (data.cleanupKey) {
      if (!(await adminLookup(requester))) {
        throw new NotAllowedError('Only admins may import cleanup requests');
      }
      if (data.kind !== 'DELETE' || data.resourceNames || data.argoSubmit) {
        throw new InputError(
          'Cleanup requires a single DELETE resource and its catalog verb-delete configuration',
        );
      }
    }

    // Maintenance mode. Keyed on the resolved requester, not on the credential:
    // the Scaffolder posts as a service and names the human in `requester`, so
    // a credential-keyed check would see a service principal, call every
    // submission non-admin, and block admins too. Admins are never gated —
    // being able to file during maintenance is the point of being able to turn
    // it on. This sits before secret encryption below: a refused request must
    // not pay for encrypting values it will never store, and — if no cipher is
    // configured — must not blow up with a 500 instead of a clean 503.
    if ((await store.getSetting('maintenance')) === 'true') {
      if (!(await adminLookup(requester))) {
        res.status(503).json({
          error: 'Platform maintenance is on — new requests are paused.',
        });
        return;
      }
    }

    // Bulk delete answers the same union the permission policy uses: admin,
    // owner, or service-owner. Whoever may see a resource may select it, so
    // there is no asymmetry for a user to discover the hard way.
    //
    // The picker already narrows what is easy to click — it reads the same
    // filtered catalog. This exists for what the picker cannot cover: a stale
    // tab, or a call that skips the form.
    //
    // Refused whole rather than partially: a user who ticks five boxes, sees
    // success and finds three gone has no way to tell which half happened, on
    // an action that submits a Git-writing workflow. This matches the existing
    // rule that a bulk request naming an unresolvable resource is refused
    // whole, before any workflow is submitted.
    //
    // Keyed on `requester`, not the credential — the Scaffolder posts as a
    // service and names the human in the body. Runs before any write or
    // encryption, same as the maintenance gate above.
    //
    // One resourceType per batch: `bulk-delete-resources` posts one
    // `resourceType` for the whole request (its MultiEntityPicker filters to a
    // single `spec.type`), so service-ownership is one check for the batch —
    // but ownership is per resource, so the gate still walks every name and the
    // refusal reads back the ones that failed.
    if (data.kind === 'DELETE' && data.resourceNames?.length) {
      if (!(await adminLookup(requester))) {
        const verdict = await mayDeleteLookup(
          requester,
          data.resourceType,
          data.resourceNames,
        );
        if (!verdict.allowed) {
          // Name the offenders. `denied` empty on a refusal means the gate
          // could not attribute it to particular names (a catalog it could not
          // reach, say) — then the whole batch is the honest answer, not a
          // shorter list that reads as precise and is not.
          const offenders = verdict.denied.length
            ? verdict.denied
            : data.resourceNames;
          res.status(403).json({
            error:
              `Not permitted to delete ${offenders.join(', ')} ` +
              `(${data.resourceType}) — that requires an admin, the resource's ` +
              `owner, or the owning service team.`,
          });
          return;
        }
      }
    }

    // A request that needs a Secret is only accepted when secrets are enabled —
    // fail at submit, not silently at approval.
    if (data.secretSpec?.length && options.secretsEnabled === false) {
      throw new InputError(
        'this request requires secrets but platform.secrets is disabled',
      );
    }
    // Encrypt provided values immediately; plaintext is never stored, and
    // `secretValues` is dropped from the persisted request entirely.
    let secretEnc: string | undefined;
    const provided = (data.secretSpec ?? []).filter(
      f => f.source === 'provided',
    );
    if (provided.length) {
      const values: Record<string, string> = {};
      for (const f of provided) {
        const v = secretValues?.[f.name];
        if (v === undefined) {
          throw new InputError(`missing value for provided secret '${f.name}'`);
        }
        values[f.name] = v;
      }
      if (!cipher) {
        throw new Error(
          'a request supplies a provided secret but platform.secrets.encryptionKey is unset',
        );
      }
      secretEnc = cipher.encrypt(JSON.stringify(values));
    }

    // A batch stores the joined names as its resourceName: every list, search
    // and notification renders that one string, so joining keeps them all
    // working without a branch, and searching a member name still finds it.
    const resourceName = data.resourceName ?? data.resourceNames!.join(', ');

    // The owning service team = the owner of the Template for this resourceType.
    const ownerGroup = data.cleanupKey
      ? await options.cleanupOwnerResolver?.(resourceName, data.resourceType)
      : await options.ownerResolver?.(data.resourceType);
    if (data.cleanupKey && !ownerGroup) {
      throw new InputError(
        'Cleanup requires a catalog Resource with one resolvable owning group',
      );
    }

    // UPDATE/DELETE with no explicit argoSubmit → resolve the template's per-verb
    // workflow config (so edit/delete hit their own workflow, not create's).
    let argoSubmit: Record<string, unknown> | undefined = data.argoSubmit;
    let resultOutput: string | undefined = data.resultOutput;
    if (
      !argoSubmit &&
      (data.kind === 'UPDATE' || data.kind === 'DELETE') &&
      options.verbConfigResolver
    ) {
      const vc = await options.verbConfigResolver(data.resourceType, data.kind);
      if (vc?.argoSubmit) {
        argoSubmit = vc.argoSubmit as Record<string, unknown>;
      }
      if (vc?.resultOutput) resultOutput = vc.resultOutput;
    }

    if (data.cleanupKey && !argoSubmit) {
      throw new InputError(
        'Cleanup resource type has no verb-delete workflow configured',
      );
    }

    const provenance = data.cleanupKey
      ? await options.cleanupProvenanceResolver?.(
          resourceName,
          data.resourceType,
        )
      : undefined;
    const created = await store.create({
      ...data,
      resourceName,
      argoSubmit,
      resultOutput,
      requester,
      ownerGroup,
      secretEnc,
      ...provenance,
    });
    if (options.onCreated) await options.onCreated(created);
    res.status(201).json(created);
  });

  // Demo options endpoint for DynamicSelect fields (map for regions, list for
  // sizes) — shows both response shapes a choice box can consume. The
  // coordinate tree is real now: the config plugin serves it at /api/config.
  const OPTION_SETS: Record<string, unknown> = {
    regions: {
      'US East (N. Virginia)': 'us-east-1',
      'EU West (Ireland)': 'eu-west-1',
      'AP South (Mumbai)': 'ap-south-1',
    },
    sizes: ['small', 'medium', 'large'],
    // For the linux-machine-demo template: one tree for its whole cascade
    // (space -> network -> region -> island -> environments)...
    'linux-tree': {
      coordinates: {
        'prod-il': {
          core: { 'il-central': { alpha: ['production', 'staging'] } },
          dmz: { 'il-central': { gamma: ['production'] } },
        },
        'prod-eu': {
          core: {
            'eu-west': { delta: ['production', 'staging'] },
            'eu-north': { epsilon: ['production'] },
          },
        },
        lab: { core: { 'il-central': { sandbox: ['dev', 'staging'] } } },
      },
    },
    // ...and the second-page field that depends on its environment.
    'linux-disk-policies': {
      byEnvironment: {
        production: ['mirrored', 'mirrored-with-snapshots'],
        staging: ['single', 'mirrored'],
        dev: ['single', 'ephemeral'],
        sandbox: ['ephemeral', 'single'],
      },
    },
  };
  // Demo data in a production binary, so it is opt-in rather than opt-out.
  // Answering 404 with the reason beats registering nothing: a developer whose
  // DynamicSelect example returns "could not load options" gets told which key
  // turns it on, instead of a bare Express 404 that looks like a typo.
  const demoOptions =
    options.config?.getOptionalBoolean('platform.demoOptions') ?? false;
  router.get('/options/:name', async (req, res) => {
    await httpAuth.credentials(req, { allow: ['user', 'service'] });
    if (!demoOptions) {
      res.status(404).json({
        error:
          'demo option sets are disabled; set platform.demoOptions: true to serve them',
      });
      return;
    }
    res.json(OPTION_SETS[req.params.name] ?? []);
  });

  // Mints a presigned S3 PUT for the PlatformFile scaffolder field. Bytes go
  // browser -> S3 directly; credentials never reach the browser.
  router.post('/uploads/presign', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    // Per-object size and extension are capped by platform.uploads, but
    // nothing caps object count — authorize the same way every other
    // mutating route here does, so this isn't unbounded for any signed-in user.
    const [authz] = await permissions.authorize(
      [{ permission: uploadCreatePermission }],
      { credentials },
    );
    if (authz.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError('Not allowed to request uploads');
    }
    const raw = options.config?.getOptionalConfig('platform.uploads');
    if (!raw) {
      // Fail loudly rather than 500ing somewhere inside the AWS SDK: an
      // unconfigured deployment is a deployment decision, not a bug.
      res.status(501).json({ error: 'platform.uploads is not configured' });
      return;
    }
    const uploads: UploadConfig = {
      bucket: raw.getString('bucket'),
      region: raw.getString('region'),
      endpoint: raw.getOptionalString('endpoint'),
      keyPrefix: raw.getString('keyPrefix'),
      maxBytes: raw.getNumber('maxBytes'),
      allowedExtensions: raw.getStringArray('allowedExtensions'),
      urlTtlSeconds: raw.getNumber('urlTtlSeconds'),
    };
    const input = presignSchema.parse(req.body);
    const rejection = validateUpload(input, uploads);
    if (rejection) {
      res.status(400).json({ error: rejection });
      return;
    }
    const requester = actorId(credentials.principal.userEntityRef);
    res.json(await presignUpload(input, uploads, requester));
  });

  // Resolved resource data (ref'd file or spec.resourceData) for the tab + edit.
  //
  // `resolveResource` reads the entity with the backend's own service
  // credentials — it has to, because the provisioning path that shares it runs
  // without a user. That makes this route the one read of ours the catalog does
  // not filter, so it re-asks the catalog as the caller before answering:
  // otherwise a user in no group could curl the entity and its data for a
  // resource the catalog hides from them, and the visibility feature would be
  // advisory.
  //
  // 404, never 403: a 403 confirms the resource exists, which is itself the
  // leak on a route whose job is hiding it. Invisible and absent must be
  // indistinguishable from outside.
  router.get('/resources/:name/data', async (req, res) => {
    const credentials = await httpAuth.credentials(req, {
      allow: ['user', 'service'],
    });
    // Service callers are the provisioning path (see `resolveResource`), which
    // legitimately acts without a user and is already trusted by the credential
    // check above.
    if (credentials.principal.type === 'user') {
      const visible = await (options.resourceVisibleTo?.(
        credentials,
        req.params.name,
      ) ?? false);
      if (!visible) {
        res
          .status(404)
          .json({ error: `resource '${req.params.name}' not found` });
        return;
      }
    }
    const data = options.resourceDataFor
      ? await options.resourceDataFor(req.params.name)
      : {};
    res.json(data);
  });

  router.get('/requests', async (req, res) => {
    const credentials = await httpAuth.credentials(req, {
      allow: ['user', 'service'],
    });
    const state = req.query.state as RequestState | undefined;

    // Service callers (internal) see everything.
    if (credentials.principal.type !== 'user') {
      res.json(await store.list({ state }));
      return;
    }

    const actor = actorId(credentials.principal.userEntityRef);
    const { isAdmin, groups } = await principalResolver(credentials);
    const mine = req.query.mine === '1' || req.query.mine === 'true';
    const scope = req.query.scope;

    const visible = (rows: PlatformRequest[]) =>
      rows.filter(row => mayAccessCleanup(row, groups, actor, isAdmin));

    if (mine) {
      // The caller's own requests.
      res.json(visible(await store.list({ state, requester: actor })));
    } else if (scope === 'actionable') {
      // What is waiting on the caller: requests they may approve, plus requests
      // parked at a suspend step they may resume. Decided with the same rules
      // the approve and resume routes enforce, so the queue cannot offer
      // something the click would refuse. `state` is ignored: the scope is
      // defined by the two waiting states.
      const [pending, gated] = await Promise.all([
        store.list(
          isAdmin
            ? { state: 'PENDING_APPROVAL' }
            : {
                state: 'PENDING_APPROVAL',
                visibleTo: { requester: actor, ownerGroups: groups },
              },
        ),
        store.list(
          isAdmin
            ? { state: 'AWAITING_INPUT' }
            : { state: 'AWAITING_INPUT', ownerGroups: groups },
        ),
      ]);
      const mayDecide = (r: PlatformRequest) =>
        !r.parentCleanupId &&
        (r.cleanupKey
          ? isAdmin && !!r.cleanupRequestedAt
          : isAdmin || (!!r.ownerGroup && groups.includes(r.ownerGroup)));
      const mayAnswer = (r: PlatformRequest) =>
        (!r.cleanupKey || isAdmin) &&
        (r.suspendedNodes ?? []).some(
          n =>
            mayResumeNode({
              isAdmin,
              groups,
              ownerGroup: r.ownerGroup,
              approverGroup: n.approverGroup,
            }).allowed,
        );
      res.json(
        [...pending.filter(mayDecide), ...gated.filter(mayAnswer)]
          .filter(r => mayAccessCleanup(r, groups, actor, isAdmin))
          .sort((a, b) => a.id - b.id),
      );
    } else if (scope === 'approval') {
      // The caller's teams' requests — owned, or gated by one of their teams
      // (`store.list`'s ownerGroups): admin → all.
      const teamRows = await store.list(
        isAdmin ? { state } : { state, ownerGroups: groups },
      );
      const ownCleanup = isAdmin
        ? []
        : (await store.list({ state, requester: actor })).filter(
            r => r.cleanupKey,
          );
      res.json(
        visible([
          ...new Map([...teamRows, ...ownCleanup].map(r => [r.id, r])).values(),
        ]),
      );
    } else {
      // Default: admin → all; else own + their teams' requests.
      res.json(
        visible(
          await store.list(
            isAdmin
              ? { state }
              : { state, visibleTo: { requester: actor, ownerGroups: groups } },
          ),
        ),
      );
    }
  });

  // One guard covers detail, workflow data and every cleanup mutation.
  // Project members and admins may read; only admins may approve cleanup.
  router.use('/requests/:id', async (req, _res, next) => {
    const credentials = await httpAuth.credentials(req, {
      allow: ['user', 'service'],
    });
    if (credentials.principal.type === 'user') {
      const found = await store.get(Number(req.params.id));
      if (found?.cleanupKey) {
        const { isAdmin, groups } = await principalResolver(credentials);
        const actor = actorId(credentials.principal.userEntityRef);
        if (!mayAccessCleanup(found, groups, actor, isAdmin)) {
          throw new NotFoundError(`No request ${req.params.id}`);
        }
        if (
          req.method !== 'GET' &&
          !['/refresh', '/request-delete'].includes(req.path) &&
          !isAdmin
        ) {
          throw new NotAllowedError(
            'Only platform admins may approve cleanup or act on cleanup workflows',
          );
        }
      }
    }
    next();
  });

  // Object-level authorization: apply the same visibility rules as GET /requests.
  const visibleRequest = async (req: express.Request, id: number) => {
    if (!Number.isSafeInteger(id) || id < 1)
      throw new NotFoundError('Request not found');
    const credentials = await httpAuth.credentials(req, {
      allow: ['user', 'service'],
    });
    const found = await store.get(id);
    if (!found) throw new NotFoundError('Request not found');
    if (credentials.principal.type === 'service') return found;
    const actor = actorId(credentials.principal.userEntityRef);
    const { isAdmin, groups } = await principalResolver(credentials);
    if (isAdmin) return found;
    if (found.cleanupKey && mayAccessCleanup(found, groups, actor, isAdmin))
      return found;
    const allowed = await store.list({
      visibleTo: { requester: actor, ownerGroups: groups },
    });
    if (!allowed.some(item => item.id === id))
      throw new NotFoundError('Request not found');
    return found;
  };

  router.get('/requests/:id', async (req, res) => {
    const found = await visibleRequest(req, Number(req.params.id));
    res.json(found);
  });

  // The request's workflow DAG (for the status view).
  router.get('/requests/:id/workflow', async (req, res) => {
    const found = await visibleRequest(req, Number(req.params.id));
    const graph =
      found.workflowName && options.workflowGraphFor
        ? await options.workflowGraphFor(
            found.workflowName,
            found.workflowNamespace,
          )
        : undefined;
    res.json({
      ...graph,
      phase: graph?.phase ?? found.workflowPhase,
      name: found.workflowName,
      nodes: graph?.nodes ?? [],
      suspendedNodes: found.suspendedNodes ?? [],
    });
  });

  router.post('/requests/:id/request-delete', async (req, res) => {
    const { credentials, actor } = await actorOf(req);
    const row = await store.get(Number(req.params.id));
    if (!row?.cleanupKey || row.parentCleanupId)
      throw new InputError('Only a root cleanup can be submitted');
    const { isAdmin, groups } = await principalResolver(credentials);
    if (!mayAccessCleanup(row, groups, actor, isAdmin))
      throw new NotFoundError(`No request ${req.params.id}`);
    const [decision] = await permissions.authorize(
      [{ permission: requestCreatePermission }],
      { credentials },
    );
    if (decision.result !== AuthorizeResult.ALLOW)
      throw new NotAllowedError('Not allowed to request cleanup');
    if (row.state !== 'PENDING_APPROVAL')
      throw new InputError('Cleanup is no longer pending');
    if (row.cleanupPayloadHash) {
      if (!options.cleanupRegistry)
        throw new InputError(
          'Cleanup registry must be connected to submit this snapshot',
        );
      try {
        await options.cleanupRegistry.verify(row);
      } catch {
        throw new InputError(
          'Cleanup registry entry is missing, changed, or unavailable; refresh the registry before submitting',
        );
      }
    }
    const workflow = req.body?.workflowTemplate;
    const manual = row.cleanupTargets?.some(target => target.manualState);
    if (manual) {
      if (!isAdmin)
        throw new NotAllowedError('Only admins may select a cleanup workflow');
      if (!validCleanupTemplate(workflow))
        throw new InputError('Enter a valid DELETE WorkflowTemplate name');
    } else if (workflow !== undefined) {
      throw new InputError('Cannot override a configured cleanup workflow');
    }
    const changed = await store.requestCleanup(row.id, actor, workflow);
    if (manual && !changed)
      throw new ConflictError(
        'Cleanup was already submitted. Refresh the request.',
      );
    const updated = (await store.get(row.id))!;
    if (changed && options.onCreated) await options.onCreated(updated);
    res.json(updated);
  });

  router.get(
    '/requests/:id/workflow/:workflow/nodes/:nodeId/logs',
    async (req, res) => {
      const credentials = await httpAuth.credentials(req, {
        allow: ['user', 'service'],
      });
      const found = await store.get(Number(req.params.id));
      if (!found) throw new NotFoundError(`No request ${req.params.id}`);
      if (credentials.principal.type === 'user') {
        const { isAdmin, groups } = await principalResolver(credentials);
        const isRequester =
          actorId(credentials.principal.userEntityRef) === found.requester;
        if (
          !isAdmin &&
          !isRequester &&
          !(found.ownerGroup && groups.includes(found.ownerGroup))
        ) {
          throw new NotAllowedError(
            'Not allowed to read pod logs for this request',
          );
        }
      }

      if (
        !found.workflowName ||
        !options.workflowGraphFor ||
        !options.podLogsFor
      ) {
        throw new NotFoundError('No pod logs are available for this request');
      }
      const graph = await options.workflowGraphFor(
        found.workflowName,
        found.workflowNamespace,
      );
      const run = graph.childWorkflows?.find(
        child => child.name === req.params.workflow,
      );
      // A missing child is only "not found" if the children actually loaded.
      if (!run && graph.childWorkflowsUnavailable) {
        throw new ServiceUnavailableError(
          'Related workflows could not be read from Argo; try again',
        );
      }
      const node = run?.nodes.find(n => n.id === req.params.nodeId);
      if (
        !run ||
        !isWorkflowFailure(run.phase) ||
        !isWorkflowFailure(node?.phase) ||
        node?.type !== 'Pod' ||
        !node.podName
      ) {
        throw new NotFoundError('Failed pod not found in this request');
      }
      const logs = await options.podLogsFor(
        run.name,
        node.podName,
        found.workflowNamespace,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ logs });
    },
  );

  /**
   * Retry the request's main workflow (the one carrying its request-id).
   * Argo re-runs only its failed steps and keeps the rest; a failed step that
   * launches a child workflow launches a new one. The request then follows the
   * main workflow again, so it is moved back to IN_PROGRESS right away.
   */
  router.post('/requests/:id/workflow/retry', async (req, res) => {
    const { credentials } = await actorOf(req);
    const { isAdmin } = await principalResolver(credentials);
    if (!isAdmin)
      throw new NotAllowedError('Only platform admins can retry a workflow');

    const found = await store.get(Number(req.params.id));
    if (!found) throw new NotFoundError(`No request ${req.params.id}`);
    if (
      !found.workflowName ||
      !options.workflowGraphFor ||
      !options.retryWorkflow
    ) {
      throw new NotFoundError('No workflow is available for retry');
    }
    const graph = await options.workflowGraphFor(
      found.workflowName,
      found.workflowNamespace,
    );
    if (graph.requestIdLabel !== String(found.id)) {
      throw new NotFoundError('Main workflow not found for this request');
    }
    if (!isWorkflowFailure(graph.phase)) {
      throw new ConflictError('Only a failed main workflow can be retried');
    }
    const phase = await options.retryWorkflow(
      found.workflowName,
      found.workflowNamespace,
    );
    if (found.state === 'FAILED' && options.reconcileRequest) {
      const outcome = await options.reconcileRequest(found);
      // Same as a re-check: a running request must not show the old failure.
      if (outcome.state === 'IN_PROGRESS') {
        await store.setWorkflow(found.id, { error: '' });
      }
    }
    res.json({
      workflow: found.workflowName,
      phase,
      request: await store.get(found.id),
    });
  });

  router.post('/requests/:id/workflow/:workflow/retry', async (req, res) => {
    const { credentials } = await actorOf(req);
    const { isAdmin } = await principalResolver(credentials);
    if (!isAdmin)
      throw new NotAllowedError(
        'Only platform admins can retry a resource workflow',
      );

    const found = await store.get(Number(req.params.id));
    if (!found) throw new NotFoundError(`No request ${req.params.id}`);
    if (
      !found.workflowName ||
      !options.workflowGraphFor ||
      !options.retryWorkflow
    ) {
      throw new NotFoundError('No resource workflow is available for retry');
    }
    const graph = await options.workflowGraphFor(
      found.workflowName,
      found.workflowNamespace,
    );
    const run = graph.childWorkflows?.find(
      child => child.name === req.params.workflow,
    );
    if (
      graph.requestIdLabel !== String(found.id) ||
      !run ||
      isPreparationWorkflow(run, found.id)
    ) {
      throw new NotFoundError('Resource workflow not found in this request');
    }
    if (!isWorkflowFailure(run.phase)) {
      throw new ConflictError('Only a failed resource workflow can be retried');
    }
    const phase = await options.retryWorkflow(
      run.name,
      found.workflowNamespace,
      run.uid,
    );
    res.json({ phase });
  });

  const decide =
    (decision: 'approve' | 'reject') =>
    async (req: express.Request, res: express.Response) => {
      const parsed = decisionSchema.safeParse(req.body ?? {});
      if (!parsed.success) throw new InputError(parsed.error.toString());
      const { credentials, actor } = await actorOf(req);

      const [authz] = await permissions.authorize(
        [{ permission: requestApprovePermission }],
        { credentials },
      );
      if (authz.result !== AuthorizeResult.ALLOW) {
        throw new NotAllowedError('Not allowed to approve or reject requests');
      }

      const request = await store.get(Number(req.params.id));
      if (!request) throw new NotFoundError(`No request ${req.params.id}`);
      if (request.parentCleanupId)
        throw new InputError(
          'This DELETE inherits approval from its parent cleanup request',
        );

      const { isAdmin, groups } = await principalResolver(credentials);
      // An internal action changes platform state directly, with no workflow
      // or Git review in between — the template's approver group is not enough.
      if (request.internalAction && !isAdmin)
        throw new NotAllowedError('Only admins approve this request');
      if (
        decision === 'approve' &&
        request.cleanupTargets?.some(
          target =>
            target.manualState &&
            !validCleanupTemplate(target.argoSubmit.workflowTemplate),
        )
      ) {
        throw new InputError(
          'Select a DELETE WorkflowTemplate before approval',
        );
      }
      if (decision === 'approve' && request.cleanupPayloadHash) {
        if (!options.cleanupRegistry)
          throw new InputError(
            'Cleanup registry must be connected to approve this snapshot',
          );
        try {
          await options.cleanupRegistry.verify(request);
        } catch {
          throw new InputError(
            'Cleanup registry entry is missing, changed, or unavailable; refresh the registry before approval',
          );
        }
      }
      const groupSet = new Set(groups);
      // Decided on the row as it is under the store's lock, not on `request`
      // read above: a concurrent decision may have landed in between.
      const { nextState } = await store.recordDecision(request.id, current =>
        applyDecision({ ...request, ...current }, actor, decision, {
          note: parsed.data.note,
          isAdmin,
          approverInGroup: group => groupSet.has(group),
        }),
      );

      if (nextState === 'APPROVED' && request.internalAction) {
        // No workflow: the handler is the whole job, so it lands terminal here
        // and the poller (which only advances requests with a workflow) never
        // sees it. Failure takes the same shape as a failed submit below.
        const result = await runInternalAction(
          internalActions,
          (await store.get(request.id))!,
        );
        if (result.ok) {
          if (result.result) {
            await store.setInternalResult(request.id, result.result);
          }
          await store.setState(request.id, 'SUCCEEDED');
        } else {
          await store.setWorkflow(request.id, { error: result.error });
          await store.setState(request.id, 'FAILED');
        }
      } else if (nextState === 'APPROVED') {
        try {
          await submitWorkflow((await store.get(request.id))!);
          await store.setState(request.id, 'IN_PROGRESS');
        } catch (e) {
          // Submitting is the last thing that can fail before a workflow
          // exists, and the decision is already recorded by this point. Leaving
          // the request APPROVED would claim it was accepted and is on its way
          // when nothing was ever submitted — a state it can never leave,
          // because the poller only advances requests that have a workflow.
          // Record why and fail it, the same shape the poller uses for a
          // workflow that fails later.
          const message = e instanceof Error ? e.message : String(e);
          await store.setWorkflow(request.id, { error: message });
          await store.setState(request.id, 'FAILED');
        }
      } else if (nextState === 'REJECTED') {
        // No Workflow, no Secret was ever created — just drop the held blob.
        await store.clearSecretEnc(request.id);
      }

      const resolved = (await store.get(request.id))!;
      if (options.onDecided) await options.onDecided(resolved);
      res.json(resolved);
    };

  /**
   * Release a suspend step the workflow is waiting on.
   *
   * The gate is per *step*, not per request (`mayResumeNode`): a suspend
   * template that annotates `platform.io/approver-group` belongs to that team,
   * and the request's owning team is then not sufficient for it. Unannotated
   * steps keep the original rule — whoever may approve the request may resume.
   *
   * The request is re-read from Argo first — the stored list is a cache, and two
   * approvers on the same page is the normal case, not the edge one. The group
   * is read off that live node for the same reason.
   */
  router.post('/requests/:id/resume', async (req, res) => {
    const parsed = resumeSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw new InputError(parsed.error.toString());
    const { credentials, actor } = await actorOf(req);

    const [authz] = await permissions.authorize(
      [{ permission: requestApprovePermission }],
      { credentials },
    );
    if (authz.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError('Not allowed to resume workflows');
    }

    const request = await store.get(Number(req.params.id));
    if (!request) throw new NotFoundError(`No request ${req.params.id}`);
    if (!request.workflowName) {
      throw new InputError(`Request ${request.id} has no workflow`);
    }

    if (!options.resumeNode || !options.suspendedNodesFor) {
      throw new InputError('Argo resume is not configured');
    }

    // Live read: the node may have been released since the page rendered.
    const live = await options.suspendedNodesFor(
      request.workflowName,
      request.workflowNamespace,
    );
    // What this route may write back to the cache: the cached gates Argo still
    // has, never a gate it has not cached yet. A new gate is the poll's to
    // record, because the poll notifies a gate's team on first sight; caching
    // it here would mean nobody ever hears about it.
    const cachedIds = new Set((request.suspendedNodes ?? []).map(n => n.id));
    const known = (nodes: SuspendedNode[]) =>
      nodes.filter(n => cachedIds.has(n.id));

    const node = live.find(n => n.id === parsed.data.nodeId);
    if (!node) {
      // Somebody else got there first, which is the outcome the caller wanted.
      await store.setWorkflow(request.id, { suspendedNodes: known(live) });
      if (live.length === 0 && request.state === 'AWAITING_INPUT') {
        await store.setState(request.id, 'IN_PROGRESS');
      }
      res.json({
        resumed: false,
        reason: 'That step is no longer suspended.',
        request: await store.get(request.id),
      });
      return;
    }

    // The gate, decided against the LIVE node and not the stored cache: the
    // approver group is a property of the step, and a template edit must not be
    // raceable by holding a stale page open.
    const { isAdmin, groups } = await principalResolver(credentials);
    const gate = mayResumeNode({
      isAdmin,
      groups,
      ownerGroup: request.ownerGroup,
      approverGroup: node.approverGroup,
    });
    if (!gate.allowed) throw new NotAllowedError(gate.reason);

    const { accepted, rejected, missing, invalid } = filterSuppliedOutputs(
      node,
      parsed.data.parameters,
    );
    // Refuse the whole resume rather than release the step with half an answer:
    // the step cannot be suspended again once it is running.
    if (invalid.length > 0) {
      throw new InputError(
        invalid
          .map(i => `${i.name} must be one of: ${i.allowed.join(', ')}`)
          .join('; '),
      );
    }
    if (missing.length > 0) {
      throw new InputError(
        `This step requires an answer for: ${missing.join(', ')}`,
      );
    }
    await options.resumeNode(request.workflowName, node.id, {
      namespace: request.workflowNamespace,
      outputParameters: accepted,
    });

    // The decision is auditable in the same trail as the first approval: it is
    // the same kind of act, on the same request, by the same people.
    await store.addApproval(request.id, {
      approver: actor,
      decision: 'approve',
      note: [
        `resumed step "${node.name}"`,
        parsed.data.note,
        Object.keys(accepted).length
          ? `supplied: ${Object.keys(accepted).join(', ')}`
          : undefined,
      ]
        .filter(Boolean)
        .join(' — '),
      at: new Date().toISOString(),
    });

    const remaining = live.filter(n => n.id !== node.id);
    await store.setWorkflow(request.id, { suspendedNodes: known(remaining) });
    if (remaining.length === 0) await store.setState(request.id, 'IN_PROGRESS');

    res.json({
      resumed: true,
      rejectedParameters: rejected,
      request: await store.get(request.id),
    });
  });

  /**
   * Refuse the gate: stop the workflow instead of releasing it.
   *
   * `/stop` and not `/terminate`, so the workflow's own onExit handlers run and
   * clean up whatever it already created. The request is left to the poller,
   * which sees the workflow fail and moves it to FAILED — one place decides
   * what a stopped workflow means.
   */
  router.post('/requests/:id/stop', async (req, res) => {
    const parsed = stopSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw new InputError(parsed.error.toString());
    const { credentials, actor } = await actorOf(req);

    const [authz] = await permissions.authorize(
      [{ permission: requestApprovePermission }],
      { credentials },
    );
    if (authz.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError('Not allowed to stop workflows');
    }

    const request = await store.get(Number(req.params.id));
    if (!request) throw new NotFoundError(`No request ${req.params.id}`);
    if (!request.workflowName) {
      throw new InputError(`Request ${request.id} has no workflow`);
    }

    const { isAdmin, groups } = await principalResolver(credentials);
    const { nodeId } = parsed.data;

    if (nodeId) {
      // Refusing one gate. The step's own team decides, exactly as it does for
      // resume — a team that may release a step may also refuse it, and the
      // owning team is no more entitled here than it is there. Read live from
      // Argo rather than from the stored cache, for the same reason resume
      // does: the cache can be a poll behind a template edit.
      if (!options.suspendedNodesFor) {
        throw new InputError('Argo resume is not configured');
      }
      const live = await options.suspendedNodesFor(
        request.workflowName,
        request.workflowNamespace,
      );
      const node = live.find(n => n.id === nodeId);
      if (!node) {
        res.json({
          stopped: false,
          reason: 'That step is no longer suspended.',
        });
        return;
      }
      const gate = mayResumeNode({
        isAdmin,
        groups,
        ownerGroup: request.ownerGroup,
        approverGroup: node.approverGroup,
      });
      if (!gate.allowed) throw new NotAllowedError(gate.reason);
    } else {
      // Abandoning the request. Wider than a gate on purpose: whoever asked for
      // this should be able to withdraw it without finding an approver.
      const gate = mayStopWorkflow({
        isAdmin,
        groups,
        actor,
        ownerGroup: request.ownerGroup,
        requester: request.requester,
      });
      if (!gate.allowed) throw new NotAllowedError(gate.reason);
    }

    if (!options.stopWorkflow)
      throw new InputError('Argo stop is not configured');

    const reason = parsed.data.note
      ? `stopped by ${actor}: ${parsed.data.note}`
      : `stopped by ${actor}`;
    await options.stopWorkflow(request.workflowName, {
      namespace: request.workflowNamespace,
      message: reason,
    });

    // Recorded as a rejection, because that is what refusing a gate is.
    await store.addApproval(request.id, {
      approver: actor,
      decision: 'reject',
      note: [`stopped the workflow`, parsed.data.note]
        .filter(Boolean)
        .join(' — '),
      at: new Date().toISOString(),
    });
    await store.setWorkflow(request.id, {
      suspendedNodes: [],
      error: reason,
    });

    res.json({ stopped: true, request: await store.get(request.id) });
  });

  /**
   * Re-check a FAILED request against Argo, on demand.
   *
   * An operator may have retried (same workflow) or resubmitted (a new one
   * carrying the same request-id label) outside the platform; nothing polls a
   * FAILED request, so without this the request stays failed forever while its
   * workflow runs. This only ever *reads* Argo and mirrors what it already
   * says — it never calls Argo's `/retry` or `/resubmit`. Restarting a workflow
   * is a cluster operation the platform deliberately does not offer, and
   * router.test.ts asserts on the fetch URLs so that cannot rot.
   */
  router.post('/requests/:id/refresh', async (req, res) => {
    // The same gate as GET /requests/:id: whoever may see the request may
    // re-check it. It grants no new power — the outcome is a function of
    // Argo's state, not of the caller.
    const request = await visibleRequest(req, Number(req.params.id));

    // Only from FAILED. This is not a general-purpose "sync everything"
    // button: the poller already owns every non-terminal state.
    if (request.state !== 'FAILED') {
      res.json({ request, changed: false, reason: 'not-failed' });
      return;
    }
    // An internal action never ran a workflow, so Argo has nothing to say
    // about it — and a workflow that happens to carry its request-id label
    // must not flip it to SUCCEEDED without the action having run.
    if (!options.reconcileRequest || request.internalAction) {
      // Argo is not wired (unit tests, a stripped deployment). Nothing to
      // re-read, so the request is exactly as failed as it was.
      res.json({ request, changed: false, reason: 'still-failed' });
      return;
    }

    const outcome = await options.reconcileRequest(request);
    if (outcome.state === 'IN_PROGRESS') {
      // A request showing IN_PROGRESS beside the previous run's failure reason
      // is worse than either state alone. `setWorkflow` writes only the keys it
      // is given, so '' is how the column is emptied; the DTO renders `error`
      // on truthiness, so an empty one shows nothing.
      await store.setWorkflow(request.id, { error: '' });
    }

    // Re-read: reconcileRequest wrote the new state, phase and possibly a new
    // workflowName (the resubmit case) straight to the store, so the row read
    // above is already stale.
    res.json({
      request: await store.get(request.id),
      changed: outcome.changed,
      reason: outcome.reason,
    });
  });

  /**
   * Destroy a finished request and its approvals, on demand.
   *
   * Retention already deletes these rows on a timer; this is the same act with
   * a person behind it, and it answers to the same rule about *which* rows may
   * go — `isDeletable`, shared with `planRetention` so the button and the sweep
   * cannot disagree. A live request (APPROVED, IN_PROGRESS, AWAITING_INPUT) is
   * refused: its workflow still references it, and the secret sweep reads
   * IN_PROGRESS ids to decide which Secrets are orphaned. PENDING_APPROVAL is
   * refused too — it has a decision ahead of it, not behind it.
   *
   * Authorisation is `/stop`'s, deliberately: the coarse permission, then the
   * same admin-or-owning-team check on the request itself.
   */
  router.delete('/requests/:id', async (req, res) => {
    const { credentials, actor } = await actorOf(req);

    const [authz] = await permissions.authorize(
      [{ permission: requestDeletePermission }],
      { credentials },
    );
    if (authz.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError('Not allowed to delete requests');
    }

    const request = await store.get(Number(req.params.id));
    if (!request) throw new NotFoundError(`No request ${req.params.id}`);

    const { isAdmin, groups } = await principalResolver(credentials);
    const allowed =
      isAdmin || (!!request.ownerGroup && groups.includes(request.ownerGroup));
    if (!allowed) {
      throw new NotAllowedError(
        'Only the owning service team or an admin can delete this request',
      );
    }

    if (!isDeletable(request.state)) {
      throw new InputError(
        `Request ${request.id} is ${request.state} and cannot be deleted. ` +
          `Stop its workflow or decide it first.`,
      );
    }

    await store.deleteById(request.id);
    // The row and its approvals are gone; this line is the audit trail now.
    options.logger?.info(
      `request ${request.id} (${request.state}, ${request.kind} ` +
        `${request.resourceType}/${request.resourceName}) deleted by ${actor}`,
    );

    res.status(204).end();
  });

  router.post('/requests/:id/approve', decide('approve'));
  router.post('/requests/:id/reject', decide('reject'));

  /**
   * Whether new submissions are being refused.
   *
   * Readable by any authenticated caller because the frontend has to know
   * whether to show the request form or the maintenance page. Writable only by
   * admins — and that check is here, not in the UI, because hiding a switch is
   * not the same as refusing to flip it.
   */
  router.get('/maintenance', async (req, res) => {
    await httpAuth.credentials(req, { allow: ['user', 'service'] });
    res.json({ enabled: (await store.getSetting('maintenance')) === 'true' });
  });

  router.put('/maintenance', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const { isAdmin } = await principalResolver(credentials);
    if (!isAdmin)
      throw new NotAllowedError(
        'Only platform admins may change maintenance mode',
      );
    const enabled = Boolean(req.body?.enabled);
    await store.setSetting('maintenance', enabled ? 'true' : 'false');
    res.json({ enabled });
  });

  // Admin › Sidebar visibility: who each sidebar entry is offered to, by href.
  // Decluttering, not access control — a hidden route still resolves if
  // typed, as with the built-in defaults (navVisibility.ts).
  const readNavOverrides = async (): Promise<Record<string, string>> => {
    try {
      return JSON.parse((await store.getSetting('nav-visibility')) ?? '{}');
    } catch {
      return {};
    }
  };

  const readNavOrder = async (): Promise<string[]> => {
    try {
      const order = JSON.parse((await store.getSetting('nav-order')) ?? '[]');
      return Array.isArray(order) ? order : [];
    } catch {
      return [];
    }
  };

  // An admin-set default ("Set as new default"): what Reset returns to and
  // what the editor's "changed" marks compare with. Null means the built-in
  // defaults in navVisibility.ts.
  const readNavDefaults = async () => {
    try {
      const d = JSON.parse((await store.getSetting('nav-defaults')) ?? 'null');
      return d && typeof d === 'object' ? d : null;
    } catch {
      return null;
    }
  };

  // Validates `{ overrides, order? }`; a missing order keeps `fallbackOrder`.
  const parseNavSettings = (raw: any, fallbackOrder: string[]) => {
    const body = raw?.overrides;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new InputError('overrides must be an object of href → audience');
    }
    const overrides: Record<string, string> = {};
    for (const [href, audience] of Object.entries(body)) {
      if (!href.startsWith('/')) throw new InputError(`Not a route: ${href}`);
      if (!['all', 'admins', 'nobody'].includes(audience as string)) {
        throw new InputError(`${href}: audience must be all, admins or nobody`);
      }
      // The Admin tab is fixed to admins: hiding it would lock admins out of
      // this very screen.
      if (href === '/admin') continue;
      overrides[href] = audience as string;
    }
    // The sidebar order, as hrefs. Admin is left out: it is always last.
    let order = fallbackOrder;
    if (raw.order !== undefined) {
      const list = raw.order;
      if (
        !Array.isArray(list) ||
        list.length > 200 ||
        list.some(h => typeof h !== 'string' || !h.startsWith('/'))
      ) {
        throw new InputError('order must be a list of routes');
      }
      order = [...new Set(list as string[])].filter(h => h !== '/admin');
    }
    return { overrides, order };
  };

  router.get('/nav-visibility', async (req, res) => {
    await httpAuth.credentials(req, { allow: ['user', 'service'] });
    res.json({
      overrides: await readNavOverrides(),
      order: await readNavOrder(),
      defaults: await readNavDefaults(),
    });
  });

  router.put('/nav-visibility', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const { isAdmin } = await principalResolver(credentials);
    if (!isAdmin)
      throw new NotAllowedError(
        'Only platform admins may change sidebar visibility',
      );
    const { overrides, order } = parseNavSettings(
      req.body,
      await readNavOrder(),
    );
    // Optional: an object sets a new default, null goes back to the built-in
    // one, absent keeps what is saved.
    let defaults = await readNavDefaults();
    if (req.body?.defaults === null) defaults = null;
    else if (req.body?.defaults !== undefined)
      defaults = parseNavSettings(req.body.defaults, []);
    await store.setSetting('nav-visibility', JSON.stringify(overrides));
    await store.setSetting('nav-order', JSON.stringify(order));
    await store.setSetting('nav-defaults', JSON.stringify(defaults));
    res.json({ overrides, order, defaults });
  });

  return router;
}
