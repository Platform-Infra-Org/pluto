/** Direct submission is limited by template structure, not a hardcoded name.
 * No model/MCP write tool. Unsupported forms remain native Scaffolder flows. */
import type { McpClient } from './agent';
import { createHash } from 'node:crypto';
import {
  updateDraft,
  describeFields,
  type RequestDraft,
  type DraftValues,
} from './draft';
import { validDraftRef, sensitiveField } from './draft-policy';
import { fingerprint, type DraftReview } from './review';
export type SubmissionReceipt = {
  taskId: string;
  templateRef: string;
  submittedAt: string;
};
export type SubmissionChallenge = {
  token: string;
  fingerprint: string;
  templateRevision: string;
  expiresAt: number;
  templateRef: string;
};
type Obj = Record<string, unknown>;
const rec = (v: unknown): Obj =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
const array = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const own = (o: Obj, k: string) => Object.hasOwn(o, k);
const forbidden = new Set(['constructor', 'prototype', '__proto__']);
const pathOK = (p: string) =>
  p.length <= 200 &&
  /^[a-zA-Z_][a-zA-Z0-9_-]*(\.[a-zA-Z_][a-zA-Z0-9_-]*)*$/.test(p) &&
  p.split('.').every(k => !forbidden.has(k));
export class OfficialFormRequired extends Error {
  constructor() {
    super('official_form_required');
  }
}
const native = (): never => {
  throw new OfficialFormRequired();
};
export function nestedValues(values: DraftValues): Obj {
  const result: Obj = {};
  for (const [path, v] of Object.entries(values)) {
    if (
      !pathOK(path) ||
      !['string', 'number', 'boolean'].includes(typeof v) ||
      (typeof v === 'number' && !Number.isFinite(v)) ||
      (typeof v === 'string' && v.length > 500)
    )
      throw Error('Invalid draft value');
    const parts = path.split('.');
    let target = result;
    for (const key of parts.slice(0, -1)) {
      if (!own(target, key)) target[key] = {};
      if (
        !target[key] ||
        typeof target[key] !== 'object' ||
        Array.isArray(target[key])
      )
        throw Error('Conflicting paths');
      target = target[key] as Obj;
    }
    const key = parts[parts.length - 1];
    if (own(target, key)) throw Error('Conflicting paths');
    target[key] = v;
  }
  return result;
}
export function assertSubmissionTemplate(
  entity: unknown,
  draft: RequestDraft,
): {
  kind: string;
  resourceType: string;
  emptySecrets: Record<string, string>;
} {
  const e = rec(entity),
    meta = rec(e.metadata),
    spec = rec(e.spec);
  if (
    !validDraftRef(draft.templateRef) ||
    String(e.kind).toLowerCase() !== 'template' ||
    'template:' +
      String(meta.namespace ?? 'default').toLowerCase() +
      '/' +
      String(meta.name).toLowerCase() !==
      draft.templateRef.toLowerCase()
  )
    throw Error('Template identity mismatch');
  const steps = array(spec.steps),
    step = rec(steps[0]),
    input = rec(step.input);
  if (
    steps.length !== 1 ||
    step.action !== 'platform:request:submit' ||
    step.if !== undefined ||
    step.each !== undefined ||
    !['CREATE', 'UPDATE', 'DELETE'].includes(String(input.kind ?? 'CREATE')) ||
    typeof input.resourceType !== 'string' ||
    !(input.resourceName || input.resourceNames)
  )
    native();
  // No custom executable steps, conditional schemas or advanced/native-only fields.
  const raw = spec.parameters,
    sections = Array.isArray(raw)
      ? raw
      : raw && typeof raw === 'object'
      ? [raw]
      : [];
  let fields: ReturnType<typeof describeFields>;
  try {
    fields = describeFields({ steps: sections.map(schema => ({ schema })) });
  } catch {
    return native();
  }
  const draftFields = new Map(draft.fields.map(f => [f.path, f]));
  const catalogPaths = new Set(fields.map(f => f.path));
  for (const path of Object.keys(draft.values))
    if (!catalogPaths.has(path)) native();
  const optionalSecrets = new Set<string>();
  for (const f of fields) {
    if (f.type === 'object') continue;
    const d = draftFields.get(f.path);
    if (!d || d.type !== f.type || d.uiField !== f.uiField) native();
    const present = own(draft.values, f.path),
      required = d?.required || f.required;
    if (required && !present) native();
    if (present && (!f.supported || sensitiveField(f.path, f.raw))) native();
    if (!present && f.raw.default !== undefined) native(); // don't introduce unreviewed values
    if (
      f.raw['ui:widget'] !== undefined &&
      !['textarea', 'text', 'password'].includes(String(f.raw['ui:widget']))
    )
      native();
    if (!f.supported) {
      if (required || present) native();
      if (
        f.uiField === 'PlatformSecret' ||
        f.uiField === 'Secret' ||
        sensitiveField(f.path, f.raw)
      ) {
        if (f.path.includes('.')) native();
        optionalSecrets.add(f.path);
      } else if (f.uiField !== 'PlatformFile') native();
    }
  }
  const secrets = rec(spec.secrets),
    secretSchema = rec(secrets.schema);
  if (spec.secrets !== undefined) {
    if (
      !Object.keys(secretSchema).length ||
      secretSchema.type !== 'object' ||
      array(secretSchema.required).length ||
      Object.keys(secretSchema).some(
        k =>
          ![
            'type',
            'properties',
            'required',
            'additionalProperties',
            'title',
            'description',
          ].includes(k),
      )
    )
      native();
    for (const [k, v] of Object.entries(rec(secretSchema.properties))) {
      if (
        !optionalSecrets.has(k) ||
        rec(v).type !== 'string' ||
        rec(v).default !== undefined
      )
        native();
    }
  }
  const emptySecrets: Record<string, string> = Object.create(null);
  for (const s of array(input.secrets).map(rec)) {
    if (s.source === 'generate') continue;
    if (s.source !== 'provided' || typeof s.value !== 'string') native();
    const m = /^\$\{\{\s*secrets\.([a-zA-Z_][a-zA-Z0-9_-]*)\s*\}\}$/.exec(
      String(s.value),
    );
    if (!m || !optionalSecrets.has(m[1])) native();
    // Native PlatformSecret sends an empty string for an unfilled optional field.
    // Match that behavior only when the declared secret schema accepts blank.
    const key = m![1],
      rule = rec(rec(secretSchema.properties)[key]);
    if (!pathOK(key) || key.includes('.')) native();
    const pattern = rule.pattern;
    const supported = Object.keys(rule).every(k =>
      [
        'type',
        'title',
        'description',
        'pattern',
        'minLength',
        'maxLength',
        'enum',
        'const',
      ].includes(k),
    );
    if (!supported) native();
    if (rule.minLength !== undefined && rule.minLength !== 0) native();
    if (
      rule.maxLength !== undefined &&
      (typeof rule.maxLength !== 'number' || rule.maxLength < 0)
    )
      native();
    if (
      rule.enum !== undefined &&
      (!Array.isArray(rule.enum) || !rule.enum.includes(''))
    )
      native();
    if (rule.const !== undefined && rule.const !== '') native();
    if (pattern !== undefined) {
      if (typeof pattern !== 'string' || pattern.length > 256) native();
      try {
        if (!new RegExp(String(pattern)).test('')) native();
      } catch {
        return native();
      }
    }
    emptySecrets[key] = '';
  }
  // Only empty, schema-approved optional secret placeholders; never secret values.
  return {
    kind: String(input.kind ?? 'CREATE'),
    resourceType: String(input.resourceType),
    emptySecrets,
  };
}
export function templateRevision(entity: unknown): string {
  const e = rec(entity);
  return createHash('sha256')
    .update(JSON.stringify([rec(e.metadata).uid ?? null, e.spec ?? null]))
    .digest('hex');
}
export async function validateSubmissionDraft(
  mcp: McpClient,
  current: RequestDraft | undefined,
  review: DraftReview | undefined,
) {
  if (
    !current ||
    !validDraftRef(current.templateRef) ||
    !review ||
    fingerprint(current) !== review.fingerprint
  )
    throw Error('The user must review this exact draft first');
  const draft = await updateDraft({
    mcp,
    current,
    templateRef: current.templateRef,
  });
  if (!draft.readyForReview || fingerprint(draft) !== review.fingerprint)
    throw Error('Draft is not valid or current');
  return { draft, values: nestedValues(draft.values) };
}
export async function createScaffolderTask({
  baseUrl,
  token,
  templateRef,
  values,
  emptySecrets = {},
  fetchImpl = fetch,
}: {
  baseUrl: string;
  token: string;
  templateRef: string;
  values: Obj;
  emptySecrets?: Record<string, string>;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  if (!token || !validDraftRef(templateRef))
    throw Error('Invalid Scaffolder identity or template');
  if (
    Object.entries(emptySecrets).some(
      ([key, v]) => !pathOK(key) || key.includes('.') || v !== '',
    )
  )
    throw Error('Nonempty or invalid secret placeholder');
  const url = new URL(baseUrl.replace(/\/$/, '') + '/v2/tasks');
  if (
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
  )
    throw Error('Scaffolder requires HTTPS outside localhost');
  const response = await fetchImpl(url, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: 'Bearer ' + token,
    },
    body: JSON.stringify({ templateRef, values, secrets: emptySecrets }),
    signal: AbortSignal.timeout(30000),
  });
  if (response.status !== 201)
    throw Error('Scaffolder submission HTTP ' + response.status);
  const data = rec(await response.json()),
    id = data.id;
  if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(id))
    throw Error('Invalid task ID');
  return id;
}

/** Only read status for a previously issued receipt. No logs or arbitrary IDs. */
export async function readScaffolderTaskStatus({
  baseUrl,
  token,
  taskId,
  fetchImpl = fetch,
}: {
  baseUrl: string;
  token: string;
  taskId: string;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  if (!token || !/^[a-zA-Z0-9-]{8,100}$/.test(taskId))
    throw Error('Invalid task identity');
  const url = new URL(
    baseUrl.replace(/\/$/, '') + '/v2/tasks/' + encodeURIComponent(taskId),
  );
  if (
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
  )
    throw Error('Scaffolder requires HTTPS outside localhost');
  const response = await fetchImpl(url, {
    method: 'GET',
    redirect: 'error',
    headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw Error('Scaffolder task status HTTP ' + response.status);
  const data = rec(await response.json()),
    status = data.status;
  return typeof status === 'string' &&
    ['open', 'processing', 'completed', 'failed', 'cancelled'].includes(status)
    ? status
    : 'unknown';
}
