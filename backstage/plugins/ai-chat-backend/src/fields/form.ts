/**
 * A template's parameter schema as pages and fields. Conditional constructs are
 * only read far enough to say which branch the current values select; anything
 * beyond that is left to the real form (`__unevaluable__`).
 */
import type { DraftValues, FieldSpec, TemplateForm } from './types';

export const MAX_STEPS = 20;
export const MAX_FIELDS = 250;
export const MAX_DEPTH = 8;
const SAFE_PATH = /^[a-zA-Z_][a-zA-Z0-9_-]*(\.[a-zA-Z_][a-zA-Z0-9_-]*)*$/;
const DANGEROUS_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);

export function assertPath(path: string) {
  if (
    path.length > 200 ||
    !SAFE_PATH.test(path) ||
    path.split('.').some(p => DANGEROUS_SEGMENTS.has(p))
  ) {
    throw new Error('Invalid field path');
  }
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const asObject = (v: unknown): Json => (isObject(v) ? v : {});
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strings = (v: unknown) =>
  asArray(v).filter((x): x is string => typeof x === 'string');
const has = (v: object, key: string) =>
  Object.prototype.hasOwnProperty.call(v, key);
const onlyKeys = (v: Json, allowed: string[]) =>
  Object.keys(v).every(k => allowed.includes(k));

/** One schema overlaying an object: its own, or a conditional branch of it. */
type Layer = {
  schema: Json;
  page: number;
  active: boolean;
  unevaluable?: boolean;
  skip?: string[]; // keys that only select the branch, not declare a field
};
type Declaration = {
  raw: Json;
  page: number;
  pageTitle: string;
  active: boolean;
  unevaluable?: boolean;
};

const isConstraint = (v: unknown) =>
  has(asObject(v), 'const') || has(asObject(v), 'enum');
const matches = (condition: unknown, value: unknown) => {
  const c = asObject(condition);
  const allowed = has(c, 'const') ? [c.const] : asArray(c.enum);
  return allowed.some(a => JSON.stringify(a) === JSON.stringify(value));
};

/** true/false when `if` is decidable from the values, undefined otherwise. */
function test(
  condition: unknown,
  values: DraftValues,
  prefix: string,
): boolean | undefined {
  if (!isObject(condition)) return undefined;
  if (!onlyKeys(condition, ['properties', 'required', 'type', 'title']))
    return undefined;
  const properties = Object.entries(asObject(condition.properties));
  if (
    properties.some(
      ([, c]) =>
        !isConstraint(c) ||
        !onlyKeys(asObject(c), ['const', 'enum', 'type', 'title']),
    )
  )
    return undefined;
  return (
    strings(condition.required).every(k => has(values, prefix + k)) &&
    // JSON Schema: an absent property satisfies `properties`.
    properties.every(
      ([k, c]) => !has(values, prefix + k) || matches(c, values[prefix + k]),
    )
  );
}

/** The layer itself plus every conditional branch hanging off it. */
function expand(
  layer: Layer,
  base: Json,
  values: DraftValues,
  prefix: string,
  depth = 0,
): Layer[] {
  if (depth > MAX_DEPTH)
    throw new Error('Form is too complex for draft preview');
  const { schema } = layer;
  const out = [layer];
  const add = (
    branch: unknown,
    active: boolean,
    unevaluable = false,
    skip?: string[],
  ) => {
    if (!isObject(branch)) return;
    const next: Layer = {
      schema: branch,
      page: layer.page,
      active: unevaluable ? layer.active : layer.active && active,
      unevaluable: layer.unevaluable || unevaluable,
      skip,
    };
    out.push(...expand(next, base, values, prefix, depth + 1));
  };

  // A branch is picked by const/enum on already-declared keys: every such key
  // for oneOf/anyOf, only the trigger for `dependencies` (as RJSF does).
  const choose = (branches: unknown[], trigger?: string) => {
    const keys = branches.map(b =>
      Object.entries(asObject(asObject(b).properties))
        .filter(
          ([k, c]) =>
            (!trigger || k === trigger) && has(base, k) && isConstraint(c),
        )
        .map(([k]) => k),
    );
    const unevaluable = keys.some(k => !k.length);
    branches.forEach((b, i) => {
      const properties = asObject(asObject(b).properties);
      const active = keys[i].every(
        k =>
          has(values, prefix + k) && matches(properties[k], values[prefix + k]),
      );
      add(b, active, unevaluable, keys[i]);
    });
  };

  for (const keyword of [
    'dependencies',
    'dependentSchemas',
    'dependentRequired',
  ]) {
    for (const [trigger, dep] of Object.entries(asObject(schema[keyword]))) {
      const present = has(values, prefix + trigger);
      if (Array.isArray(dep)) add({ required: dep }, present);
      else if (Array.isArray(asObject(dep).oneOf))
        choose(asArray(asObject(dep).oneOf), trigger);
      else if (isObject(dep))
        add(
          dep,
          present,
          !onlyKeys(dep, ['properties', 'required', 'type', 'title']),
        );
    }
  }
  if (schema.if !== undefined) {
    const result = test(schema.if, values, prefix);
    add(schema.then, result === true, result === undefined);
    add(schema.else, result === false, result === undefined);
  }
  for (const branch of asArray(schema.allOf)) add(branch, true);
  if (Array.isArray(schema.oneOf)) choose(schema.oneOf);
  if (Array.isArray(schema.anyOf)) choose(schema.anyOf);
  return out;
}

export function describeTemplate(
  templateRef: string,
  schema: Record<string, unknown>,
  values: DraftValues,
): TemplateForm {
  const steps = asArray(schema.steps).map(asObject);
  if (!steps.length || steps.length > MAX_STEPS)
    throw new Error('Invalid template schema');
  const pages = steps.map((step, index) => ({
    index,
    title:
      typeof step.title === 'string'
        ? step.title.slice(0, 160)
        : `Step ${index + 1}`,
  }));

  const declared = new Map<string, Declaration[]>();
  const required = new Set<string>();
  const unevaluable = new Set<string>();

  // Every page's declarations of an object are visited together, so that a
  // constraint-only overlay reaches the children declared elsewhere.
  const visit = (
    layers: Layer[],
    prefix: string,
    present: boolean,
    depth: number,
  ) => {
    if (depth > MAX_DEPTH)
      throw new Error('Form is too complex for draft preview');
    const all = layers.flatMap(layer => {
      const base: Json = Object.assign(
        {},
        ...layers
          .filter(l => l.page === layer.page)
          .map(l => asObject(l.schema.properties)),
      );
      return expand(layer, base, values, prefix);
    });
    // All `required` first: a branch can require an object declared above it.
    for (const layer of all)
      if (present && layer.active)
        for (const name of strings(layer.schema.required))
          required.add(prefix + name);
    const named = new Map<string, { raw: Json; layer: Layer }[]>();
    for (const layer of all) {
      if (layer.unevaluable)
        for (const name of strings(layer.schema.required))
          unevaluable.add(prefix + name);
      for (const [name, raw] of Object.entries(
        asObject(layer.schema.properties),
      )) {
        if (layer.skip?.includes(name)) continue;
        assertPath(prefix + name);
        const list = named.get(name) ?? [];
        list.push({ raw: asObject(raw), layer });
        named.set(name, list);
      }
    }
    for (const [name, list] of named) {
      const path = prefix + name;
      if (
        list.some(d => isObject(d.raw.properties)) &&
        !list.some(d => d.raw['ui:field'])
      ) {
        visit(
          list.map(
            ({ raw, layer: { page, active, unevaluable: unknown } }) => ({
              schema: raw,
              page,
              active,
              unevaluable: unknown,
            }),
          ),
          `${path}.`,
          (present && required.has(path)) ||
            Object.keys(values).some(k => k.startsWith(`${path}.`)),
          depth + 1,
        );
        continue;
      }
      if (!declared.has(path) && declared.size >= MAX_FIELDS)
        throw new Error('Form contains too many fields');
      declared.set(path, [
        ...(declared.get(path) ?? []),
        ...list.map(({ raw, layer }) => ({
          raw,
          page: layer.page,
          pageTitle: pages[layer.page].title,
          active: layer.active,
          unevaluable: layer.unevaluable,
        })),
      ]);
    }
  };
  visit(
    steps.map((step, page) => ({
      schema: asObject(step.schema),
      page,
      active: true,
    })),
    '',
    true,
    0,
  );

  const fields: FieldSpec[] = [...declared].map(([path, list]) => {
    // An inactive branch's constraints must not apply to a live field.
    const live = list.filter(d => d.active);
    const used = live.length ? live : list;
    const raws = used.map(d => d.raw);
    const first = (key: string) =>
      raws.map(r => r[key]).find((v): v is string => typeof v === 'string');
    const uiField = first('ui:field');
    const uiOptions = asObject(
      (raws.find(r => r['ui:field'] === uiField && r['ui:options']) ?? {})[
        'ui:options'
      ],
    );
    const dependsOn: string[] = [];
    for (const raw of raws) {
      if (raw['ui:field'] !== 'DynamicSelect') continue;
      for (const dep of asArray(asObject(raw['ui:options']).dependsOn)) {
        if (typeof dep !== 'string') {
          unevaluable.add(path);
          continue;
        }
        assertPath(dep);
        // Sibling first, then an absolute dotted path.
        const sibling = path.slice(0, path.lastIndexOf('.') + 1) + dep;
        const target = declared.has(sibling) ? sibling : dep;
        if (!declared.has(target)) unevaluable.add(path);
        if (!dependsOn.includes(target)) dependsOn.push(target);
      }
    }
    if (used.some(d => d.unevaluable)) unevaluable.add(path);
    const title = first('title');
    const description = first('description');
    const uiWidget = first('ui:widget');
    return {
      path,
      page: list[0].page,
      pageTitle: list[0].pageTitle,
      title: (title ?? path.slice(path.lastIndexOf('.') + 1)).slice(0, 120),
      ...(description ? { description: description.slice(0, 1000) } : {}),
      declarations: raws,
      everyDeclaration: list.map(d => d.raw),
      ...(uiField ? { uiField } : {}),
      ...(uiWidget ? { uiWidget } : {}),
      uiOptions,
      required: live.length > 0 && required.has(path),
      dependsOn,
      active: live.length > 0,
    };
  });

  fields.sort((a, b) => a.page - b.page);

  // A dependency cycle can never be chosen in the chat.
  const byPath = new Map(fields.map(f => [f.path, f]));
  const reaches = (from: string, to: string, seen: Set<string>): boolean =>
    (byPath.get(from)?.dependsOn ?? []).some(dep => {
      if (dep === to) return true;
      if (seen.has(dep)) return false;
      seen.add(dep);
      return reaches(dep, to, seen);
    });
  for (const f of fields) {
    if (unevaluable.has(f.path) || reaches(f.path, f.path, new Set()))
      f.uiField = '__unevaluable__';
  }

  return {
    templateRef,
    title:
      typeof schema.title === 'string'
        ? schema.title.slice(0, 160)
        : templateRef,
    pages,
    fields,
  };
}
