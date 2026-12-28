import { ReactNode } from 'react';
import type { ReviewStateProps } from '@backstage/plugin-scaffolder-react/alpha';
import type { JsonObject, JsonValue } from '@backstage/types';
import { usePlutoFormLanguage } from './formLanguage';

type SchemaNode = Record<string, unknown>;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const SECRET_MASK = '••••••••';

function humanizeKey(key: string): string {
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, c => c.toUpperCase());
}

function getReviewOptions(schema: SchemaNode | undefined): {
  name?: string;
  mask?: string;
  show?: boolean;
  explode?: boolean;
} {
  if (!schema) return {};
  const backstage = schema['ui:backstage'];
  if (isObj(backstage) && isObj(backstage.review)) {
    const rev = backstage.review;
    return {
      name: typeof rev.name === 'string' ? rev.name : undefined,
      mask: typeof rev.mask === 'string' ? rev.mask : undefined,
      show: typeof rev.show === 'boolean' ? rev.show : undefined,
      explode: typeof rev.explode === 'boolean' ? rev.explode : undefined,
    };
  }
  return {};
}

function isSecretSchema(schema: SchemaNode | undefined): boolean {
  if (!schema) return false;
  const widget =
    typeof schema['ui:widget'] === 'string'
      ? schema['ui:widget'].toLowerCase()
      : '';
  const field =
    typeof schema['ui:field'] === 'string'
      ? schema['ui:field'].toLowerCase()
      : '';
  return (
    widget === 'password' ||
    field === 'secret' ||
    field === 'platformsecret'
  );
}

function resolveOptionLabel(
  schema: SchemaNode | undefined,
  value: JsonValue,
): string | undefined {
  if (!schema) return undefined;
  if (Array.isArray(schema.oneOf)) {
    for (const opt of schema.oneOf) {
      if (isObj(opt) && opt.const === value && typeof opt.title === 'string') {
        return opt.title;
      }
    }
  }
  if (Array.isArray(schema.enum) && Array.isArray(schema.enumNames)) {
    const idx = schema.enum.indexOf(value);
    if (idx >= 0 && typeof schema.enumNames[idx] === 'string') {
      return schema.enumNames[idx] as string;
    }
  }
  return undefined;
}

/** Resolve local JSON Pointer `$ref` (e.g. `#/definitions/Vm`) against root. */
function derefSchema(
  node: SchemaNode | undefined,
  root: SchemaNode | undefined,
  seen = new Set<string>(),
): SchemaNode | undefined {
  if (!node) return undefined;
  const ref = typeof node.$ref === 'string' ? node.$ref : undefined;
  if (!ref || !ref.startsWith('#/') || !root || seen.has(ref)) return node;
  seen.add(ref);
  let target: unknown = root;
  for (const part of ref.slice(2).split('/')) {
    const unescaped = part.replace(/~1/g, '/').replace(/~0/g, '~');
    if (isObj(target) && unescaped in target) target = target[unescaped];
    else return node;
  }
  if (!isObj(target)) return node;
  const resolved = derefSchema(target, root, seen);
  return resolved ? { ...resolved, ...node, $ref: undefined } : node;
}

/** Lightweight matcher for Draft-07 branch conditions (`const`/`enum`/`required`). */
function matchesCondition(
  branch: SchemaNode,
  data: Record<string, unknown>,
): boolean {
  if (Array.isArray(branch.required)) {
    for (const reqKey of branch.required) {
      if (typeof reqKey === 'string' && !(reqKey in data)) return false;
    }
  }
  if (isObj(branch.properties)) {
    for (const [k, propSpec] of Object.entries(branch.properties)) {
      if (!isObj(propSpec)) continue;
      if ('const' in propSpec) {
        if (data[k] !== propSpec.const) return false;
      } else if (Array.isArray(propSpec.enum)) {
        if (!propSpec.enum.includes(data[k])) return false;
      }
    }
  }
  return true;
}

function mergeSchemaProps(
  target: Record<string, SchemaNode>,
  source: SchemaNode | undefined,
  data: Record<string, unknown>,
  root: SchemaNode | undefined,
) {
  const schema = derefSchema(source, root);
  if (!schema) return;

  if (isObj(schema.properties)) {
    for (const [k, v] of Object.entries(schema.properties)) {
      if (isObj(v)) {
        const resolved = derefSchema(v, root) ?? v;
        target[k] = target[k] ? { ...target[k], ...resolved } : resolved;
      }
    }
  }

  if (Array.isArray(schema.allOf)) {
    for (const part of schema.allOf) {
      if (isObj(part)) mergeSchemaProps(target, part, data, root);
    }
  }

  for (const branchKey of ['oneOf', 'anyOf'] as const) {
    const branches = schema[branchKey];
    if (!Array.isArray(branches)) continue;
    const matched = branches.find(b => isObj(b) && matchesCondition(b, data));
    if (isObj(matched)) {
      mergeSchemaProps(target, matched, data, root);
    }
  }

  if (isObj(schema.if)) {
    const cond = derefSchema(schema.if, root) ?? schema.if;
    const next = matchesCondition(cond, data) ? schema.then : schema.else;
    if (isObj(next)) mergeSchemaProps(target, next, data, root);
  }

  if (isObj(schema.dependencies)) {
    for (const [depKey, dep] of Object.entries(schema.dependencies)) {
      if (!(depKey in data) || !isObj(dep)) continue;
      mergeSchemaProps(target, dep, data, root);
    }
  }
}

function collectNestedProperties(
  schema: SchemaNode | undefined,
  data: Record<string, unknown>,
  root: SchemaNode | undefined,
): Record<string, SchemaNode> {
  const out: Record<string, SchemaNode> = {};
  mergeSchemaProps(out, schema, data, root);
  return out;
}

function resolvePropSchema(
  key: string,
  propSchemas: Record<string, SchemaNode>,
  parentSchema: SchemaNode | undefined,
  root: SchemaNode | undefined,
): SchemaNode | undefined {
  if (propSchemas[key]) return propSchemas[key];
  const resolvedParent = derefSchema(parentSchema, root);
  if (isObj(resolvedParent?.additionalProperties)) {
    return derefSchema(resolvedParent.additionalProperties, root);
  }
  return undefined;
}

function renderValue(
  value: JsonValue,
  schema: SchemaNode | undefined,
  root: SchemaNode | undefined,
  t: (s: string) => string,
  depth = 0,
): ReactNode {
  const resolved = derefSchema(schema, root);
  // Check empty/cleared values BEFORE secret masking so an optional cleared
  // secret displays "Empty" rather than misleading bullets.
  if (value === null || value === undefined || value === '') {
    return <span className="sc-muted">{t('Empty')}</span>;
  }

  const review = getReviewOptions(resolved);
  if (review.mask) return <bdi dir="ltr">{review.mask}</bdi>;
  if (isSecretSchema(resolved)) return <bdi dir="ltr">{SECRET_MASK}</bdi>;

  if (typeof value === 'boolean') {
    return resolveOptionLabel(resolved, value) ?? (value ? t('Yes') : t('No'));
  }

  if (typeof value === 'number' || typeof value === 'string') {
    const mapped = resolveOptionLabel(resolved, value);
    return <bdi dir="auto">{mapped ?? String(value)}</bdi>;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span className="sc-muted">{t('No items yet')}</span>;
    }
    const schemaForItem = (idx: number): SchemaNode | undefined => {
      if (Array.isArray(resolved?.items)) {
        const tupleItem = resolved.items[idx];
        return isObj(tupleItem) ? derefSchema(tupleItem, root) : undefined;
      }
      return isObj(resolved?.items) ? derefSchema(resolved.items, root) : undefined;
    };
    const allPrimitive = value.every(
      item =>
        item === null ||
        typeof item === 'string' ||
        typeof item === 'number' ||
        typeof item === 'boolean',
    );
    if (allPrimitive) {
      return (
        <div className="sc-review-chips">
          {value.map((item, idx) => (
            <span key={idx} className="sc-review-chip">
              {renderValue(item, schemaForItem(idx), root, t, depth + 1)}
            </span>
          ))}
        </div>
      );
    }
    return (
      <div className="sc-review-array">
        {value.map((item, idx) => {
          const itemSchema = schemaForItem(idx);
          const itemTitleBase =
            (typeof itemSchema?.title === 'string' && itemSchema.title.trim()) ||
            t('item');
          return (
            <div key={idx} className="sc-review-item">
              <div className="sc-review-item-title">
                {itemTitleBase} {idx + 1}
              </div>
              {renderValue(item, itemSchema, root, t, depth + 1)}
            </div>
          );
        })}
      </div>
    );
  }

  if (isObj(value)) {
    const propSchemas = collectNestedProperties(resolved, value, root);
    const uiOptions = resolved?.['ui:options'];
    const fallbackNames = isObj(uiOptions) && isObj(uiOptions.reviewFallbackNames)
      ? uiOptions.reviewFallbackNames
      : {};
    const entries = Object.entries(value).filter(([k, v]) => {
      if (v === undefined) return false;
      const pSchema = resolvePropSchema(k, propSchemas, resolved, root);
      const rev = getReviewOptions(pSchema);
      return rev.show !== false;
    });
    if (entries.length === 0) {
      return <span className="sc-muted">{t('Empty')}</span>;
    }
    if (review.explode === false) {
      return (
        <code className="sc-mono" dir="ltr">
          {JSON.stringify(value)}
        </code>
      );
    }
    return (
      <dl className={`sc-review-dl ${depth > 0 ? 'sc-review-dl-nested' : ''}`.trim()}>
        {entries.map(([k, v]) => {
          const propSchema = resolvePropSchema(k, propSchemas, resolved, root);
          const rev = getReviewOptions(propSchema);
          const label =
            rev.name ??
            ((typeof propSchema?.title === 'string' && propSchema.title.trim()) ||
              (typeof fallbackNames[k] === 'string' && fallbackNames[k]) ||
              humanizeKey(k));
          return (
            <div key={k} className="sc-review-row">
              <dt className="sc-review-dt">{label}</dt>
              <dd className="sc-review-dd">
                {renderValue(v as JsonValue, propSchema, root, t, depth + 1)}
              </dd>
            </div>
          );
        })}
      </dl>
    );
  }

  return <bdi dir="auto">{String(value)}</bdi>;
}

interface ReviewEntry {
  key: string;
  label: string;
  value: JsonValue;
  schema?: SchemaNode;
  root?: SchemaNode;
}

interface ReviewSection {
  title: string;
  entries: ReviewEntry[];
}

function mergeStepSchemaWithUi(
  step: ReviewStateProps['schemas'][number],
): SchemaNode | undefined {
  if (step.mergedSchema) return step.mergedSchema as SchemaNode;
  if (!step.schema) return undefined;
  const base = step.schema as SchemaNode;
  if (!isObj(base.properties) || !isObj(step.uiSchema)) return base;
  const mergedProps: Record<string, unknown> = { ...base.properties };
  for (const [k, prop] of Object.entries(base.properties)) {
    const ui = step.uiSchema[k];
    if (isObj(prop) && isObj(ui)) {
      mergedProps[k] = { ...prop, ...ui };
    }
  }
  return { ...base, properties: mergedProps };
}

function buildSections(
  schemas: ReviewStateProps['schemas'],
  formState: JsonObject,
  fallbackTitle: string,
): ReviewSection[] {
  const claimed = new Set<string>();
  const sections: ReviewSection[] = [];

  for (const step of schemas) {
    const merged = mergeStepSchemaWithUi(step);
    const propSchemas = collectNestedProperties(
      merged,
      formState as Record<string, unknown>,
      merged,
    );
    const order = Array.isArray(step.uiSchema?.['ui:order'])
      ? (step.uiSchema['ui:order'] as string[]).filter(k => k !== '*')
      : [];
    const stepKeys = [
      ...order.filter(k => k in propSchemas),
      ...Object.keys(propSchemas).filter(k => !order.includes(k)),
    ];

    const entries: ReviewEntry[] = [];
    for (const key of stepKeys) {
      if (!(key in formState)) continue;
      claimed.add(key);
      const value = formState[key];
      if (value === undefined) continue;
      const propSchema = resolvePropSchema(key, propSchemas, merged, merged);
      const rev = getReviewOptions(propSchema);
      if (rev.show === false) continue;
      const label =
        rev.name ??
        ((typeof propSchema?.title === 'string' && propSchema.title.trim()) ||
          humanizeKey(key));
      entries.push({ key, label, value, schema: propSchema, root: merged });
    }
    if (entries.length > 0) {
      sections.push({ title: step.title || fallbackTitle, entries });
    }
  }

  const remaining: ReviewEntry[] = [];
  for (const [key, value] of Object.entries(formState)) {
    if (claimed.has(key) || value === undefined) continue;
    remaining.push({ key, label: humanizeKey(key), value });
  }
  if (remaining.length > 0) {
    sections.push({ title: fallbackTitle, entries: remaining });
  }

  return sections;
}

export function PlutoReviewState({ schemas, formState }: ReviewStateProps) {
  const { t } = usePlutoFormLanguage();
  const sections = buildSections(schemas, formState, t('Details'));

  if (sections.length === 0) {
    return (
      <div className="sc sc-review">
        <p className="sc-muted">{t('No values entered.')}</p>
      </div>
    );
  }

  return (
    <div className="sc sc-review">
      {sections.map((section, idx) => (
        <section key={`${section.title}-${idx}`} className="sc-review-section">
          {sections.length > 1 && (
            <h3 className="sc-review-section-title">{section.title}</h3>
          )}
          <dl className="sc-review-dl">
            {section.entries.map(entry => (
              <div key={entry.key} className="sc-review-row">
                <dt className="sc-review-dt">{entry.label}</dt>
                <dd className="sc-review-dd">
                  {renderValue(entry.value, entry.schema, entry.root, t, 0)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
