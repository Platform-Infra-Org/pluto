import { createCleanupOriginResolver } from './cleanupOrigin';
import { createCleanupBatchController } from './cleanupBatch';
import {
  createConfigMapReader,
  createCleanupRegistrySync,
} from './cleanupRegistry';
import { createResourceProvenanceResolver } from './resourceProvenance';
import {
  BackstageCredentials,
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { notificationService } from '@backstage/plugin-notifications-node';
import {
  DEFAULT_NAMESPACE,
  Request as PlatformRequest,
  RequestState,
  ServiceOwnerMap,
  resourceRef,
  userRef as catalogUserRef,
  serviceOwnerMap,
} from '@internal/plugin-platform-common';
import { createMayDeleteLookup } from './ownership';
import { createRouter } from './router';
import { RequestsStore } from './store';
import { ArgoClient } from './argo';
import { createNotifier } from './notifications';
import { createSecretStore } from './secretStore';
import { createCipher } from './crypto';
import { createResourceResolver, createSubmitWorkflow } from './provisioning';
import { planRetention, readRetentionConfig } from './retention';
import { isAdminRef } from './maintenance';
import { createAncestorGroups } from './groupAncestry';
import { createQuotaSetAction, QuotaBody, QuotaLimits } from './quotaSetAction';
import { newGates } from './suspend';

/**
 * States whose workflow may still need the request's Secret: approved and
 * being submitted (the Secret is created just before the workflow), running,
 * suspended at a review gate, or failed and still retryable by an operator
 * (the workflow lives until its ttlStrategy, and a retry mounts the same
 * Secret). Anything else is terminal for the workflow, so its Secret is
 * orphaned and the sweep takes it.
 *
 * @public
 */
export const SECRET_ACTIVE_STATES: RequestState[] = [
  'APPROVED',
  'IN_PROGRESS',
  'AWAITING_INPUT',
  'FAILED',
];

/**
 * What {@link reconcileRequest} did — the endpoint reports this to the user, so
 * a no-op says which no-op it was rather than returning a bare 200.
 *
 * @public
 */
export interface ReconcileOutcome {
  /** The request's state after reconciling. */
  state: RequestState;
  /** Did the state actually move? */
  changed: boolean;
  reason:
    | 'moved-to-in-progress'
    | 'moved-to-awaiting-input'
    | 'moved-to-succeeded'
    | 'still-failed'
    | 'workflow-gone'
    | 'not-failed';
}

/**
 * platformRequestsPlugin backend plugin
 *
 * @public
 */
export const platformRequestsPlugin = createBackendPlugin({
  pluginId: 'platform-requests',
  register(env) {
    env.registerInit({
      deps: {
        logger: coreServices.logger,
        config: coreServices.rootConfig,
        auth: coreServices.auth,
        discovery: coreServices.discovery,
        urlReader: coreServices.urlReader,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        database: coreServices.database,
        permissions: coreServices.permissions,
        scheduler: coreServices.scheduler,
        notifications: notificationService,
        userInfo: coreServices.userInfo,
        catalog: catalogServiceRef,
      },
      async init({
        logger,
        config,
        auth,
        discovery,
        urlReader,
        httpAuth,
        httpRouter,
        database,
        permissions,
        scheduler,
        notifications,
        userInfo,
        catalog,
      }) {
        const store = await RequestsStore.create(database);
        logger.info('platform-requests store initialized');

        const argo = new ArgoClient(
          {
            baseUrl:
              config.getOptionalString('platform.argo.baseUrl') ??
              'http://localhost:2746',
            namespace:
              config.getOptionalString('platform.argo.namespace') ?? 'argo',
            defaultTemplate:
              config.getOptionalString('platform.argo.defaultTemplate') ??
              'demo-resource',
            // If set, Argo calls route through the Backstage proxy at this path
            // (which injects the real argo-server auth). Unset = direct baseUrl.
            proxyPath: config.getOptionalString('platform.argo.proxyPath'),
          },
          logger,
          { discovery, auth },
        );

        // Which groups count as platform admins (configurable). An admin
        // bypasses the owning-team approval gate and sees all requests — and,
        // via the notifier below, is told when a request needs approving.
        const adminGroups = config.getOptionalStringArray(
          'platform.rbac.adminGroups',
        ) ?? ['group:default/platform-admins'];

        // Catalog namespace, resolved once here: entityRefs are built from it
        // all over the backend, and refs.ts deliberately takes it as an
        // argument rather than reading config itself.
        const catalogNamespace =
          config.getOptionalString('platform.catalog.namespace') ??
          DEFAULT_NAMESPACE;

        const requesterDisplayName = async (requester: string) => {
          try {
            const entity = await catalog.getEntityByRef(
              catalogUserRef(catalogNamespace, requester),
              { credentials: await auth.getOwnServiceCredentials() },
            );
            const profile = entity?.spec?.profile as
              | { displayName?: unknown }
              | undefined;
            return typeof profile?.displayName === 'string'
              ? profile.displayName
              : undefined;
          } catch (e) {
            logger.warn(`requesterDisplayName failed for '${requester}': ${e}`);
            return undefined;
          }
        };

        const resourceTypeDisplayName = async (resourceType: string) => {
          try {
            const { items } = await catalog.getEntities(
              { filter: { kind: 'template' } },
              { credentials: await auth.getOwnServiceCredentials() },
            );
            const template = items.find(
              entity =>
                entity.metadata.annotations?.['platform.io/resource-type'] ===
                  resourceType || entity.metadata.name === resourceType,
            );
            return template?.metadata.title ?? template?.metadata.name;
          } catch (e) {
            logger.warn(
              `resourceTypeDisplayName failed for '${resourceType}': ${e}`,
            );
            return undefined;
          }
        };

        // Native Backstage notifications (approvers on new requests, requester
        // on decisions + terminal outcomes) — best-effort, see notifications.ts.
        const notify = createNotifier(
          notifications,
          logger,
          adminGroups,
          catalogNamespace,
          requesterDisplayName,
          resourceTypeDisplayName,
        );

        // Per-request Secret provisioning (TechDocs: Explanation -> Secret lifecycle). Disabled
        // unless platform.secrets.enabled; then Kubernetes-backed.
        const secretStore = createSecretStore({ config, logger });
        // One key or a list; the first encrypts, the rest only open blobs from
        // before a rotation (see crypto.ts).
        const keyCfg = config.getOptional('platform.secrets.encryptionKey');
        const keys = Array.isArray(keyCfg)
          ? keyCfg.map(String)
          : [keyCfg].filter(k => typeof k === 'string');
        const cipher = createCipher(keys);

        const { resolveResource, resourceDataFor } = createResourceResolver({
          catalog,
          auth,
          urlReader,
          logger,
          namespace: catalogNamespace,
        });

        // Can this caller see this resource? Asks the catalog *as the caller*,
        // so the answer is the catalog's own permission filter rather than a
        // reimplementation of it — `resolveResource` reads with the backend's
        // service credentials for the provisioning path, which is why the route
        // that exposes it to a human needs this in front.
        const resourceVisibleTo = async (
          credentials: BackstageCredentials,
          resourceName: string,
        ): Promise<boolean> => {
          try {
            return !!(await catalog.getEntityByRef(
              resourceRef(catalogNamespace, resourceName),
              { credentials },
            ));
          } catch (e) {
            // Includes a catalog that is simply unreachable. Fails closed: this
            // guards a read the catalog would otherwise have filtered, so the
            // safe answer to "I could not check" is "you cannot see it".
            logger.warn(`resourceVisibleTo failed for '${resourceName}': ${e}`);
            return false;
          }
        };

        // On APPROVED the router calls this, then flips the request to IN_PROGRESS.
        const submitWorkflow = createSubmitWorkflow({
          argo,
          store,
          resolveResource,
          logger,
          secretStore,
          cipher,
        });

        // The acting user's admin flag + raw group refs (per-team ownership),
        // both from their catalog ownership.
        const principalResolver = async (
          credentials: Parameters<typeof userInfo.getUserInfo>[0],
        ) => {
          try {
            const info = await userInfo.getUserInfo(credentials);
            const groups = info.ownershipEntityRefs;
            const isAdmin = isAdminRef(groups, adminGroups);
            return { isAdmin, groups };
          } catch {
            return { isAdmin: false, groups: [] };
          }
        };

        // Admin-ness for a user we only have a name for.
        //
        // The Scaffolder posts as a service and names the human in
        // `requester`, so `principalResolver` — which needs a user credential —
        // cannot answer for the path most submissions take. Same adminGroups
        // list, but not the same membership test: this reads the entity's own
        // `memberOf` relations, direct membership only. `principalResolver`,
        // the RBAC policy and `useIsAdmin` all read `ownershipEntityRefs`
        // instead, which also carries ancestor groups — normal on this stack
        // (Keycloak->LDAP, nested groups). An admin only by inheritance passes
        // every other check and 503s here; it fails closed, so there is no
        // security hole, just a submit that admin cannot explain.
        //
        // ponytail: direct membership only here. Walk `relations`
        // transitively (or resolve through the same ownership-refs machinery
        // `getUserInfo` uses) if nested-group admins need this to agree with
        // the others too.
        const memberOfRefs = async (userRef: string) => {
          const entity = await catalog.getEntityByRef(
            `user:${catalogNamespace}/${userRef}`,
            { credentials: await auth.getOwnServiceCredentials() },
          );
          return (
            entity?.relations
              ?.filter(r => r.type === 'memberOf')
              .map(r => r.targetRef) ?? []
          );
        };
        const withAncestors = createAncestorGroups({ catalog, auth });
        const adminLookup = async (userRef: string) => {
          try {
            return isAdminRef(await memberOfRefs(userRef), adminGroups);
          } catch {
            return false;
          }
        };

        const configRequest = async (path: string, init: RequestInit = {}) => {
          const token = await auth.getPluginRequestToken({
            onBehalfOf: await auth.getOwnServiceCredentials(),
            targetPluginId: 'config',
          });
          return fetch(`${await discovery.getBaseUrl('config')}${path}`, {
            ...init,
            headers: {
              'Content-Type': 'application/json',
              ...init.headers,
              Authorization: `Bearer ${token.token}`,
            },
          });
        };
        // A service principal reads any project (quotaPrincipalOf); locations
        // with no row come back as zeros, so undefined = unknown location.
        const getQuota = async (
          project: string,
          location: string,
        ): Promise<QuotaLimits | undefined> => {
          const res = await configRequest(
            `/quotas?${new URLSearchParams({ project })}`,
          );
          if (!res.ok) {
            throw new Error(
              `Could not read the current quota (HTTP ${res.status})`,
            );
          }
          const { quotas } = (await res.json()) as {
            quotas: Array<{ location: string; limits: QuotaLimits }>;
          };
          return quotas.find(q => q.location === location)?.limits;
        };
        const putQuota = async (body: QuotaBody) => {
          const res = await configRequest('/quotas', {
            method: 'PUT',
            body: JSON.stringify(body),
          });
          if (!res.ok) {
            const { detail } = (await res.json().catch(() => ({}))) as {
              detail?: unknown;
            };
            throw new Error(
              typeof detail === 'string'
                ? detail
                : JSON.stringify(detail ?? `HTTP ${res.status}`),
            );
          }
        };

        // The resourceType -> service-owner map, same lookup the RBAC
        // permission policy builds (plugin-permission-backend-module-platform-rbac
        // /src/module.ts), from the same platform-common functions — sharing
        // those is what keeps this gate and that policy answering the same
        // question about who may see/act on a resource type. A separate cache
        // from that module's: each runs in its own plugin/process, so there is
        // nothing to share between them in this task; worth revisiting only if
        // the two ever move into one service.
        //
        // ponytail: same short TTL as the policy's cache (30s) — long enough to
        // spare a catalog query on every bulk delete, short enough that a
        // template edit lands quickly.
        let cachedServiceOwners:
          | { map: ServiceOwnerMap; expiresAt: number }
          | undefined;
        const SERVICE_OWNERS_TTL_MS = 30_000;
        const serviceOwners = async (): Promise<ServiceOwnerMap> => {
          const now = Date.now();
          if (cachedServiceOwners && cachedServiceOwners.expiresAt > now) {
            return cachedServiceOwners.map;
          }
          try {
            const { items } = await catalog.getEntities(
              { filter: { kind: 'template' } },
              { credentials: await auth.getOwnServiceCredentials() },
            );
            const map = serviceOwnerMap(
              items.map(t => ({
                metadata: {
                  name: t.metadata.name,
                  annotations: t.metadata.annotations,
                },
                spec: {
                  owner:
                    typeof t.spec?.owner === 'string'
                      ? t.spec.owner
                      : undefined,
                },
              })),
            );
            cachedServiceOwners = {
              map,
              expiresAt: now + SERVICE_OWNERS_TTL_MS,
            };
            return map;
          } catch (e) {
            logger.warn(`serviceOwners failed to fetch templates: ${e}`);
            return new Map();
          }
        };

        // Bulk-delete ownership: the resourceType's service-owner, or the
        // caller owning every named resource. Lives in `ownership.ts` so the
        // rule has tests of its own — the router only ever saw it through an
        // option it could stub.
        const mayDeleteLookup = createMayDeleteLookup({
          catalog,
          auth,
          logger,
          catalogNamespace,
          serviceOwners,
        });

        // The owning service team for a resourceType = the owner of the
        // Scaffolder Template that provides it (matched by a
        // `platform.io/resource-type` annotation, or by template name).
        const ownerResolver = async (
          resourceType: string,
        ): Promise<string | undefined> => {
          try {
            const { items } = await catalog.getEntities(
              { filter: { kind: 'template' } },
              { credentials: await auth.getOwnServiceCredentials() },
            );
            const tpl = items.find(
              t =>
                t.metadata.annotations?.['platform.io/resource-type'] ===
                  resourceType || t.metadata.name === resourceType,
            );
            const owner = tpl?.spec?.owner;
            return typeof owner === 'string' ? owner : undefined;
          } catch (e) {
            logger.warn(`ownerResolver failed for '${resourceType}': ${e}`);
            return undefined;
          }
        };

        // Per-verb Argo submit config for UPDATE/DELETE (create carries it in the
        // template's submit step). Read from the template's `platform.io/verb-*`
        // annotation (JSON: { argoSubmit, resultOutput }).
        const verbConfigResolver = async (
          resourceType: string,
          kind: string,
          requireSuccessfulLookup = false,
        ): Promise<
          { argoSubmit?: unknown; resultOutput?: string } | undefined
        > => {
          const verbKeys: Record<string, string> = {
            UPDATE: 'platform.io/verb-update',
            DELETE: 'platform.io/verb-delete',
          };
          const key = verbKeys[kind];
          if (!key) return undefined;
          try {
            const { items } = await catalog.getEntities(
              { filter: { kind: 'template' } },
              { credentials: await auth.getOwnServiceCredentials() },
            );
            const tpl = items.find(
              t =>
                t.metadata.annotations?.['platform.io/resource-type'] ===
                  resourceType || t.metadata.name === resourceType,
            );
            const raw = tpl?.metadata.annotations?.[key];
            if (!raw) return undefined;
            const parsed = JSON.parse(raw);
            if (
              requireSuccessfulLookup &&
              (!parsed.argoSubmit ||
                typeof parsed.argoSubmit !== 'object' ||
                Array.isArray(parsed.argoSubmit))
            ) {
              throw new Error('Invalid DELETE workflow configuration');
            }
            return {
              argoSubmit: parsed.argoSubmit,
              resultOutput: parsed.resultOutput,
            };
          } catch (e) {
            logger.warn(
              `verbConfigResolver failed for '${resourceType}'/${kind}: ${e}`,
            );
            // A failed lookup must never redirect a cleanup to a different workflow.
            if (requireSuccessfulLookup)
              throw new Error('Cannot resolve catalog DELETE configuration');
            return undefined;
          }
        };

        // Read the configured output parameter off a request's finished workflow.
        const readResult = async (
          r: PlatformRequest,
        ): Promise<string | undefined> => {
          if (!r.resultOutput || !r.workflowName) return undefined;
          try {
            const outs = await argo.outputsFor(
              r.workflowName,
              r.workflowNamespace,
            );
            return outs[r.resultOutput];
          } catch (e) {
            logger.warn(`readResult failed for request ${r.id}: ${e}`);
            return undefined;
          }
        };

        // Read Argo and mirror the workflow's phase onto the request. The poll
        // task runs this per non-terminal request; the re-check endpoint runs
        // the same thing on demand for a FAILED one. One copy, so the two
        // cannot drift apart on the next lifecycle change.
        const reconcileSingleRequest = async (
          r: PlatformRequest,
        ): Promise<ReconcileOutcome> => {
          const { name, phase, message, suspendedNodes } = await argo.statusFor(
            r.id,
            r.workflowNamespace,
            r.workflowName,
          );
          // Nothing carries the request's label any more: Argo's TTL deleted the
          // workflow, so there is nothing left to mirror (or to retry).
          if (!phase) {
            return { state: r.state, changed: false, reason: 'workflow-gone' };
          }
          // Read before the write below replaces the cache it compares to.
          const opened = newGates(r.suspendedNodes, suspendedNodes);
          await store.setWorkflow(r.id, { phase, suspendedNodes });
          await notify.gateNeeded(r, opened);
          // A resubmit runs under a NEW name but copies the request-id label,
          // so follow whichever workflow is authoritative now.
          if (name && name !== r.workflowName) {
            await store.setWorkflow(r.id, { name });
          }

          // A suspend step reports phase Running, and so does the workflow
          // around it — without this the request would sit in IN_PROGRESS
          // indefinitely, looking healthy.
          if (suspendedNodes.length > 0 && r.state !== 'AWAITING_INPUT') {
            await store.setState(r.id, 'AWAITING_INPUT');
            logger.info(
              `request ${r.id}: workflow suspended at ${suspendedNodes
                .map(n => n.name)
                .join(', ')} — awaiting input`,
            );
            return {
              state: 'AWAITING_INPUT',
              changed: true,
              reason: 'moved-to-awaiting-input',
            };
          }
          let movedToInProgress = false;
          // The state this reconcile saw; the terminal moves below apply only
          // from it, so of two overlapping reconciles (two replicas, or the
          // poll and a Refresh click) only one finishes the request and
          // sends the notification.
          let seen = r.state;
          if (suspendedNodes.length === 0 && r.state !== 'IN_PROGRESS') {
            // Resumed here or in the Argo UI, or an operator retried a failed
            // workflow; either way it is moving again.
            await store.setState(r.id, 'IN_PROGRESS');
            movedToInProgress = true;
            seen = 'IN_PROGRESS';
            logger.info(`request ${r.id}: running, back in progress`);
          }

          if (phase === 'Succeeded') {
            // The workflow is the sole Git writer — it created/updated/
            // deleted the resource in the catalog repo itself.
            // Read the configured output → the created resource ref/URL.
            const resultRef = await readResult(r);
            if (resultRef) await store.setResult(r.id, resultRef);
            if (await store.setStateFrom(r.id, seen, 'SUCCEEDED'))
              await notify.finished(r, true, resultRef);
            logger.info(
              `request ${r.id}: workflow succeeded${
                resultRef ? ` → ${resultRef}` : ''
              }`,
            );
            return {
              state: 'SUCCEEDED',
              changed: r.state !== 'SUCCEEDED',
              reason: 'moved-to-succeeded',
            };
          }
          if (phase === 'Failed' || phase === 'Error') {
            // Refresh the message: a second failure may differ from the first.
            await store.setWorkflow(r.id, { error: message });
            if (await store.setStateFrom(r.id, seen, 'FAILED'))
              await notify.finished(r, false);
            logger.info(`request ${r.id}: workflow ${phase}`);
            return {
              state: 'FAILED',
              changed: r.state !== 'FAILED',
              reason: 'still-failed',
            };
          }
          // Still running: either parked at a gate it was already parked at, or
          // in progress.
          if (suspendedNodes.length > 0) {
            return {
              state: 'AWAITING_INPUT',
              changed: false,
              reason: 'moved-to-awaiting-input',
            };
          }
          return {
            state: 'IN_PROGRESS',
            changed: movedToInProgress,
            reason: 'moved-to-in-progress',
          };
        };

        const cleanupBatch = createCleanupBatchController({
          store,
          resolveResource,
          submitWorkflow,
          reconcileChild: reconcileSingleRequest,
        });
        const reconcileRequest = async (
          r: PlatformRequest,
        ): Promise<ReconcileOutcome> => {
          if (r.cleanupTargets) {
            const result = await cleanupBatch.reconcile(r);
            if (
              result.changed &&
              ['SUCCEEDED', 'FAILED'].includes(result.state)
            )
              await notify.finished(r, result.state === 'SUCCEEDED');
            return result;
          }
          return reconcileSingleRequest(r);
        };
        const provenanceResolver = createResourceProvenanceResolver({
          catalog,
          auth,
          catalogNamespace,
          creationRequests: type => store.creationRequests(type),
        });
        let cleanupRegistry:
          | ReturnType<typeof createCleanupRegistrySync>
          | undefined;
        if (config.getOptionalBoolean('platform.cleanup.enabled')) {
          const cleanupConfig = {
            namespace:
              config.getOptionalString('platform.cleanup.namespace') ??
              'argo-workflows',
            configMap:
              config.getOptionalString('platform.cleanup.configMap') ??
              'cleanup-registry',
            context: config.getOptionalString('platform.cleanup.context'),
            resourceIdPath:
              config.getOptionalString('platform.cleanup.resourceIdPath') ??
              'resource_id',
            typeAliases:
              config.getOptional<Record<string, string>>(
                'platform.cleanup.typeAliases',
              ) ?? {},
          };
          const reader = createConfigMapReader(cleanupConfig);
          logger.info('Cleanup registry Kubernetes client configured', {
            connection: reader.connection,
            apiHost: reader.apiHost,
            namespace: cleanupConfig.namespace,
            configMap: cleanupConfig.configMap,
          });
          cleanupRegistry = createCleanupRegistrySync({
            config: cleanupConfig,
            ...reader,
            catalog,
            auth,
            catalogNamespace,
            store,
            logger,
            ownerResolver,
            verbConfigResolver: (type, kind) =>
              verbConfigResolver(type, kind, true),
            provenanceResolver,
            originResolver: createCleanupOriginResolver({
              store,
              catalog,
              auth,
              catalogNamespace,
              namespace:
                config.getOptionalString('platform.argo.namespace') ?? 'argo',
              projectOwnerPath:
                config.getOptionalString(
                  'platform.cleanup.originProjectOwnerPath',
                ) ?? 'owner',
              projectOwnerPaths: config.getOptional<Record<string, string>>(
                'platform.cleanup.originProjectOwnerPaths',
              ),
              workflow: name => argo.originFor(name),
            }),
            onCreated: notify.approvalNeeded,
          });
          await scheduler.scheduleTask({
            id: 'platform-cleanup-registry-sync',
            frequency: {
              seconds:
                config.getOptionalNumber('platform.cleanup.pollSeconds') ?? 30,
            },
            timeout: { seconds: 60 },
            initialDelay: { seconds: 5 },
            fn: () => cleanupRegistry!.sync(),
          });
        }

        httpRouter.use(
          await createRouter({
            httpAuth,
            permissions,
            store,
            logger,
            config,
            submitWorkflow: request =>
              request.cleanupTargets
                ? cleanupBatch.start(request)
                : submitWorkflow(request),
            // Omitted when quotas are off: new requests are refused, and ones
            // already pending fail on approval (runInternalAction).
            internalActions:
              config.getOptionalBoolean('platform.quota.enabled') ?? false
                ? {
                    'quota:set': createQuotaSetAction({
                      // Ancestors too, like the config API's ownershipEntityRefs:
                      // a sub-group member who can see a project can change it.
                      groupsOf: async userRef =>
                        withAncestors(await memberOfRefs(userRef)),
                      isAdmin: adminLookup,
                      getQuota,
                      putQuota,
                    }),
                  }
                : {},
            onCreated: notify.approvalNeeded,
            onDecided: notify.decided,
            workflowGraphFor: (name, namespace) =>
              argo.workflowGraphFor(name, namespace),
            retryWorkflow: (name, namespace, uid) =>
              argo.retryWorkflow(name, namespace, uid),
            podLogsFor: (workflow, pod, namespace) =>
              argo.podLogsFor(workflow, pod, namespace),
            suspendedNodesFor: (name, namespace) =>
              argo.suspendedNodesFor(name, namespace),
            resumeNode: (name, nodeId, opts) =>
              argo.resumeNode(name, nodeId, opts),
            stopWorkflow: (name, opts) => argo.stopWorkflow(name, opts),
            reconcileRequest,
            principalResolver,
            adminLookup,
            mayDeleteLookup,
            ownerResolver,
            cleanupRegistry,
            cleanupProvenanceResolver: provenanceResolver,
            verbConfigResolver,
            resourceDataFor,
            resourceVisibleTo,
            cipher,
            secretsEnabled: !!secretStore,
          }),
        );

        // Poll Argo and mirror workflow phase onto IN_PROGRESS requests; a request
        // is only SUCCEEDED once its workflow Succeeds (completion gating).
        await scheduler.scheduleTask({
          id: 'platform-requests-argo-poll',
          frequency: { seconds: 5 },
          timeout: { seconds: 30 },
          fn: async signal => {
            // AWAITING_INPUT is polled alongside IN_PROGRESS: its workflow is
            // still running, and someone may have resumed the node from the
            // Argo UI, which has to bring the request back by itself.
            const inProgress = [
              ...(await store.list({ state: 'IN_PROGRESS' })),
              ...(await store.list({ state: 'AWAITING_INPUT' })),
            ];
            // A grouped cleanup reconciles its own children, so do not poll
            // those rows again and send duplicate completion notifications.
            for (const r of inProgress.filter(row => !row.parentCleanupId)) {
              // Past the timeout another replica may take the task over;
              // stop here instead of racing it on the rest of the list.
              if (signal.aborted) return;
              try {
                await reconcileRequest(r);
              } catch (e) {
                logger.warn(`poll failed for request ${r.id}: ${e}`);
              }
            }

            // Backfill: succeeded requests whose result output wasn't read yet
            // (e.g. a transient miss) — retry while the workflow still exists.
            // ponytail: naive full scan of SUCCEEDED; fine at this scale.
            const succeeded = await store.list({ state: 'SUCCEEDED' });
            for (const r of succeeded) {
              if (!r.resultOutput || r.resultRef) continue;
              const ref = await readResult(r);
              if (ref) {
                await store.setResult(r.id, ref);
                logger.info(`request ${r.id}: backfilled result → ${ref}`);
              }
            }
          },
        });

        // Safety-net sweep for orphaned/expired request Secrets (the happy path
        // is the Workflow ownerReference). Config-gated; off when secrets are.
        const sweepCfg = config.getOptionalConfig('platform.secrets.sweep');
        if (secretStore && (sweepCfg?.getOptionalBoolean('enabled') ?? true)) {
          const freqCfg = sweepCfg?.getOptionalConfig('frequency');
          const frequency = freqCfg
            ? {
                hours: freqCfg.getOptionalNumber('hours'),
                minutes: freqCfg.getOptionalNumber('minutes'),
                seconds: freqCfg.getOptionalNumber('seconds'),
              }
            : { minutes: 15 };
          const maxAgeMs =
            (sweepCfg?.getOptionalNumber('maxAgeHours') ?? 24) * 3600_000;
          await scheduler.scheduleTask({
            id: 'platform-requests-secret-sweep',
            frequency,
            timeout: { minutes: 2 },
            fn: async () => {
              try {
                // Keep the Secret of every request whose workflow may still need
                // the secret (SECRET_ACTIVE_STATES), including pre-submit requests. Anything
                // else labelled ours is orphaned. maxAgeMs still applies to all of
                // them: it is the backstop for a workflow with no ttlStrategy.
                const active = await Promise.all(
                  SECRET_ACTIVE_STATES.map(state => store.list({ state })),
                );
                await secretStore.sweep({
                  activeRequestIds: new Set(active.flat().map(r => r.id)),
                  maxAgeMs,
                });
              } catch (e) {
                // A Kubernetes client error carries nothing enumerable, so
                // letting it reach the scheduler logs `"message":{}` every
                // tick — a task that is visibly failing and says nothing about
                // why, which is worse than either succeeding or being off.
                // Log the reason and let the next tick retry: this sweep is
                // the safety net, the Workflow ownerReference is the happy
                // path, and one missed pass deletes nothing prematurely.
                logger.warn(`secret sweep failed: ${e}`);
              }
            },
          });
        }

        // Retention: expire undecided requests, then delete terminal ones past
        // their window. Off unless configured — see docs.
        const retention = readRetentionConfig(config, m => logger.warn(m));
        if (retention.enabled) {
          const retFreq = config.getOptionalConfig(
            'platform.requests.retention.frequency',
          );
          await scheduler.scheduleTask({
            id: 'platform-requests-retention',
            frequency: retFreq
              ? {
                  hours: retFreq.getOptionalNumber('hours'),
                  minutes: retFreq.getOptionalNumber('minutes'),
                  seconds: retFreq.getOptionalNumber('seconds'),
                }
              : { hours: 6 },
            timeout: { minutes: 5 },
            fn: async () => {
              const plan = planRetention(retention, new Date());

              if (plan.expirePendingBefore) {
                if (retention.dryRun) {
                  const stale = await store.list({ state: 'PENDING_APPROVAL' });
                  const n = stale.filter(
                    r => r.updatedAt < plan.expirePendingBefore!,
                  ).length;
                  logger.info(
                    `retention (dry run): would expire ${n} pending requests`,
                  );
                } else {
                  const n = await store.expireStale(plan.expirePendingBefore);
                  if (n > 0) {
                    logger.info(`retention: expired ${n} pending requests`);
                  }
                }
              }

              for (const { state, before } of plan.deleteBefore) {
                if (retention.dryRun) {
                  const rows = await store.list({ state });
                  const n = rows.filter(r => r.updatedAt < before).length;
                  logger.info(
                    `retention (dry run): would delete ${n} ${state} requests`,
                  );
                  continue;
                }
                const n = await store.deleteTerminalBefore(
                  state,
                  before,
                  retention.batchSize,
                );
                if (n > 0) {
                  logger.info(`retention: deleted ${n} ${state} requests`);
                }
              }
            },
          });
        }
      },
    });
  },
});
