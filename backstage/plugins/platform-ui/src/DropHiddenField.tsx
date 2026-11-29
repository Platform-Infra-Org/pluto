import type { FieldExtensionComponentProps } from '@backstage/plugin-scaffolder-react';
import {
  createFormField,
  FormFieldBlueprint,
} from '@backstage/plugin-scaffolder-react/alpha';

type Obj = Record<string, unknown>;
interface SchemaUtilsLike {
  retrieveSchema(schema: unknown, formData?: unknown): {
    properties?: Obj;
    additionalProperties?: unknown;
  };
}

const isObj = (v: unknown): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Keep only the keys the schema allows for this object's *current* values.
 *
 * RJSF hides a `dependencies`/`oneOf` branch the user switched away from but
 * keeps its values, so they reach the Review page and the payload. Backstage's
 * Stepper discards `omitExtraData`/`liveOmit` (it merges steps into one shared
 * object, and per-step omission would wipe the other steps), so we do the same
 * omission here, scoped to one field. Driven entirely by the schema: no field
 * names, so one field serves every template that uses the pattern.
 *
 * Only top-level keys of the object are pruned; nested values (e.g. `disks`)
 * pass through untouched.
 */
export function dropHidden(
  schemaUtils: SchemaUtilsLike,
  schema: unknown,
  value: unknown,
): unknown {
  if (!isObj(value)) return value;
  const resolved = schemaUtils.retrieveSchema(schema, value);
  // A schema that admits unknown keys gives us no basis to drop any.
  if (resolved.additionalProperties || !resolved.properties) return value;
  const allowed = resolved.properties;
  return Object.fromEntries(
    Object.entries(value).filter(([k]) => k in allowed),
  );
}

/**
 * `ui:field: PlatformDropHidden` on an array of objects, or on an object.
 * Renders RJSF's own Array/Object field unchanged and prunes on every change.
 */
export function DropHiddenFieldComponent(props: FieldExtensionComponentProps<any>) {
  const { schema, registry, onChange } = props;
  const su = registry.schemaUtils as unknown as SchemaUtilsLike;
  const isArray = schema.type === 'array';
  const Inner = isArray ? registry.fields.ArrayField : registry.fields.ObjectField;
  const prune = (v: unknown) =>
    isArray && Array.isArray(v)
      ? v.map(item => dropHidden(su, schema.items, item))
      : dropHidden(su, schema, v);
  return (
    <Inner
      {...(props as any)}
      onChange={(v: unknown, ...rest: unknown[]) =>
        (onChange as any)(prune(v), ...rest)
      }
    />
  );
}

export const dropHiddenFormField = FormFieldBlueprint.make({
  name: 'platform-drop-hidden',
  params: {
    field: async () =>
      createFormField({
        name: 'PlatformDropHidden',
        component: DropHiddenFieldComponent,
      }),
  },
});
