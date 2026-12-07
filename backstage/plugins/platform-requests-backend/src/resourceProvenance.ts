import { InputError } from '@backstage/errors';
import { AuthService } from '@backstage/backend-plugin-api';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { Request, resourceRef } from '@internal/plugin-platform-common';

export interface ResourceProvenance {
  sourceRequestId?: number;
  resourceRequester?: string;
}

/** A workflow's explicit output is authoritative; never guess from a display title. */
export function creationMatchesResource(
  request: Request,
  name: string,
  type: string,
  namespace: string,
): boolean {
  if (
    request.kind !== 'CREATE' ||
    request.state !== 'SUCCEEDED' ||
    request.resourceType !== type
  )
    return false;
  if (!request.resultRef?.trim()) {
    return (
      request.resourceName === name || !!request.resourceNames?.includes(name)
    );
  }
  let refs: unknown = request.resultRef.trim();
  try {
    const parsed = JSON.parse(refs as string);
    if (Array.isArray(parsed)) refs = parsed;
  } catch {
    /* A bare ref is normal. */
  }
  const expected = resourceRef(namespace, name).toLowerCase();
  return (Array.isArray(refs) ? refs : [refs]).some(
    ref =>
      typeof ref === 'string' &&
      (ref.trim() === name || ref.trim().toLowerCase() === expected),
  );
}

/** Missing or ambiguous history grants no inferred requester identity. */
export function selectResourceCreation(
  candidates: Request[],
  name: string,
  type: string,
  namespace: string,
  explicitRequestId?: string,
): ResourceProvenance {
  const matching = candidates.filter(r =>
    creationMatchesResource(r, name, type, namespace),
  );
  if (explicitRequestId !== undefined) {
    if (!/^[1-9]\d*$/.test(explicitRequestId))
      throw new InputError('Invalid platform.io/create-request-id');
    const selected = matching.find(r => String(r.id) === explicitRequestId);
    if (!selected)
      throw new InputError(
        'Catalog create-request-id does not identify a successful CREATE for this resource',
      );
    return {
      sourceRequestId: selected.id,
      resourceRequester: selected.requester,
    };
  }
  if (matching.length !== 1) return {};
  return {
    sourceRequestId: matching[0].id,
    resourceRequester: matching[0].requester,
  };
}

export function createResourceProvenanceResolver(deps: {
  catalog: CatalogService;
  auth: AuthService;
  catalogNamespace: string;
  creationRequests: (type: string) => Promise<Request[]>;
}) {
  return async (name: string, type: string): Promise<ResourceProvenance> => {
    const entity = await deps.catalog.getEntityByRef(
      resourceRef(deps.catalogNamespace, name),
      {
        credentials: await deps.auth.getOwnServiceCredentials(),
      },
    );
    if (!entity || entity.spec?.type !== type) {
      throw new InputError(
        'Cleanup provenance requires a matching catalog Resource',
      );
    }
    return selectResourceCreation(
      await deps.creationRequests(type),
      name,
      type,
      deps.catalogNamespace,
      entity.metadata.annotations?.['platform.io/create-request-id'],
    );
  };
}
