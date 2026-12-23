import { normalizeEntityRef } from '@internal/plugin-platform-common';
import { createHash } from 'crypto';

export interface RegistryRoot {
  name: string;
  type?: string;
  requestJson: Record<string, unknown>;
}
export interface CleanupEnvelope {
  originWorkflow: string;
  requestGroup?: string;
  legacyPayloadHash: string;
  requestJson: Record<string, unknown>;
  roots: RegistryRoot[];
  payloadHash: string;
}
const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const stable = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stable);
  if (isObject(value))
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(key => [key, stable(value[key])]),
    );
  return value;
};
const root = (payload: unknown, type?: string, index = 0): RegistryRoot => {
  if (!isObject(payload))
    throw new Error('Each DELETE root must be a JSON object');
  const childId = isObject(payload.children)
    ? payload.children.resource_id
    : undefined;
  if (
    payload.resource_id !== undefined &&
    childId !== undefined &&
    payload.resource_id !== childId
  ) {
    throw new Error('A DELETE root has conflicting resource IDs');
  }
  const id = payload.resource_id ?? childId;
  if (
    id !== undefined &&
    (typeof id !== 'string' || !id.trim() || id.length > 253)
  ) {
    throw new Error(
      'resource_id must be a nonempty string of at most 253 characters',
    );
  }
  return {
    name:
      typeof id === 'string'
        ? id
        : `${type ?? 'partial-resource'}-${index + 1}`,
    type,
    requestJson: payload,
  };
};

/** A failed provision can leave state without a CREATE workflow or catalog entity. */
export function parseCleanupState(raw: string) {
  let entry: unknown;
  try {
    entry = JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON in registry entry');
  }
  if (!isObject(entry) || !('state-json' in entry)) return undefined;
  const field = entry['state-json'];
  const state: unknown = typeof field === 'string' ? JSON.parse(field) : field;
  if (!isObject(state) || !('$' in state)) return undefined;
  const workflowTemplate = state.$;
  if (
    typeof workflowTemplate !== 'string' ||
    workflowTemplate.length > 253 ||
    !workflowTemplate
      .split('.')
      .every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  )
    throw new Error(
      'state-json.$ must name a valid Argo DELETE WorkflowTemplate',
    );
  return {
    workflowTemplate,
    state,
    payloadHash: createHash('sha256')
      .update(JSON.stringify(stable({ 'state-json': state })))
      .digest('hex'),
  };
}

/** Parse the ownership envelope; child trees are preserved, never flattened. */
export function parseCleanupEnvelope(raw: string): CleanupEnvelope | undefined {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON in registry entry');
  }
  if (!isObject(value)) throw new Error('Registry entry must be a JSON object');
  if (!('request-json' in value)) return undefined; // Explicit legacy compatibility.
  if (
    typeof value.$ !== 'string' ||
    !/^[a-z0-9][a-z0-9.-]{0,252}$/.test(value.$)
  ) {
    throw new Error('$ must contain the original Argo workflow name');
  }
  if (
    Object.keys(value).some(
      key => !['$', 'owner', 'requester', 'request-json'].includes(key),
    )
  ) {
    throw new Error(
      'Registry envelope supports only $, owner/requester, and request-json',
    );
  }
  if (
    !isObject(value['request-json']) ||
    !Object.keys(value['request-json']).length
  ) {
    throw new Error('request-json must be a nonempty JSON object');
  }
  const ownerFields = [value.owner, value.requester].filter(
    field => field !== undefined,
  );
  const groups = ownerFields.map(field => {
    if (typeof field !== 'string' || !field.trim())
      throw new Error('owner/requester must identify a catalog Group');
    const ref = normalizeEntityRef(field, 'Group');
    if (!/^group:[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9_.-]*$/.test(ref))
      throw new Error('owner/requester must identify a catalog Group');
    return ref;
  });
  if (new Set(groups).size > 1)
    throw new Error('owner and requester identify different groups');
  const requestGroup = groups[0];
  const requestJson = value['request-json'];
  const roots: RegistryRoot[] = [];
  if (
    'resource_id' in requestJson ||
    'children' in requestJson ||
    Object.values(requestJson).some(
      field => !isObject(field) && !Array.isArray(field),
    )
  ) {
    roots.push(root(requestJson));
  } else {
    for (const [type, resources] of Object.entries(requestJson)) {
      if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/.test(type))
        throw new Error('Invalid root resource type');
      const list = Array.isArray(resources) ? resources : [resources];
      if (!list.length)
        throw new Error('A resource type has an empty DELETE root list');
      list.forEach((payload, index) => roots.push(root(payload, type, index)));
    }
  }
  const names = roots.map(target => target.name);
  if (new Set(names).size !== names.length)
    throw new Error('DELETE root IDs or labels must be unique within an entry');
  const core = { $: value.$, 'request-json': requestJson };
  const legacyPayloadHash = createHash('sha256')
    .update(JSON.stringify(stable(core)))
    .digest('hex');
  const normalized = requestGroup ? { ...core, owner: requestGroup } : core;
  return {
    originWorkflow: value.$,
    requestGroup,
    legacyPayloadHash,
    requestJson,
    roots,
    payloadHash: createHash('sha256')
      .update(JSON.stringify(stable(normalized)))
      .digest('hex'),
  };
}
