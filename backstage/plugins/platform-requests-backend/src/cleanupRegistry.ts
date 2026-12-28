import { parseCleanupEnvelope, parseCleanupState } from './cleanupEnvelope';
import type { ResolvedCleanupOrigin } from './cleanupOrigin';
import { createHash } from 'crypto';
import { CoreV1Api, KubeConfig } from '@kubernetes/client-node';
import { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  ArgoSubmitSpec,
  CleanupTarget,
  Request,
  normalizeEntityRef,
  resourceRef,
} from '@internal/plugin-platform-common';
import { RequestsStore } from './store';

const STATUS_KEY = 'cleanup-registry-status';
import { ResourceProvenance } from './resourceProvenance';

export interface CleanupRegistryConfig {
  namespace: string;
  configMap: string;
  context?: string;
  /** Dot-separated path within state-json. Never searches child payloads. */
  resourceIdPath: string;
  typeAliases?: Record<string, string>;
}
export interface RegistryEntryStatus {
  key: string;
  resourceName?: string;
  originWorkflow?: string;
  requestId?: number;
  status: 'pending' | 'tracked' | 'blocked';
  reason?: string;
}
export interface CleanupRegistryStatus {
  enabled: boolean;
  namespace: string;
  configMap: string;
  lastSync?: string;
  error?: string;
  entries: RegistryEntryStatus[];
}

const object = (value: unknown): Record<string, unknown> => {
  const decoded = typeof value === 'string' ? JSON.parse(value) : value;
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
    throw new Error('Expected a JSON object');
  }
  return decoded as Record<string, unknown>;
};

/** Only top-level resources are roots; their nested children belong to their DELETE. */
export function cleanupRootIds(raw: string, path = 'resource_id'): string[] {
  const entry = object(raw);
  const state = 'state-json' in entry ? object(entry['state-json']) : entry;
  const valid = (value: unknown): string => {
    if (
      typeof value !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/.test(value)
    ) {
      throw new Error('Root resource ID must be a catalog metadata.name');
    }
    return value;
  };
  if (
    path !== 'resource_id' ||
    'resource_id' in state ||
    'resource_ids' in state
  ) {
    let value: unknown = state;
    const parts =
      path === 'resource_id' && 'resource_ids' in state
        ? ['resource_ids']
        : path.split('.');
    if ('resource_ids' in state && 'resource_id' in state)
      throw new Error('Specify resource_id or resource_ids, not both');
    for (const part of parts) {
      if (
        !part ||
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        !Object.prototype.hasOwnProperty.call(value, part)
      ) {
        throw new Error(`Missing root resource ID at ${path}`);
      }
      value = (value as Record<string, unknown>)[part];
    }
    const ids = Array.isArray(value) ? value.map(valid) : [valid(value)];
    if (!ids.length) throw new Error('Cleanup entry has no root resources');
    return [...new Set(ids)];
  }
  const ids: string[] = [];
  for (const [type, resources] of Object.entries(state)) {
    if (type === '$' || type === 'timestamp') continue;
    for (const rawResource of Array.isArray(resources)
      ? resources
      : [resources]) {
      if (
        !rawResource ||
        typeof rawResource !== 'object' ||
        Array.isArray(rawResource)
      ) {
        throw new Error(`Root ${type} must be a resource object`);
      }
      const resource = rawResource as Record<string, unknown>;
      const children = resource.children;
      const nestedId =
        children && typeof children === 'object' && !Array.isArray(children)
          ? (children as Record<string, unknown>).resource_id
          : undefined;
      if (
        resource.resource_id !== undefined &&
        nestedId !== undefined &&
        resource.resource_id !== nestedId
      ) {
        throw new Error(`Root ${type} has conflicting resource IDs`);
      }
      ids.push(valid(resource.resource_id ?? nestedId));
    }
  }
  if (!ids.length) throw new Error('Cleanup entry has no root resources');
  return [...new Set(ids)];
}

/** Compatibility for callers that require exactly one root. */
export function parentResourceId(raw: string, path = 'resource_id'): string {
  const ids = cleanupRootIds(raw, path);
  if (ids.length !== 1)
    throw new Error('Cleanup entry contains multiple root resources');
  return ids[0];
}

export function createConfigMapReader(config: CleanupRegistryConfig) {
  const kube = new KubeConfig();
  // A mounted KUBECONFIG may target a different cluster for other plugins.
  const inCluster = Boolean(process.env.KUBERNETES_SERVICE_HOST);
  if (inCluster) {
    kube.loadFromCluster();
  } else {
    kube.loadFromDefault();
    if (config.context) kube.setCurrentContext(config.context);
  }
  const cluster = kube.getCurrentCluster();
  if (!cluster)
    throw new Error('Cleanup registry Kubernetes context has no cluster');
  const api = kube.makeApiClient(CoreV1Api);
  return {
    connection: inCluster ? 'in-cluster' : 'default',
    apiHost: new URL(cluster.server).host,
    source: `${cluster.server}/${config.namespace}/${config.configMap}`,
    read: async () =>
      (
        await api.readNamespacedConfigMap({
          name: config.configMap,
          namespace: config.namespace,
        })
      ).data ?? {},
  };
}

/** Canonical entries capture immutable DELETE payloads; legacy entries keep Git resolution. */
export function createCleanupRegistrySync(deps: {
  config: CleanupRegistryConfig;
  source: string;
  read: () => Promise<Record<string, string>>;
  catalog: CatalogService;
  auth: AuthService;
  catalogNamespace: string;
  store: RequestsStore;
  logger: LoggerService;
  ownerResolver: (type: string) => Promise<string | undefined>;
  verbConfigResolver: (
    type: string,
    kind: string,
  ) => Promise<{ argoSubmit?: unknown; resultOutput?: string } | undefined>;
  provenanceResolver: (
    name: string,
    type: string,
  ) => Promise<ResourceProvenance>;
  originResolver?: (name: string) => Promise<ResolvedCleanupOrigin>;
  onCreated?: (request: Request) => Promise<void>;
}) {
  let status: CleanupRegistryStatus = {
    enabled: true,
    namespace: deps.config.namespace,
    configMap: deps.config.configMap,
    entries: [],
  };
  let inFlight: Promise<void> | undefined;
  const scan = async () => {
    const entries: RegistryEntryStatus[] = [];
    let message = 'Cannot read cleanup registry ConfigMap';
    try {
      const data = await deps.read();
      message = 'Cannot obtain Backstage service credentials for cleanup';
      const credentials = await deps.auth.getOwnServiceCredentials();
      message = 'Cannot process cleanup registry entries';
      // Cache type-level lookups for this scan only, so catalog edits take effect next scan.
      const types = new Map<
        string,
        Promise<{
          ownerGroup?: string;
          argoSubmit?: unknown;
          resultOutput?: string;
        }>
      >();
      const deleteConfig = (type: string) => {
        let verb = types.get(type);
        if (!verb) {
          verb = Promise.all([
            deps.ownerResolver(type),
            deps.verbConfigResolver(type, 'DELETE'),
          ]).then(([ownerGroup, config]) => ({ ownerGroup, ...config }));
          types.set(type, verb);
        }
        return verb;
      };
      const origins = new Map<string, Promise<ResolvedCleanupOrigin>>();
      const resolveOrigin = (name: string) => {
        let found = origins.get(name);
        if (!found) {
          found = deps.originResolver
            ? deps.originResolver(name)
            : Promise.resolve({ workflowName: name, resourceOwnerRefs: [] });
          origins.set(name, found);
        }
        return found;
      };
      const resourceFor = (name: string) =>
        deps.catalog
          .getEntityByRef(resourceRef(deps.catalogNamespace, name), {
            credentials,
          })
          .catch(() => undefined);
      const projectRefs = (
        entity: Awaited<ReturnType<typeof resourceFor>>,
        fallback: string[],
      ) => {
        if (!entity) return fallback;
        if (entity.kind.toLowerCase() !== 'resource') return [];
        const refs =
          entity.relations
            ?.filter(relation => relation.type === 'ownedBy')
            .map(relation => relation.targetRef) ?? [];
        if (!refs.length && typeof entity.spec?.owner === 'string')
          refs.push(entity.spec.owner);
        return [...new Set(refs.map(ref => normalizeEntityRef(ref, 'Group')))];
      };
      for (const [key, value] of Object.entries(data)) {
        const item: RegistryEntryStatus = { key, status: 'blocked' };
        entries.push(item);
        try {
          const identity = createHash('sha256')
            .update(JSON.stringify([deps.source, key]))
            .digest('hex');
          const cleanupKey = `cleanup-batch:${identity}`;
          const snapshot = parseCleanupState(value);
          const existing = await deps.store.cleanupRequest(cleanupKey);
          // Already imported legacy requests retain their original Git contract.
          if (
            snapshot &&
            !(
              existing &&
              !existing.cleanupPayloadHash &&
              !snapshot.workflowTemplate
            )
          ) {
            item.resourceName = key;
            const { data: state, workflowTemplate, payloadHash } = snapshot;
            const name =
              typeof state?.resource_id === 'string' &&
              /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/.test(state.resource_id)
                ? state.resource_id
                : key;
            if (existing) {
              item.requestId = existing.id;
              if (existing.cleanupPayloadHash !== payloadHash)
                throw new Error(
                  'Registry payload changed; use a new entry for a new attempt',
                );
              if (existing.state === 'PENDING_APPROVAL') {
                const refs = projectRefs(await resourceFor(name), []);
                await deps.store.refreshCleanupProjects(existing.id, {
                  [name]: refs,
                });
              }
              item.status =
                existing.state === 'PENDING_APPROVAL' ? 'pending' : 'tracked';
              continue;
            }
            const active = await deps.store.activeDeletion(name);
            if (active) {
              item.requestId = active.id;
              throw new Error(`A DELETE request already exists for ${name}`);
            }
            const entity = await resourceFor(name);
            const refs = projectRefs(entity, []);
            const type =
              typeof entity?.spec?.type === 'string' && entity.spec.type
                ? entity.spec.type
                : workflowTemplate ?? 'unknown';
            const verb = workflowTemplate ? await deleteConfig(type) : {};
            const argoSubmit = (verb.argoSubmit as
              | ArgoSubmitSpec
              | undefined) ?? {
              workflowTemplate,
              forwardParams: false,
              parameters: { 'request-json': '<< requestJson >>' },
            };
            const created = await deps.store.create({
              kind: 'DELETE',
              cleanupKey,
              cleanupRegistryEntry: key,
              cleanupPayloadHash: payloadHash,
              resourceName: key,
              resourceType: 'cleanup-batch',
              requester: `cleanup-registry:${deps.config.namespace}/${deps.config.configMap}`,
              resourceOwnerRefs: refs,
              params: {},
              cleanupTargets: [
                {
                  resourceName: name,
                  resourceType: type,
                  resourceOwnerRefs: refs,
                  ownerGroup: verb.ownerGroup,
                  resultOutput: verb.resultOutput,
                  ...(workflowTemplate
                    ? { requestJson: state, useStateAsResourceData: true }
                    : { manualState: { value: snapshot.state } }),
                  argoSubmit,
                },
              ],
            });
            item.requestId = created.id;
            item.status = 'pending';
            await deps.onCreated?.(created);
            continue;
          }
          const envelope = parseCleanupEnvelope(value);
          if (envelope) {
            item.originWorkflow = envelope.originWorkflow;
            const names = envelope.roots.map(target => target.name);
            item.resourceName = names.join(', ');
            if (envelope.requestGroup) {
              const group = await deps.catalog.getEntityByRef(
                envelope.requestGroup,
                { credentials },
              );
              if (group?.kind.toLowerCase() !== 'group')
                throw new Error(
                  'owner/requester must resolve to an existing catalog Group',
                );
            }
            if (existing) {
              item.requestId = existing.id;
              if (
                envelope.requestGroup &&
                existing.state === 'PENDING_APPROVAL'
              ) {
                const origin = await resolveOrigin(envelope.originWorkflow);
                for (const name of names) {
                  const owners = projectRefs(
                    await resourceFor(name),
                    origin.resourceOwnerRefs,
                  );
                  if (owners.length && !owners.includes(envelope.requestGroup))
                    throw new Error(
                      'The declared owner/requester group does not own every resource in this cleanup',
                    );
                }
              }
              let upgraded = false;
              if (
                !existing.cleanupRequestGroup &&
                envelope.requestGroup &&
                existing.cleanupPayloadHash === envelope.legacyPayloadHash
              ) {
                upgraded = await deps.store.adoptCleanupRequestGroup(
                  existing.id,
                  envelope.requestGroup,
                  envelope.payloadHash,
                );
              }
              if (
                !upgraded &&
                existing.cleanupPayloadHash !== envelope.payloadHash
              )
                throw new Error(
                  'Registry payload changed; the existing cleanup keeps its reviewed snapshot. Use a new entry for a new attempt',
                );
              if (existing.state === 'PENDING_APPROVAL') {
                const origin = await resolveOrigin(envelope.originWorkflow);
                const owners: Record<string, string[]> = {};
                for (const name of names)
                  owners[name] = projectRefs(
                    await resourceFor(name),
                    origin.resourceOwnerRefs,
                  );
                await deps.store.refreshCleanupProjects(existing.id, owners);
              }
              item.status =
                existing.state === 'PENDING_APPROVAL' ? 'pending' : 'tracked';
              continue;
            }
            if (!envelope.requestGroup)
              throw new Error(
                'New cleanup entries require an owner or requester group',
              );
            const origin = await resolveOrigin(envelope.originWorkflow);
            const targets: CleanupTarget[] = [];
            for (const root of envelope.roots) {
              const active = await deps.store.activeDeletion(root.name);
              if (active) {
                item.requestId = active.id;
                throw new Error(
                  `A DELETE request already exists for ${root.name}`,
                );
              }
              const entity = await resourceFor(root.name);
              const type =
                typeof entity?.spec?.type === 'string'
                  ? entity.spec.type
                  : (root.type &&
                      (deps.config.typeAliases?.[root.type] ?? root.type)) ||
                    origin.resourceType;
              if (!type)
                throw new Error(
                  'Cannot determine DELETE resource type; use a typed root or a linked original CREATE workflow',
                );
              const config = await deleteConfig(type);
              if (!config.argoSubmit || typeof config.argoSubmit !== 'object')
                throw new Error(
                  `No platform.io/verb-delete configured for ${type}`,
                );
              const spec = config.argoSubmit as ArgoSubmitSpec;
              targets.push({
                resourceName: root.name,
                resourceType: type,
                requestJson: root.requestJson,
                resourceOwnerRefs: projectRefs(
                  entity,
                  origin.resourceOwnerRefs,
                ),
                ownerGroup: config.ownerGroup,
                sourceRequestId: origin.requestId,
                resourceRequester: origin.requester,
                argoSubmit: {
                  ...spec,
                  workflowTemplate: spec.workflowTemplate ?? type,
                  forwardParams: false,
                  parameters: {
                    ...spec.parameters,
                    'request-json': '<< requestJson >>',
                  },
                },
                resultOutput: config.resultOutput,
              });
            }
            if (
              targets.some(
                target =>
                  target.resourceOwnerRefs.length &&
                  !target.resourceOwnerRefs.includes(envelope.requestGroup!),
              )
            ) {
              throw new Error(
                'The declared owner/requester group does not own every resource in this cleanup',
              );
            }
            const ownerGroup = targets.every(
              target => target.ownerGroup === targets[0].ownerGroup,
            )
              ? targets[0].ownerGroup
              : undefined;
            const created = await deps.store.create({
              kind: 'DELETE',
              cleanupKey,
              cleanupTargets: targets,
              cleanupOrigin: {
                workflowName: origin.workflowName,
                namespace: origin.namespace,
                uid: origin.uid,
                requestId: origin.requestId,
              },
              cleanupRequestGroup: envelope.requestGroup,
              cleanupRegistryEntry: key,
              cleanupPayloadHash: envelope.payloadHash,
              resourceType: 'cleanup-batch',
              resourceName: names.join(', '),
              resourceNames: names,
              requester: `cleanup-registry:${deps.config.namespace}/${deps.config.configMap}`,
              ownerGroup,
              resourceOwnerRefs: [
                ...new Set(targets.flatMap(target => target.resourceOwnerRefs)),
              ],
              resourceRequester: origin.requester,
              sourceRequestId: origin.requestId,
              params: {},
            });
            item.requestId = created.id;
            item.status = 'pending';
            await deps.onCreated?.(created);
            continue;
          }
          const names = cleanupRootIds(value, deps.config.resourceIdPath);
          item.resourceName = names.join(', ');
          if (existing) {
            item.requestId = existing.id;
            const previous = existing.cleanupTargets
              ?.map(target => target.resourceName)
              .sort();
            if (
              JSON.stringify(previous) !== JSON.stringify([...names].sort())
            ) {
              throw new Error(
                'Registry root IDs changed; the existing request preserves its reviewed target list',
              );
            }
            if (
              existing.state === 'PENDING_APPROVAL' &&
              existing.cleanupTargets
            ) {
              const owners: Record<string, string[]> = {};
              for (const target of existing.cleanupTargets) {
                const resource = await deps.catalog.getEntityByRef(
                  resourceRef(deps.catalogNamespace, target.resourceName),
                  { credentials },
                );
                const refs =
                  resource?.relations
                    ?.filter(relation => relation.type === 'ownedBy')
                    .map(relation => relation.targetRef) ?? [];
                if (!refs.length && typeof resource?.spec?.owner === 'string')
                  refs.push(resource.spec.owner);
                owners[target.resourceName] = refs.map(ref =>
                  normalizeEntityRef(ref, 'Group'),
                );
              }
              await deps.store.refreshCleanupProjects(existing.id, owners);
            }
            if (
              existing.state === 'PENDING_APPROVAL' &&
              !existing.resourceRequester &&
              existing.cleanupTargets
            ) {
              const history = await Promise.all(
                existing.cleanupTargets.map(target =>
                  deps
                    .provenanceResolver(
                      target.resourceName,
                      target.resourceType,
                    )
                    .catch(() => ({} as ResourceProvenance)),
                ),
              );
              if (
                history[0]?.resourceRequester &&
                history.every(
                  record =>
                    record.resourceRequester === history[0].resourceRequester,
                )
              ) {
                await deps.store.create({
                  ...existing,
                  resourceRequester: history[0].resourceRequester,
                  sourceRequestId: history.every(
                    record =>
                      record.sourceRequestId === history[0].sourceRequestId,
                  )
                    ? history[0].sourceRequestId
                    : undefined,
                });
              }
            }
            item.status =
              existing.state === 'PENDING_APPROVAL' ? 'pending' : 'tracked';
            continue;
          }
          // Preserve a request imported by the earlier single-root implementation.
          if (names.length === 1) {
            const oldKey = `cleanup-registry:${createHash('sha256')
              .update(JSON.stringify([deps.source, key, names[0]]))
              .digest('hex')}`;
            const old = await deps.store.cleanupRequest(oldKey);
            if (old) {
              item.requestId = old.id;
              const resource = await deps.catalog.getEntityByRef(
                resourceRef(deps.catalogNamespace, names[0]),
                { credentials },
              );
              const refs =
                resource?.relations
                  ?.filter(relation => relation.type === 'ownedBy')
                  .map(relation => relation.targetRef) ?? [];
              if (!refs.length && typeof resource?.spec?.owner === 'string')
                refs.push(resource.spec.owner);
              await deps.store.setCleanupOwners(
                old.id,
                refs.map(ref => normalizeEntityRef(ref, 'Group')),
              );
              item.status =
                old.state === 'PENDING_APPROVAL' ? 'pending' : 'tracked';
              continue;
            }
          }
          const targets: CleanupTarget[] = [];
          for (const name of names) {
            const active = await deps.store.activeDeletion(name);
            if (active) {
              item.requestId = active.id;
              throw new Error(`A DELETE request already exists for ${name}`);
            }
            const entity = await deps.catalog.getEntityByRef(
              resourceRef(deps.catalogNamespace, name),
              { credentials },
            );
            if (!entity || entity.kind.toLowerCase() !== 'resource')
              throw new Error(`Matching catalog Resource not found: ${name}`);
            const type = entity.spec?.type;
            if (typeof type !== 'string' || !type)
              throw new Error(`Catalog Resource has no spec.type: ${name}`);
            const verb = await deleteConfig(type);
            if (!verb.argoSubmit || typeof verb.argoSubmit !== 'object')
              throw new Error(
                `No platform.io/verb-delete configured for ${name} (${type})`,
              );
            const refs =
              entity.relations
                ?.filter(r => r.type === 'ownedBy')
                .map(r => r.targetRef) ?? [];
            if (!refs.length && typeof entity.spec?.owner === 'string')
              refs.push(entity.spec.owner);
            targets.push({
              resourceName: name,
              resourceType: type,
              resourceOwnerRefs: [
                ...new Set(refs.map(ref => normalizeEntityRef(ref, 'Group'))),
              ],
              ownerGroup: verb.ownerGroup
                ? normalizeEntityRef(verb.ownerGroup, 'Group')
                : undefined,
              ...(await deps
                .provenanceResolver(name, type)
                .catch(() => ({} as ResourceProvenance))),
              argoSubmit: verb.argoSubmit as ArgoSubmitSpec,
              resultOutput: verb.resultOutput,
            });
          }
          const requester = targets[0].resourceRequester;
          const sameRequester =
            requester &&
            targets.every(target => target.resourceRequester === requester);
          const ownerGroup = targets.every(
            target => target.ownerGroup === targets[0].ownerGroup,
          )
            ? targets[0].ownerGroup
            : undefined;
          const sourceRequestId = targets.every(
            target => target.sourceRequestId === targets[0].sourceRequestId,
          )
            ? targets[0].sourceRequestId
            : undefined;
          const created = await deps.store.create({
            kind: 'DELETE',
            cleanupKey,
            cleanupTargets: targets,
            resourceName: names.join(', '),
            resourceNames: names,
            resourceType: 'cleanup-batch',
            requester: `cleanup-registry:${deps.config.namespace}/${deps.config.configMap}`,
            ownerGroup,
            resourceOwnerRefs: [
              ...new Set(targets.flatMap(target => target.resourceOwnerRefs)),
            ],
            resourceRequester: sameRequester ? requester : undefined,
            sourceRequestId,
            params: {},
          });
          item.requestId = created.id;
          item.status = 'pending';
          await deps.onCreated?.(created);
        } catch (e) {
          item.reason =
            e instanceof SyntaxError
              ? 'Invalid JSON in registry entry'
              : (e as Error).message;
        }
      }
      status = {
        ...status,
        lastSync: new Date().toISOString(),
        error: undefined,
        entries,
      };
    } catch (error) {
      // Kubernetes errors may contain the registry payload. Only log safe codes.
      const failure = error as
        | { code?: unknown; statusCode?: unknown; cause?: { code?: unknown } }
        | undefined;
      const code = failure?.code ?? failure?.cause?.code;
      const statusCode = failure?.statusCode ?? code;
      deps.logger.warn(message, {
        namespace: deps.config.namespace,
        configMap: deps.config.configMap,
        httpStatus: typeof statusCode === 'number' ? statusCode : undefined,
        errorCode:
          typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(code)
            ? code
            : undefined,
      });
      status = {
        ...status,
        lastSync: new Date().toISOString(),
        error: message,
      };
    }
    // Shared, because only the replica that wins the scheduled sync runs
    // this scan; the other one must not answer with its own empty status.
    await deps.store
      .setSetting(STATUS_KEY, JSON.stringify(status))
      .catch(() => deps.logger.warn('Could not save cleanup registry status'));
  };
  return {
    status: () => status,
    /** The last scan's status, from whichever replica ran it. */
    sharedStatus: async (): Promise<CleanupRegistryStatus> => {
      const saved = await deps.store.getSetting(STATUS_KEY);
      return saved ? (JSON.parse(saved) as CleanupRegistryStatus) : status;
    },
    verify: async (request: Request) => {
      if (!request.cleanupPayloadHash) return; // Previously imported legacy requests keep their original contract.
      const data = await deps.read();
      const value =
        request.cleanupRegistryEntry && data[request.cleanupRegistryEntry];
      if (!value)
        throw new Error('Cleanup registry entry is no longer present');
      const current = parseCleanupState(value) ?? parseCleanupEnvelope(value);
      if (current?.payloadHash !== request.cleanupPayloadHash)
        throw new Error(
          'Cleanup registry payload changed; approval cannot execute an outdated snapshot',
        );
    },
    sync: async () => {
      if (!inFlight)
        inFlight = scan().finally(() => {
          inFlight = undefined;
        });
      await inFlight;
    },
  };
}
