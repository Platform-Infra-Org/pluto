import { AuthService } from '@backstage/backend-plugin-api';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  CleanupOrigin,
  normalizeEntityRef,
} from '@internal/plugin-platform-common';
import { RequestsStore } from './store';

export interface ResolvedCleanupOrigin extends CleanupOrigin {
  resourceType?: string;
  resourceOwnerRefs: string[];
  requester?: string;
}
/** Source workflow linkage remains useful even after Argo TTL removes the workflow. */
export function createCleanupOriginResolver(deps: {
  store: RequestsStore;
  catalog: CatalogService;
  auth: AuthService;
  namespace: string;
  catalogNamespace: string;
  projectOwnerPath: string;
  projectOwnerPaths?: Record<string, string>;
  workflow: (name: string) => Promise<CleanupOrigin | undefined>;
}) {
  return async (workflowName: string): Promise<ResolvedCleanupOrigin> => {
    const live = await deps.workflow(workflowName).catch(() => undefined);
    const namespace = live?.namespace ?? deps.namespace;
    let source = live?.requestId
      ? await deps.store.get(live.requestId)
      : undefined;
    if (source?.kind !== 'CREATE') source = undefined;
    if (source?.workflowNamespace && source.workflowNamespace !== namespace)
      source = undefined;
    source ??= await deps.store.creationByWorkflow(workflowName, namespace);
    const credentials = await deps.auth.getOwnServiceCredentials();
    const sourceEntity = source
      ? await deps.catalog
          .getEntityByRef(
            `resource:${deps.catalogNamespace}/${source.resourceName}`,
            { credentials },
          )
          .catch(() => undefined)
      : undefined;
    let knownOwners: string[] = [];
    if (
      sourceEntity?.kind.toLowerCase() === 'resource' &&
      sourceEntity.spec?.type === source?.resourceType
    ) {
      knownOwners =
        sourceEntity.relations
          ?.filter(relation => relation.type === 'ownedBy')
          .map(relation => relation.targetRef) ?? [];
      if (!knownOwners.length && typeof sourceEntity.spec?.owner === 'string')
        knownOwners.push(sourceEntity.spec.owner);
    }
    let owner: unknown = source?.params;
    const ownerPath =
      (source && deps.projectOwnerPaths?.[source.resourceType]) ||
      deps.projectOwnerPath;
    for (const part of ownerPath.split('.')) {
      owner =
        owner &&
        typeof owner === 'object' &&
        Object.prototype.hasOwnProperty.call(owner, part)
          ? (owner as Record<string, unknown>)[part]
          : undefined;
    }
    const refs: string[] = [];
    let candidates = knownOwners;
    if (!candidates.length && typeof owner === 'string' && owner.trim())
      candidates = [owner];
    for (const candidate of candidates) {
      const ref = normalizeEntityRef(
        candidate.includes(':') || candidate.includes('/')
          ? candidate
          : `group:${deps.catalogNamespace}/${candidate}`,
        'Group',
      );
      if (!ref.startsWith('group:')) continue;
      const group = await deps.catalog
        .getEntityByRef(ref, { credentials })
        .catch(() => undefined);
      if (group?.kind.toLowerCase() === 'group') refs.push(ref);
    }
    return {
      workflowName,
      namespace,
      uid: live?.uid,
      requestId: source?.id,
      requester: source?.requester,
      resourceType: source?.resourceType,
      resourceOwnerRefs: [...new Set(refs)],
    };
  };
}
