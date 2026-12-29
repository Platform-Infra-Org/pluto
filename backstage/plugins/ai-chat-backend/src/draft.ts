/**
 * A request draft: every field of the template with its state. A user's
 * mistake (a bad or missing value) is a field state, never a throw; only real
 * faults throw: the template isn't visible, its schema is invalid, or a path
 * the template doesn't declare. The model proposes values; the handlers judge.
 */
import { draftRefAllowed, sensitiveField } from './draft-policy';
import {
  assertPath,
  describeTemplate,
  MAX_DEPTH,
  MAX_FIELDS,
} from './fields/form';
import { type FieldContext, handlerFor } from './fields/handlers';
import { hiddenHandler } from './fields/standard';
import { reason } from './fields/reasons';
import type {
  DraftValue,
  DraftValues,
  FieldKind,
  FieldSpec,
  FieldState,
  Language,
  TemplateForm,
} from './fields/types';
import type { BackstageClient } from './tools/backstageClient';

export type { DraftValue, DraftValues };
export type DraftFieldView = {
  path: string;
  page: number;
  title: string;
  kind: FieldKind;
  state: FieldState;
  value?: DraftValue;
  reason?: string;
  dependsOn: string[];
  waitingFor?: string[];
};
export type OpenField = Pick<
  DraftFieldView,
  'path' | 'title' | 'state' | 'reason'
>;
export type RequestDraft = {
  templateRef: string;
  title: string;
  values: DraftValues;
  pages: { index: number; title: string; filled: number; total: number }[];
  fields: DraftFieldView[];
  readyForReview: boolean;
  needsBrowserSubmit: boolean;
  firstIncompletePage: number | null;
  notes: string[];
  checkedAt: string;
  /** The form's list for more of the same, so the chat can fill each item. */
  repeat?: {
    path: string;
    keys: string[];
    item?: string;
    /** Per item, its fields still empty or not one of the allowed values. */
    open?: string[][];
  };
  /**
   * Lists whose items have fields of their own ("Machines"), and what is still
   * open inside them at any depth, by indexed path (`machines[0].disks[1].size`).
   */
  lists?: {
    path: string;
    item?: string;
    /** What an item's fields are called, for the assistant. */
    fields?: string[];
    open: OpenField[];
  }[];
};

/** What a secret or file entered in the embedded form is stored as. */
export const SECRET_ENTERED = '__secret_entered__';
const MAX_VALUE_BYTES = 16 * 1024;
// ponytail: a schema whose defaults keep toggling its own branches stops here.
const MAX_SETTLE_ROUNDS = 8;
/** Items with any of these can't be asked with the main form's own controls. */
const CONDITIONAL = [
  'dependencies',
  'dependentSchemas',
  'dependentRequired',
  'if',
  'allOf',
  'oneOf',
  'anyOf',
];
const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const has = (o: object, k: string) =>
  Object.prototype.hasOwnProperty.call(o, k);
const isHidden = (kind: FieldKind) => kind === 'secret' || kind === 'file';

function isDraftValue(v: unknown, depth = 0): v is DraftValue {
  if (typeof v === 'string' || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (depth >= MAX_DEPTH || !v || typeof v !== 'object') return false;
  if (Array.isArray(v)) return v.every(x => isDraftValue(x, depth + 1));
  return Object.entries(v).every(
    ([k, x]) => !DANGEROUS_KEYS.has(k) && isDraftValue(x, depth + 1),
  );
}

const safePath = (path: string) => {
  try {
    assertPath(path);
    return true;
  } catch {
    return false;
  }
};

/** The template ref and values of a stored draft of any shape, old or new. */
export function upgradeStoredDraft(
  raw: unknown,
): { templateRef: string; values: DraftValues } | undefined {
  if (!isObject(raw) || !draftRefAllowed(raw.templateRef)) return undefined;
  const values: DraftValues = {};
  for (const [path, v] of Object.entries(
    isObject(raw.values) ? raw.values : {},
  ))
    if (safePath(path) && isDraftValue(v)) values[path] = v;
  return { templateRef: raw.templateRef, values };
}

export async function readTemplateSchema(
  client: BackstageClient,
  templateRef: string,
) {
  let schema: Json;
  try {
    schema = await client.getTemplateSchema(templateRef);
  } catch (e) {
    const message = e instanceof Error ? `${e.name} ${e.message}` : '';
    if (/NotAllowed|not available|returned (401|403)|HTTP 404/.test(message))
      throw new Error('Template unavailable for the current user');
    throw e;
  }
  if (schema.templateRef !== templateRef)
    throw new Error('Backstage returned a different template');
  return schema;
}

/**
 * A list field whose items repeat this form's own top-level fields, such as
 * "Additional machines": more of the same thing in one request.
 */
/** The item properties of a list field, wherever its page is. */
function itemProps(schema: Json, path: string): Json {
  for (const s of Array.isArray(schema.steps) ? schema.steps : []) {
    const p =
      isObject(s) && isObject(s.schema) && isObject(s.schema.properties)
        ? s.schema.properties[path]
        : undefined;
    if (isObject(p) && isObject(p.items) && isObject(p.items.properties))
      return p.items.properties;
  }
  return {};
}
const flatItems = (list: unknown) => {
  const items = isObject(list) && isObject(list.items) ? list.items : {};
  return (
    !CONDITIONAL.some(k => has(items, k)) &&
    Object.values(isObject(items.properties) ? items.properties : {}).every(
      f => !isObject(f) || !(isObject(f.properties) || isObject(f.items)),
    )
  );
};
export function repeatList(
  schema: Json,
): { path: string; keys: string[]; item?: string } | undefined {
  const steps = Array.isArray(schema.steps) ? schema.steps : [];
  const props = steps.flatMap(s =>
    isObject(s) && isObject(s.schema) && isObject(s.schema.properties)
      ? Object.entries(s.schema.properties)
      : [],
  );
  const top = new Set(props.map(([k]) => k));
  for (const [path, p] of props) {
    const items =
      isObject(p) &&
      p.type === 'array' &&
      isObject(p.items) &&
      isObject(p.items.properties)
        ? Object.keys(p.items.properties)
        : [];
    if (items.length && items.every(k => top.has(k)) && flatItems(p)) {
      const item = isObject(p) && isObject(p.items) ? p.items.title : undefined;
      return {
        path,
        keys: items,
        ...(typeof item === 'string' ? { item } : {}),
      };
    }
  }
  return undefined;
}

/** The schema of one item, for a list of objects the standard form renders. */
export const itemSchema = (spec: FieldSpec): Json | undefined =>
  spec.uiField && spec.uiField !== 'PlatformDropHidden'
    ? undefined
    : spec.declarations
        .filter(d => d.type === 'array')
        .map(d => d.items)
        .find((i): i is Json => isObject(i) && isObject(i.properties));

type Step = string | number;
const getAt = (o: unknown, at: Step[]): unknown =>
  at.reduce<unknown>(
    (v, k) =>
      isObject(v) || Array.isArray(v) ? (v as Json)[k as string] : undefined,
    o,
  );
/** Sets one place inside a value the caller owns; undefined removes it. */
function setAt(o: Json | unknown[], at: Step[], value: unknown) {
  let into = o as Json;
  for (const [i, k] of at.slice(0, -1).entries()) {
    if (!into[k] || typeof into[k] !== 'object') {
      if (value === undefined) return;
      into[k] = typeof at[i + 1] === 'number' ? [] : {};
    }
    into = into[k] as Json;
  }
  const last = at[at.length - 1];
  if (value !== undefined) into[last] = value;
  else if (Array.isArray(into)) into.splice(Number(last), 1);
  else delete into[last];
}

/** `machines[1].disks[0].size` as steps; undefined for a path with no index. */
function indexed(path: string): Step[] | undefined {
  if (!/^[^[\]]+\[\d+\]/.test(path)) return undefined;
  if (!/^[\w.-]+(?:\[\d{1,3}\](?:\.[\w.-]+)?)+$/.test(path))
    throw new Error('Invalid field path');
  const [root] = path.split('[', 1);
  const rest = path.slice(root.length).match(/\[\d+\]|[\w-]+/g) ?? [];
  assertPath(root);
  return [
    root,
    ...rest.map(k => {
      if (k.startsWith('[')) return Number(k.slice(1, -1));
      assertPath(k);
      return k;
    }),
  ];
}

const isItems = (v: unknown): v is Json[] =>
  Array.isArray(v) && v.length > 0 && v.every(isObject);
/** What the chat sent over what is there, so a value it left out is kept. */
function merged(old: unknown, sent: unknown, path: string): unknown {
  if (isItems(old) && Array.isArray(sent) && sent.every(isObject)) {
    if (sent.length < old.length)
      throw new Error(
        `list_would_shrink: ${path} has ${old.length} items. Set one value with ${path}[<index from 0>].<field>; remove an item with clearFields ["${path}[<index>]"].`,
      );
    return sent.map((v, i) => merged(old[i], v, `${path}[${i}]`));
  }
  if (!isObject(old) || !isObject(sent)) return sent;
  return {
    ...old,
    ...Object.fromEntries(
      Object.entries(sent).map(([k, v]) => [
        k,
        merged(old[k], v, `${path}.${k}`),
      ]),
    ),
  };
}

/**
 * The model's edit with every list of objects written whole: an indexed path
 * (`machines[1].cpu`) changes that one place, and a list sent whole keeps what
 * its items had. Indexes count from 0; the one after the last adds an item.
 */
export function wholeLists(
  values: Json,
  clearFields: string[],
  current: DraftValues,
  schema: Json,
): { values: Json; clearFields: string[] } {
  const declared = new Set(
    describeTemplate('', schema, current).fields.map(f => f.path),
  );
  // The list for more of the same: its length is Pluto's (count, addOne).
  const repeat = repeatList(schema)?.path;
  const out: Json = {};
  for (const [path, v] of Object.entries(values))
    if (!indexed(path))
      out[path] = path === repeat ? v : merged(current[path], v, path);
  const list = (at: Step[]) => {
    const root = at[0] as string;
    if (!declared.has(root)) throw new Error(`Undeclared form field: ${root}`);
    // Copied once: the draft as it is stays as it is.
    out[root] = structuredClone(out[root] ?? current[root] ?? []);
    at.forEach((k, i) => {
      if (typeof k !== 'number') return;
      const items = getAt(out, at.slice(0, i)) ?? [];
      if (!Array.isArray(items) || k > items.length)
        throw new Error(
          `no_such_item: ${at.slice(0, i).join('.')} has ${
            Array.isArray(items) ? items.length : 0
          } items, counted from 0`,
        );
    });
  };
  for (const [path, v] of Object.entries(values)) {
    const at = indexed(path);
    if (!at) continue;
    list(at);
    setAt(out, at, merged(getAt(out, at), v, path));
  }
  const removed = clearFields.flatMap(path => {
    const at = typeof path === 'string' ? indexed(path) : undefined;
    return at ? [at] : [];
  });
  // From the end, so an earlier removal does not move a later one.
  removed.sort((a, b) => {
    const i = a.findIndex((k, n) => k !== b[n]);
    const [x, y] = [a[i], b[i]];
    return typeof x === 'number' && typeof y === 'number' ? y - x : 0;
  });
  for (const at of removed) {
    list(at);
    setAt(out, at, undefined);
  }
  return {
    values: out,
    clearFields: clearFields.filter(p => typeof p !== 'string' || !indexed(p)),
  };
}

/**
 * Input keyed by dotted path or nested as the form holds it, keyed by declared
 * field. An undeclared key throws, or is dropped when it comes from the form.
 */
function byField(
  input: Json,
  declared: Map<string, FieldSpec>,
  fromForm: boolean,
): Map<string, unknown> {
  const out = new Map<string, unknown>();
  const walk = (o: Json, prefix: string, depth: number) => {
    for (const [key, value] of Object.entries(o)) {
      const path = prefix + key;
      assertPath(path);
      if (declared.has(path)) out.set(path, value);
      else if (isObject(value) && depth < MAX_DEPTH)
        walk(value, `${path}.`, depth + 1);
      // ponytail: the form's own leftovers (other branches, RJSF extras) are dropped silently.
      else if (!fromForm) throw new Error(`Undeclared form field: ${path}`);
    }
  };
  walk(input, '', 0);
  return out;
}

const firstDefault = (spec: FieldSpec) =>
  spec.declarations.map(d => d.default).find(d => isDraftValue(d));

/** Only `type: string` (or none) and labels: nothing to choose or check here. */
const TRIVIAL = new Set(['type', 'title', 'description', 'default']);
const unfillable = (spec: FieldSpec, kind: FieldKind) =>
  spec.uiField === '__unevaluable__' ||
  (kind === 'unknown' &&
    spec.declarations.every(
      d =>
        [undefined, 'string', 'object', 'array'].includes(d.type as string) &&
        Object.keys(d).every(k => TRIVIAL.has(k) || k.startsWith('ui:')),
    ));

/** Secrets, files and controls the chat can't drive. */
export const needsForm = (spec: FieldSpec, kind: FieldKind) =>
  isHidden(kind) || unfillable(spec, kind);

/** A sensitive field is named by its path: its title may quote the value. */
export const shownTitle = (spec: FieldSpec) =>
  spec.declarations.some(d => sensitiveField(spec.path, d))
    ? spec.path.slice(spec.path.lastIndexOf('.') + 1)
    : spec.title;

const isOpen = (f: Pick<DraftFieldView, 'state'>) =>
  f.state !== 'filled' && f.state !== 'optional';

async function view(
  spec: FieldSpec,
  ctx: FieldContext,
  quotaEnabled: boolean,
  refused?: string,
): Promise<DraftFieldView> {
  const { language: lang, values } = ctx;
  const handler = handlerFor(spec, { quotaEnabled });
  const kind = handler.kind(spec);
  const present = has(values, spec.path);
  const base = {
    path: spec.path,
    page: spec.page,
    title: shownTitle(spec),
    kind,
    dependsOn: spec.dependsOn,
    ...(present ? { value: values[spec.path] } : {}),
  };
  const as = (state: FieldState, extra: Partial<DraftFieldView> = {}) => ({
    ...base,
    state,
    ...extra,
  });
  const waiting = (waitingFor: string[]) =>
    as('waiting', {
      waitingFor,
      reason: reason(lang, 'waiting', waitingFor.join(', ')),
    });

  if (refused) return as('invalid', { reason: refused });
  const unset = spec.dependsOn.filter(d => !has(values, d) || values[d] === '');
  if (unset.length && (present || spec.required)) return waiting(unset);
  if (!present) {
    if (!spec.required) return as('optional');
    if (needsForm(spec, kind))
      return as('needs-form', { reason: reason(lang, 'useForm') });
    // ponytail: only these say why they can't be chosen; probing every
    // catalog picker would page through the catalog on each edit.
    if (spec.uiField === 'MyGroupsPicker' || spec.uiField === 'DynamicSelect') {
      const result = await handler.choices!(spec, ctx).catch(() => undefined);
      if (result?.status === 'waiting') return waiting(result.waitingFor);
      if (result?.status === 'unavailable')
        return as('missing', { reason: result.reason });
      if (
        result?.status === 'ok' &&
        !result.choices.length &&
        spec.uiField === 'MyGroupsPicker'
      )
        return as('missing', { reason: reason(lang, 'noGroups') });
    }
    return as('missing');
  }
  // Only the marker is ever stored for these; the form checks the real thing.
  if (isHidden(kind)) return as('filled');
  const problem = await handler
    .validate(spec, values[spec.path], ctx)
    .catch(() => reason(lang, 'unavailable'));
  return problem ? as('invalid', { reason: problem }) : as('filled');
}

/** Kinds whose values come from a list the chat model sees by label. */
const NAMEABLE = new Set<FieldKind>([
  'choice',
  'multi-choice',
  'entity',
  'entities',
]);

/**
 * A chat value given by its label or ref name, as the one choice it names. No
 * match or several: left as given, for validation to refuse.
 */
async function byName(
  spec: FieldSpec,
  value: DraftValue,
  ctx: FieldContext,
  quotaEnabled: boolean,
): Promise<DraftValue> {
  const handler = handlerFor(spec, { quotaEnabled });
  if (!NAMEABLE.has(handler.kind(spec)) || !handler.choices) return value;
  const result = await handler.choices(spec, ctx).catch(() => undefined);
  // ponytail: a cut list can't prove a name is unique; search here if 200+ bites.
  if (result?.status !== 'ok' || result.truncated) return value;
  const one = (v: DraftValue): DraftValue => {
    if (typeof v !== 'string' || result.choices.some(c => c.value === v))
      return v;
    const name = v.trim().toLocaleLowerCase();
    const named = result.choices.filter(
      c =>
        c.label.toLocaleLowerCase() === name ||
        (typeof c.value === 'string' &&
          /^[^:/]+:[^/]+\/(.+)$/.exec(c.value)?.[1].toLocaleLowerCase() ===
            name),
    );
    return named.length === 1 ? named[0].value : v;
  };
  return Array.isArray(value) ? value.map(one) : one(value);
}

/** Stands for the item among the main form's fields, so both can be named. */
const ITEM = 'item_';
const withItem = (schema: Json, items: Json): Json => ({
  ...schema,
  steps: [
    { schema: { required: [ITEM], properties: { [ITEM]: items } } },
    ...(schema.steps as unknown[]),
  ],
});

/** Every field of a list's items, those of lists inside it included, as the assistant is to name them. */
function itemFields(
  schema: Json,
  items: Json,
  values: DraftValues,
  depth = 0,
): string[] {
  if (depth > MAX_DEPTH) return [];
  return describeTemplate('', withItem(schema, items), values)
    .fields.filter(f => f.path.startsWith(`${ITEM}.`))
    .flatMap(f => {
      const name = f.path.slice(ITEM.length + 1);
      const inner = itemSchema(f);
      if (inner)
        return itemFields(schema, inner, values, depth + 1).map(
          n => `${name}[<index>].${n}`,
        );
      const type = f.declarations.map(d => d.type).find(Boolean);
      const choices = f.declarations
        .map(d => d.enum)
        .find((e): e is unknown[] => Array.isArray(e));
      return `${name} (${f.title}${type === 'array' ? ', a list' : ''}${
        choices ? `: ${choices.slice(0, 20).join(' | ')}` : ''
      })`;
    })
    .slice(0, 60);
}

/**
 * Every item of a list, at any depth, brought to what the real form would hold
 * (defaults in, switched-off branches out) and judged field by field like the
 * main form. `from` is set for a chat edit: the list before it.
 */
async function settleItems(
  schema: Json,
  list: { path: string; items: Json; value: unknown[] },
  ctx: FieldContext,
  quotaEnabled: boolean,
  notes: string[],
  from?: unknown,
  depth = 0,
): Promise<{ value: DraftValue[]; views: DraftFieldView[] }> {
  if (depth > MAX_DEPTH)
    throw new Error('Form is too complex for draft preview');
  const lang = ctx.language;
  const one = withItem(schema, list.items);
  const views: DraftFieldView[] = [];
  const value: DraftValue[] = [];
  for (const [i, raw] of list.value.entries()) {
    const at = `${list.path}[${i}]`;
    if (!isObject(raw)) {
      value.push(raw as DraftValue); // the list's own check refuses it
      continue;
    }
    let item = structuredClone(raw);
    const described = (values: DraftValues) =>
      describeTemplate('', one, values).fields.filter(f =>
        f.path.startsWith(`${ITEM}.`),
      );
    const declared = new Map(described(ctx.values).map(f => [f.path, f]));
    const extra = !!list.items.additionalProperties;
    const own = (strict: boolean) =>
      byField({ [ITEM]: item }, declared, !strict);
    if (!extra) {
      // A key the template does not have: the chat hears of it, else it goes.
      let known;
      try {
        known = own(!!from);
      } catch (e) {
        const [, key] =
          /^Undeclared form field: item_\.(.+)$/.exec(
            e instanceof Error ? e.message : '',
          ) ?? [];
        if (!key) throw e;
        throw new Error(
          `no_such_item_field: ${at}.${key}. The fields of ${
            list.path
          }[<index>] are: ${itemFields(schema, list.items, ctx.values).join(
            ', ',
          )}`,
        );
      }
      item = {};
      for (const [p, v] of known)
        if (v !== undefined && v !== null)
          setAt(item, p.split('.').slice(1), v);
    }
    const read = () => {
      const values: DraftValues = { ...ctx.values };
      for (const [p, v] of own(false)) if (isDraftValue(v)) values[p] = v;
      return { fields: described(values), values };
    };
    const place = (f: FieldSpec) => f.path.split('.').slice(1);
    let now = read();
    for (let round = 0; round < MAX_SETTLE_ROUNDS; round++) {
      let moved = false;
      for (const f of now.fields) {
        if (!f.active || has(now.values, f.path)) continue;
        const preset = firstDefault(f);
        if (preset === undefined) continue;
        setAt(item, place(f), structuredClone(preset));
        moved = true;
      }
      // Only once the defaults are in: one of them may switch a branch on.
      if (!moved)
        for (const f of now.fields)
          if (!f.active && has(now.values, f.path)) {
            setAt(item, place(f), undefined);
            notes.push(reason(lang, 'inactive', `${at}.${place(f).join('.')}`));
            moved = true;
          }
      if (!moved) break;
      now = read();
    }
    for (const f of now.fields.filter(x => x.active)) {
      const sub = place(f);
      const path = `${at}.${sub.join('.')}`;
      const kind = handlerFor(f, { quotaEnabled }).kind(f);
      let v = now.values[f.path];
      let refused: string | undefined;
      if (from && v !== undefined) {
        const had = (Array.isArray(from) ? from : []).some(
          o => JSON.stringify(getAt(o, sub)) === JSON.stringify(v),
        );
        if (!had && unfillable(f, kind)) {
          // Its own control decides what is valid, as for a main field.
          v = undefined as unknown as DraftValue;
          delete now.values[f.path];
          refused = reason(lang, 'useForm');
        } else
          v = await byName(f, v, { ...ctx, values: now.values }, quotaEnabled);
        if (v !== undefined) now.values[f.path] = v;
        setAt(item, sub, v);
      }
      const inner = itemSchema(f);
      let nested: DraftFieldView[] = [];
      if (inner && Array.isArray(v)) {
        const settled = await settleItems(
          schema,
          { path, items: inner, value: v },
          ctx,
          quotaEnabled,
          notes,
          from && (getAt(from, [i, ...sub]) ?? []),
          depth + 1,
        );
        nested = settled.views;
        now.values[f.path] = settled.value;
        setAt(item, sub, settled.value);
      }
      const seen = await view(
        f,
        { ...ctx, values: now.values },
        quotaEnabled,
        refused,
      );
      // What is open inside says it better than the list around it.
      if (!nested.some(isOpen))
        views.push({
          ...seen,
          path,
          ...(seen.reason
            ? { reason: seen.reason.split(`${ITEM}.`).join('') }
            : {}),
        });
      views.push(...nested);
    }
    value.push(item as DraftValue);
  }
  return { value, views };
}

/** Who drafts: the user's own client and field context. */
export type DraftAccess = {
  client: BackstageClient;
  ctx: FieldContext;
  /** `platform.quota.enabled`; off, QuotaLimits has no handler. */
  quotaEnabled?: boolean;
};

export async function updateDraft({
  client,
  ctx,
  current,
  templateRef,
  values = {},
  clearFields = [],
  fromForm = false,
  fromControl = false,
  quotaEnabled = false,
}: DraftAccess & {
  current?: RequestDraft;
  templateRef: string;
  values?: Record<string, unknown>;
  clearFields?: string[];
  /** The embedded form's whole data: replaces the values, masks become markers. */
  fromForm?: boolean;
  /** Typed into the field's real control, shown in the chat: not a guess. */
  fromControl?: boolean;
}): Promise<RequestDraft> {
  if (!draftRefAllowed(templateRef))
    throw new Error('Template is not enabled for chat drafting');
  if (
    !isObject(values) ||
    Object.keys(values).length > MAX_FIELDS ||
    !Array.isArray(clearFields) ||
    clearFields.length > MAX_FIELDS
  )
    throw new Error('Invalid draft edit');
  const lang = ctx.language;
  const schema = await readTemplateSchema(client, templateRef);
  const stored = upgradeStoredDraft(current);
  const before = stored?.templateRef === templateRef ? stored.values : {};
  const describe = (v: DraftValues): TemplateForm =>
    describeTemplate(templateRef, schema, v);

  let form = describe(before);
  const specs = new Map(form.fields.map(f => [f.path, f]));
  const kindOf = (path: string) =>
    handlerFor(specs.get(path)!, { quotaEnabled }).kind(specs.get(path)!);
  const notes: string[] = [];
  const next: DraftValues = {};
  for (const [path, v] of Object.entries(before)) {
    if (specs.has(path)) next[path] = v;
    else notes.push(reason(lang, 'removed', path));
  }

  const input = byField(values, specs, fromForm);
  for (const path of clearFields) {
    if (typeof path !== 'string') throw new Error('Invalid field name');
    assertPath(path);
    if (!specs.has(path)) throw new Error(`Undeclared form field: ${path}`);
  }
  const cleared = new Set<string>(clearFields);
  if (fromForm)
    for (const path of Object.keys(next))
      if (!input.has(path)) cleared.add(path);
  const refused = new Map<string, string>();
  for (const [path, value] of input) {
    if (value === null || value === undefined) cleared.add(path);
    else if (isHidden(kindOf(path))) {
      // Never stored: only the form's secret mask, or the marker the form
      // puts in place of a file, counts. A file's content never comes here.
      const entered =
        fromForm &&
        typeof value === 'string' &&
        (value === SECRET_ENTERED ||
          (kindOf(path) === 'secret' && /^\*+$/.test(value)));
      if (entered) next[path] = SECRET_ENTERED;
      else {
        cleared.add(path);
        if (!fromForm) refused.set(path, reason(lang, 'useForm'));
      }
    } else if (
      !fromForm &&
      !fromControl &&
      unfillable(specs.get(path)!, kindOf(path))
    ) {
      // Its own control decides what a valid value is; the chat would guess.
      cleared.add(path);
      refused.set(path, reason(lang, 'useForm'));
    } else if (!isDraftValue(value)) {
      cleared.add(path);
      refused.set(path, reason(lang, 'invalid'));
    } else if (Buffer.byteLength(JSON.stringify(value)) > MAX_VALUE_BYTES) {
      cleared.add(path);
      refused.set(path, reason(lang, 'tooLarge'));
    } else next[path] = value;
  }
  for (const path of cleared) delete next[path];

  // The form sends real values; the chat may name one. In field order, so a
  // parent is resolved before its dependants' choices are read.
  if (!fromForm && !fromControl)
    for (const f of form.fields)
      if (input.has(f.path) && has(next, f.path))
        next[f.path] = await byName(
          f,
          next[f.path],
          { ...ctx, values: next },
          quotaEnabled,
        );

  // A changed parent invalidates its dependants unless they changed with it.
  const changed = new Set([
    ...[...input.keys()].filter(
      p => JSON.stringify(before[p]) !== JSON.stringify(next[p]),
    ),
    ...cleared,
  ]);
  let modified: boolean;
  do {
    modified = false;
    for (const f of form.fields) {
      if (!f.dependsOn.length || !has(next, f.path) || changed.has(f.path))
        continue;
      if (f.dependsOn.some(dep => changed.has(dep))) {
        delete next[f.path];
        changed.add(f.path);
        modified = true;
      }
    }
  } while (modified);

  // Defaults pre-fill as in the real form, and can switch branches on or off;
  // a field whose branch is off loses its value. Repeat until nothing moves.
  const settle = () => {
    let moved = false;
    for (const f of form.fields) {
      if (!f.active || has(next, f.path) || cleared.has(f.path)) continue;
      const value = firstDefault(f);
      if (value === undefined || isHidden(kindOf(f.path))) continue;
      next[f.path] = value;
      moved = true;
    }
    if (moved) return true;
    // Only once the defaults are in: one of them may switch a branch on.
    for (const f of form.fields)
      if (!f.active && has(next, f.path)) {
        delete next[f.path];
        notes.push(reason(lang, 'inactive', f.path));
        moved = true;
      }
    return moved;
  };
  form = describe(next);
  for (let i = 0; i < MAX_SETTLE_ROUNDS && settle(); i++) form = describe(next);
  if (sweepHidden(next, form, fromForm, refused, lang)) form = describe(next);

  // A required field with one possible choice is taken, as a person would,
  // and the next one comes up; a parent picked this way can unlock another.
  // Only cheap lookups (shortcut: the same pickers the missing view probes).
  for (let round = 0; round < MAX_SETTLE_ROUNDS; round++) {
    let picked = false;
    for (const f of form.fields) {
      if (!f.active || !f.required || has(next, f.path) || cleared.has(f.path))
        continue;
      if (f.dependsOn.some(dep => !has(next, dep) || next[dep] === ''))
        continue;
      const handler = handlerFor(f, { quotaEnabled });
      const kind = handler.kind(f);
      if (
        !handler.choices ||
        !['choice', 'entity'].includes(kind) ||
        (f.uiField &&
          f.uiField !== 'MyGroupsPicker' &&
          f.uiField !== 'DynamicSelect')
      )
        continue;
      const result = await handler
        .choices(f, { ...ctx, values: next })
        .catch(() => undefined);
      if (
        result?.status === 'ok' &&
        !result.truncated &&
        result.choices.length === 1
      ) {
        next[f.path] = result.choices[0].value;
        notes.push(
          reason(
            lang,
            'onlyChoice',
            `${shownTitle(f)}|${result.choices[0].label}`,
          ),
        );
        picked = true;
      }
    }
    if (!picked) break;
    form = describe(next);
  }

  const listed = repeatList(schema);
  const repeat = listed && {
    ...listed,
    open: (Array.isArray(next[listed.path])
      ? (next[listed.path] as unknown[])
      : []
    ).map(it => {
      const item = isObject(it) ? it : {};
      const props = itemProps(schema, listed.path);
      return listed.keys.filter(k => {
        const v = item[k];
        const allowed =
          isObject(props[k]) && Array.isArray(props[k].enum)
            ? props[k].enum
            : undefined;
        return (
          v === undefined ||
          v === '' ||
          (allowed !== undefined && !allowed.includes(v))
        );
      });
    }),
  };
  // Before the fields are judged: a list is judged as it is stored.
  const lists: NonNullable<RequestDraft['lists']> = [];
  const inside = new Map<string, DraftFieldView[]>();
  for (const f of form.fields) {
    const items = itemSchema(f);
    if (
      !f.active ||
      !items ||
      f.path === repeat?.path ||
      isHidden(kindOf(f.path))
    )
      continue;
    const given = next[f.path];
    const settled = Array.isArray(given)
      ? await settleItems(
          schema,
          { path: f.path, items, value: given },
          { ...ctx, values: next },
          quotaEnabled,
          notes,
          fromForm || fromControl || !input.has(f.path)
            ? undefined
            : before[f.path] ?? [],
        ).catch(e => {
          // Too large or odd to split up: its own schema still checks it.
          if (
            /too (?:complex|many)|schema/.test(String(e)) &&
            !/no_such_item_field/.test(String(e))
          )
            return undefined;
          throw e;
        })
      : undefined;
    if (settled) next[f.path] = settled.value;
    const views = settled?.views ?? [];
    inside.set(f.path, views);
    lists.push({
      path: f.path,
      ...(typeof items.title === 'string' ? { item: items.title } : {}),
      fields: itemFields(schema, items, next),
      open: views.filter(isOpen).map(({ path, title, state, reason: why }) => ({
        path,
        title,
        state,
        ...(why ? { reason: why } : {}),
      })),
    });
  }
  const fieldCtx = { ...ctx, values: next };
  const fields = await Promise.all(
    form.fields
      .filter(f => f.active)
      .map(f => view(f, fieldCtx, quotaEnabled, refused.get(f.path))),
  );
  // The list's own check knows no live choices; its items' checks do.
  for (const { path, item, open } of lists) {
    const list = fields.find(f => f.path === path)!;
    if (!open.length) continue;
    const [first] = open;
    const label = `${item ?? list.title} ${
      Number(/\[(\d+)\]/.exec(first.path)![1]) + 1
    }`;
    list.state = 'invalid';
    list.reason =
      first.state === 'missing'
        ? reason(lang, 'itemNeeds', `${label}|${first.title}`)
        : `${label}, ${first.title}: ${
            first.reason ?? reason(lang, 'invalid')
          }`;
  }
  const incomplete = fields.filter(isOpen).map(f => f.page);
  return {
    templateRef,
    title: form.title,
    values: next,
    pages: form.pages.map(({ index, title }) => {
      const counted = fields
        .filter(f => f.page === index)
        // A list counts as itself and every required field in its items.
        .flatMap(f => [f, ...(inside.get(f.path) ?? [])])
        .filter(f => f.state !== 'optional');
      return {
        index,
        title,
        filled: counted.filter(f => f.state === 'filled').length,
        total: counted.length,
      };
    }),
    fields,
    readyForReview: !fields.some(isOpen),
    needsBrowserSubmit: fields.some(f => isHidden(f.kind)),
    firstIncompletePage: incomplete.length ? Math.min(...incomplete) : null,
    notes: [...new Set(notes)],
    checkedAt: new Date().toISOString(),
    ...(repeat ? { repeat } : {}),
    ...(lists.length ? { lists } : {}),
  };
}

/** A nested value without any key whose dotted path names a secret. */
function withoutSensitive(value: unknown, path: string, depth = 0): unknown {
  if (depth > MAX_DEPTH) return undefined;
  if (Array.isArray(value))
    return value.map(v => withoutSensitive(v, path, depth + 1));
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !sensitiveField(`${path}.${key}`, {}))
      .map(([key, v]) => [
        key,
        withoutSensitive(v, `${path}.${key}`, depth + 1),
      ]),
  );
}

/**
 * The last word on secrets, after branches settle: a value at a path that any
 * declaration hides (whatever branch the request switched on) keeps only the
 * marker, and no value keeps a key whose path names a secret. True if
 * anything changed.
 */
function sweepHidden(
  next: DraftValues,
  form: TemplateForm,
  fromForm: boolean,
  refused: Map<string, string>,
  lang: Language,
): boolean {
  const specs = new Map(form.fields.map(f => [f.path, f]));
  let changed = false;
  for (const [path, value] of Object.entries(next)) {
    const spec = specs.get(path);
    const kind =
      spec && hiddenHandler.matches(spec) && hiddenHandler.kind(spec);
    if (!spec || kind) {
      if (value === SECRET_ENTERED) continue;
      changed = true;
      if (
        fromForm &&
        kind === 'secret' &&
        typeof value === 'string' &&
        /^\*+$/.test(value)
      )
        next[path] = SECRET_ENTERED;
      else {
        delete next[path];
        if (!fromForm) refused.set(path, reason(lang, 'useForm'));
      }
      continue;
    }
    const clean = withoutSensitive(value, path);
    if (JSON.stringify(clean) !== JSON.stringify(value)) {
      next[path] = clean as DraftValue;
      changed = true;
    }
  }
  return changed;
}

/** Model-facing: states and reasons, never a secret or file field's value. */
export function draftSnapshot(draft?: RequestDraft): Record<string, unknown> {
  if (!draft)
    return {
      status: 'no_draft',
      note: 'Select a permitted template before collecting fields',
    };
  const hidden = new Set(
    draft.fields.filter(f => isHidden(f.kind)).map(f => f.path),
  );
  return {
    templateRef: draft.templateRef,
    title: draft.title,
    values: Object.fromEntries(
      Object.entries(draft.values).filter(([path]) => !hidden.has(path)),
    ),
    // Pages counted from 1, as the form shows them (the model said "Page 0").
    pages: draft.pages.map(p => ({ ...p, index: p.index + 1 })),
    fields: draft.fields.map(({ value, ...f }) => ({ ...f, page: f.page + 1 })),
    readyForReview: draft.readyForReview,
    needsBrowserSubmit: draft.needsBrowserSubmit,
    firstIncompletePage:
      draft.firstIncompletePage === null ? null : draft.firstIncompletePage + 1,
    // Which items of the list for more still lack values, by position (main = 1).
    ...(draft.repeat
      ? {
          list: {
            path: draft.repeat.path,
            item: draft.repeat.item,
            missing: (draft.repeat.open ?? []).map((o, i) => ({
              position: i + 2,
              fields: o,
            })),
          },
        }
      : {}),
    // Inside the lists, by the path that sets each one.
    ...(draft.lists?.length ? { lists: draft.lists } : {}),
    notes: draft.notes,
  };
}

const unmasked = (o: Json): Json =>
  Object.fromEntries(
    Object.entries(o)
      // A secret comes back from Scaffolder as a mask; never copy it as "entered".
      .filter(([, v]) => !(typeof v === 'string' && /^\*+$/.test(v)))
      .map(([k, v]) => [k, isObject(v) ? unmasked(v) : v]),
  );

/**
 * The form values of one of the user's earlier requests, read as that user:
 * Pluto decides visibility, Scaffolder keeps the template and the values typed.
 */
export async function requestValues(
  client: BackstageClient,
  id: number,
): Promise<{ templateRef: string; values: Json }> {
  const request = await client.json(`/api/platform-requests/requests/${id}`);
  const taskId = isObject(request) ? request.scaffolderTaskId : undefined;
  if (typeof taskId !== 'string' || !/^[\w-]{1,80}$/.test(taskId))
    throw new Error('request_values_unavailable');
  const task = await client.json(`/api/scaffolder/v2/tasks/${taskId}`);
  const spec = isObject(task) && isObject(task.spec) ? task.spec : {};
  const ref = isObject(spec.templateInfo) ? spec.templateInfo.entityRef : '';
  if (typeof ref !== 'string' || !isObject(spec.parameters))
    throw new Error('request_values_unavailable');
  return { templateRef: ref, values: unmasked(spec.parameters) };
}

/**
 * One field alone, as a page the real form can render: its own declaration,
 * with every widget, condition and rule the template gave it. Undefined for
 * what never enters the chat (secrets, files) or can't be told apart.
 */
export function fieldPage(
  schema: Json,
  draft: { templateRef: string; values: DraftValues },
  path: string,
): Json | undefined {
  const spec = describeTemplate(
    draft.templateRef,
    schema,
    draft.values,
  ).fields.find(f => f.path === path && f.active);
  if (
    !spec ||
    hiddenHandler.matches(spec) ||
    spec.uiField === '__unevaluable__'
  )
    return undefined;
  return path.split('.').reduceRight<Json>(
    (inner, key) => ({
      type: 'object',
      ...(spec.required ? { required: [key] } : {}),
      properties: { [key]: inner },
    }),
    Object.assign({}, ...spec.declarations),
  );
}
