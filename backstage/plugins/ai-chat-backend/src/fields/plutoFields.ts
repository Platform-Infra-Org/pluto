/**
 * Pluto's own fields. `QuotaLimits` is its schema (never lowering a limit is
 * checked at approval); `handlerFor` leaves it out when quotas are off.
 * `PlatformDropHidden` is the plain array/object field it wraps, minus the
 * values of branches that are switched off (platform-ui `DropHiddenField.tsx`).
 */
import { describeTemplate } from './form';
import { type FieldHandler, handlerFor } from './handlers';
import { reason } from './reasons';
import { standardHandler } from './standard';
import type { DraftValues, FieldSpec } from './types';

type Json = Record<string, any>;

const wrapped = (spec: FieldSpec) =>
  handlerFor({ ...spec, uiField: undefined });

/** Keys of one object the form would drop before submitting. */
function hiddenKeys(schema: Json, value: unknown): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const { fields } = describeTemplate(
    'template:hidden/hidden',
    { steps: [{ schema }] },
    value as DraftValues,
  );
  // A schema that admits unknown keys gives no basis to drop any.
  if (schema.additionalProperties || !fields.length) return [];
  const shown = new Set(
    fields.filter(f => f.active).map(f => f.path.split('.')[0]),
  );
  return Object.keys(value).filter(key => !shown.has(key));
}

export const plutoFieldsHandler: FieldHandler = {
  id: 'pluto-fields',
  matches: spec =>
    spec.uiField === 'QuotaLimits' || spec.uiField === 'PlatformDropHidden',
  kind: spec =>
    spec.uiField === 'QuotaLimits' ? 'object' : wrapped(spec).kind(spec),

  async validate(spec, value, ctx) {
    if (spec.uiField === 'QuotaLimits')
      return standardHandler.validate(spec, value, ctx);
    const broken = await wrapped(spec).validate(spec, value, ctx);
    if (broken) return broken;
    const keys = new Set<string>();
    try {
      for (const raw of spec.declarations as Json[])
        for (const item of Array.isArray(value) ? value : [value])
          for (const key of hiddenKeys(
            Array.isArray(value) ? raw.items ?? {} : raw,
            item,
          ))
            keys.add(key);
    } catch {
      return reason(ctx.language, 'unchecked');
    }
    return keys.size
      ? reason(ctx.language, 'hidden', [...keys].join(', '))
      : undefined;
  },
};
