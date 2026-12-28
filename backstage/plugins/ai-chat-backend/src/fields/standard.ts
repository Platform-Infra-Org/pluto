/**
 * Handlers that need only the template's own schema: the standard form
 * controls, secrets and files, and the fallback for unknown `ui:field`s.
 */
import Ajv, { type ValidateFunction } from 'ajv';
import {
  fileField,
  SECRET_FIELDS,
  sensitiveField,
} from '@internal/plugin-platform-common';
import { type FieldHandler, MAX_CHOICES } from './handlers';
import { reason } from './reasons';
import type { DraftValue, FieldKind, FieldSpec } from './types';

type Json = Record<string, unknown>;
const asObject = (v: unknown): Json =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {};

const UNEVALUABLE = '__unevaluable__';

// ponytail: `format` is not checked here; the scaffolder checks it on submit.
// Add ajv-formats if people hit that late.
const ajv = new Ajv({
  strict: false,
  validateFormats: false,
  addUsedSchema: false,
  logger: false,
});
// Keyed by the template's own schema objects; user input is never compiled.
const compiled = new WeakMap<object, ValidateFunction | null>();

function validator(schema: Json): ValidateFunction | null {
  let fn = compiled.get(schema);
  if (fn === undefined) {
    try {
      fn = ajv.compile(schema);
    } catch {
      fn = null;
    }
    // Ajv would otherwise hold every schema it ever saw.
    ajv.removeSchema(schema);
    compiled.set(schema, fn);
  }
  return fn;
}

// Counted in raw JSON levels: one conditional object in an array costs about six.
const MAX_SCHEMA_DEPTH = 32;
const NAMED = new Set(['properties', 'patternProperties']);

/**
 * Every object in a declaration with the field path it describes. All keys are
 * walked, so no conditional keyword can hide a secret. What can't be followed
 * (too deep, `$ref`) is reported as a secret.
 */
function nodes(name: string, value: unknown, depth = 0): [string, Json][] {
  if (!value || typeof value !== 'object') return [];
  const opaque: [string, Json] = [name, { writeOnly: true }];
  if (depth > MAX_SCHEMA_DEPTH) return [opaque];
  if (Array.isArray(value))
    return value.flatMap(v => nodes(name, v, depth + 1));
  const raw = value as Json;
  const out = Object.entries(raw).flatMap(([key, child]) =>
    NAMED.has(key)
      ? Object.entries(asObject(child)).flatMap(([property, schema]) =>
          nodes(`${name}.${property}`, schema, depth + 1),
        )
      : nodes(name, child, depth + 1),
  );
  return [[name, raw], ...(raw.$ref === undefined ? [] : [opaque]), ...out];
}

/**
 * Hidden under any branch is hidden under every branch: one rule for the
 * field's kind and for the sweep that drops its value.
 */
function hidden(spec: FieldSpec): 'file' | 'secret' | undefined {
  const all = (spec.everyDeclaration ?? spec.declarations).flatMap(raw =>
    nodes(spec.path, raw),
  );
  if (spec.uiField === 'PlatformFile' || all.some(([, r]) => fileField(r)))
    return 'file';
  if (
    SECRET_FIELDS.has(spec.uiField ?? '') ||
    all.some(
      ([path, r]) =>
        SECRET_FIELDS.has(r['ui:field'] as string) || sensitiveField(path, r),
    )
  )
    return 'secret';
  return undefined;
}

const find = <T>(spec: FieldSpec, get: (raw: Json) => T | undefined) =>
  spec.declarations.map(get).find(v => v !== undefined);

const list = (v: unknown) => (Array.isArray(v) ? v : undefined);

/** The declaration that carries the enum: the field's own or its items'. */
const enumSchema = (spec: FieldSpec) =>
  find(spec, r => (list(r.enum) ? r : undefined)) ??
  find(spec, r => (list(asObject(r.items).enum) ? r : undefined));

function kind(spec: FieldSpec): FieldKind {
  const type = find(spec, r => r.type as string | undefined);
  const source = enumSchema(spec);
  if (type === 'array') {
    if (source) return 'multi-choice';
    const items = find(spec, r => r.items as Json | undefined);
    return ['object', 'array'].includes(asObject(items).type as string)
      ? 'object'
      : 'tags';
  }
  if (source) return 'choice';
  if (type === 'number' || type === 'integer') return 'number';
  if (type === 'boolean') return 'boolean';
  return type === 'object' ? 'object' : 'text';
}

const choices: NonNullable<FieldHandler['choices']> = async (
  spec,
  _ctx,
  search,
) => {
  const source = spec.uiField === UNEVALUABLE ? undefined : enumSchema(spec);
  const schema = list(source?.enum) ? source! : asObject(source?.items);
  const names =
    list(schema.enumNames) ??
    list(source?.['ui:enumNames']) ??
    list(spec.uiOptions.enumNames);
  const q = search?.trim().toLocaleLowerCase() ?? '';
  const matched = (list(schema.enum) ?? [])
    .map((value, i) => ({
      value: value as DraftValue,
      label: String(names?.[i] ?? value),
    }))
    .filter(c => c.label.toLocaleLowerCase().includes(q));
  return {
    status: 'ok',
    choices: matched.slice(0, MAX_CHOICES),
    truncated: matched.length > MAX_CHOICES,
  };
};

const validate: FieldHandler['validate'] = async (spec, value, ctx) => {
  // Unevaluable declarations may contradict each other; the real form decides.
  if (spec.uiField === UNEVALUABLE) return undefined;
  for (const schema of spec.declarations) {
    const check = validator(schema);
    if (!check) return reason(ctx.language, 'unchecked');
    if (!check(value)) {
      const { keyword, params, instancePath } = check.errors![0];
      // An item of a list missing a field: say which one and what it lacks.
      const at = /^\/(\d+)$/.exec(instancePath ?? '');
      if (keyword === 'required' && at) {
        const items = (schema as { items?: Record<string, any> }).items;
        const key = String(params.missingProperty);
        return reason(
          ctx.language,
          'itemNeeds',
          `${items?.title ?? 'Item'} ${Number(at[1]) + 1}|${
            items?.properties?.[key]?.title ?? key
          }`,
        );
      }
      return reason(
        ctx.language,
        keyword,
        params.limit ?? params.pattern ?? params.type,
      );
    }
  }
  return undefined;
};

/** Never in chat: no choices, and the value is never looked at. */
export const hiddenHandler: FieldHandler = {
  id: 'hidden',
  matches: spec => hidden(spec) !== undefined,
  kind: spec => hidden(spec)!,
  validate: async () => undefined,
};

export const standardHandler: FieldHandler = {
  id: 'standard',
  matches: spec => !spec.uiField,
  kind,
  choices,
  validate,
};

export const unknownHandler: FieldHandler = {
  id: 'unknown',
  matches: () => true,
  kind: () => 'unknown',
  choices,
  validate,
};
