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
   * A list whose items have fields of their own ("Machines"): what one item asks
   * for, by dotted path (`machines.cpu`), and per item what is still open.
   */
  list?: {
    path: string;
    item?: string;
    fields: (DraftFieldView & { required: boolean })[];
    open: string[][];
  };
};

/** What a secret or file entered in the embedded form is stored as. */
export const SECRET_ENTERED = '__secret_entered__';
const MAX_VALUE_BYTES = 16 * 1024;
// ponytail: a schema whose defaults keep toggling its own branches stops here.
const MAX_SETTLE_ROUNDS = 5;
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
    if (items.length && items.every(k => top.has(k))) {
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

/**
 * The first list whose items have fields of their own, and the schema with one
 * item in the list's place: its fields then read as `machines.cpu`, and find
 * their siblings and the main form's fields like any other field does.
 */
export function ownList(
  schema: Json,
): { path: string; item?: string; schema: Json } | undefined {
  const steps = Array.isArray(schema.steps) ? schema.steps : [];
  const repeated = repeatList(schema)?.path;
  for (const [i, step] of steps.entries()) {
    const page = isObject(step) && isObject(step.schema) ? step.schema : {};
    for (const [path, p] of Object.entries(
      isObject(page.properties) ? page.properties : {},
    )) {
      if (path === repeated || !isObject(p) || p.type !== 'array') continue;
      if (p['ui:field'] || !isObject(p.items) || !isObject(p.items.properties))
        continue;
      const { title } = p.items;
      return {
        path,
        ...(typeof title === 'string' ? { item: title } : {}),
        schema: {
          ...schema,
          steps: steps.map((s, at) =>
            at === i
              ? {
                  ...(s as Json),
                  schema: {
                    ...page,
                    required: [
                      ...(Array.isArray(page.required) ? page.required : []),
                      path,
                    ],
                    properties: {
                      ...(page.properties as Json),
                      [path]: p.items,
                    },
                  },
                }
              : s,
          ),
        },
      };
    }
  }
  return undefined;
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

/** What the chat asks for each item of that list; undefined: the form's job. */
async function listView(
  templateRef: string,
  schema: Json,
  ctx: FieldContext,
  quotaEnabled: boolean,
): Promise<RequestDraft['list']> {
  const list = ownList(schema);
  if (!list) return undefined;
  const { path } = list;
  const stored = ctx.values[path];
  const items = Array.isArray(stored) ? stored : [];
  const viewItem = async (item: unknown) => {
    const values: DraftValues = { ...ctx.values };
    delete values[path];
    for (const [k, v] of Object.entries(isObject(item) ? item : {}))
      if (isDraftValue(v)) values[`${path}.${k}`] = v;
    const specs = describeTemplate(
      templateRef,
      list.schema,
      values,
    ).fields.filter(f => f.path.startsWith(`${path}.`));
    return Promise.all(
      specs.map(async spec => ({
        spec,
        view: await view(spec, { ...ctx, values }, quotaEnabled),
      })),
    );
  };
  try {
    const blank = await viewItem({});
    const chat = blank.filter(
      ({ spec, view: v }) =>
        !needsForm(spec, v.kind) && !['object', 'unknown'].includes(v.kind),
    );
    // shortcut: an item with conditional, nested or secret required fields is
    // left to the form; ask those here if a template needs it.
    if (
      !chat.length ||
      blank.some(
        b => !b.spec.active || (b.spec.required && !chat.includes(b)),
      ) ||
      chat.some(({ spec }) => spec.path.split('.').length > 2)
    )
      return undefined;
    const open = await Promise.all(
      items.map(async item =>
        (await viewItem(item))
          .filter(
            ({ view: v }) => v.state !== 'filled' && v.state !== 'optional',
          )
          .map(({ view: v }) => v.path),
      ),
    );
    return {
      path,
      ...(list.item ? { item: list.item } : {}),
      fields: chat.map(({ spec, view: v }) => ({
        ...v,
        required: spec.required,
      })),
      open,
    };
  } catch {
    // Too large or odd to split up: the draft still works, through the form.
    return undefined;
  }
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
  quotaEnabled = false,
}: DraftAccess & {
  current?: RequestDraft;
  templateRef: string;
  values?: Record<string, unknown>;
  clearFields?: string[];
  /** The embedded form's whole data: replaces the values, masks become markers. */
  fromForm?: boolean;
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
    } else if (!fromForm && unfillable(specs.get(path)!, kindOf(path))) {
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
  if (!fromForm)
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
      const present = has(next, f.path);
      if (!f.active && present) {
        delete next[f.path];
        notes.push(reason(lang, 'inactive', f.path));
        moved = true;
      } else if (f.active && !present && !cleared.has(f.path)) {
        const value = firstDefault(f);
        if (value !== undefined && !isHidden(kindOf(f.path))) {
          next[f.path] = value;
          moved = true;
        }
      }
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
  const fieldCtx = { ...ctx, values: next };
  const fields = await Promise.all(
    form.fields
      .filter(f => f.active)
      .map(f => view(f, fieldCtx, quotaEnabled, refused.get(f.path))),
  );
  const list = await listView(templateRef, schema, fieldCtx, quotaEnabled);
  // The list's own check knows no live choices; its items' checks do.
  const listField = fields.find(f => f.path === list?.path);
  if (listField?.state === 'filled' && list!.open.some(o => o.length)) {
    listField.state = 'invalid';
    listField.reason = reason(lang, 'invalid');
  }
  const done = (f: DraftFieldView) =>
    f.state === 'filled' || f.state === 'optional';
  const incomplete = fields.filter(f => !done(f)).map(f => f.page);
  return {
    templateRef,
    title: form.title,
    values: next,
    pages: form.pages.map(({ index, title }) => {
      const counted = fields.filter(
        f => f.page === index && f.state !== 'optional',
      );
      return {
        index,
        title,
        filled: counted.filter(f => f.state === 'filled').length,
        total: counted.length,
      };
    }),
    fields,
    readyForReview: fields.every(done),
    needsBrowserSubmit: fields.some(f => isHidden(f.kind)),
    firstIncompletePage: incomplete.length ? Math.min(...incomplete) : null,
    notes: [...new Set(notes)],
    checkedAt: new Date().toISOString(),
    ...(repeat ? { repeat } : {}),
    ...(list ? { list } : {}),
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
