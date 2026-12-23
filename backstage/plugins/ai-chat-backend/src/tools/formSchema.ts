/**
 * Turn a Scaffolder JSON Schema into a compact, read-only questionnaire plan.
 * This is descriptive metadata for the model. The authoritative schema, all
 * permissions, and any future submissions still belong to Backstage.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const CUSTOM_FIELDS_WITH_SPECIAL_HANDLING = new Set([
  'PlatformFile',
  'PlatformSecret',
  'MultiEntityPicker',
]);

function validPath(path: unknown): path is string {
  return (
    typeof path === 'string' &&
    !path
      .split('.')
      .some(part => ['__proto__', 'constructor', 'prototype'].includes(part)) &&
    /^[a-zA-Z_][a-zA-Z0-9_-]*(\.[a-zA-Z_][a-zA-Z0-9_-]*)*$/.test(path) &&
    path.length < 300
  );
}

export function getFieldAtPath(
  schemaSteps: Json[],
  fieldPath: string,
): { field: Json; step: Json } {
  if (!validPath(fieldPath))
    throw new Error('Invalid field path. Example: metadata.region');
  const parts = fieldPath.split('.');
  for (const step of schemaSteps) {
    let properties = step.schema?.properties;
    let field: Json;
    for (const part of parts) {
      field = properties?.[part];
      if (!field || typeof field !== 'object') break;
      properties = field.properties;
    }
    if (
      field &&
      parts.length &&
      parts.every((_part, i) => {
        let node = step.schema;
        for (let j = 0; j <= i; j++) node = node?.properties?.[parts[j]];
        return Boolean(node);
      })
    )
      return { field, step };
  }
  throw new Error(`Field ${fieldPath} is not declared in the template`);
}

export function schemaToFormPlan(template: Json) {
  if (!Array.isArray(template.steps))
    throw new Error('Invalid Scaffolder schema: missing steps');
  const fields: Json[] = [];
  const warnings = new Set<string>();

  function visit(
    prop: Json,
    key: string,
    parentPath: string,
    requiredByParent: boolean,
    ancestorsRequired: boolean,
    stepIndex: number,
    level = 0,
  ) {
    if (level > 12) throw new Error('Schema nesting exceeds supported depth');
    if (!validPath(key)) throw new Error(`Unsupported schema property: ${key}`);
    const path = parentPath ? `${parentPath}.${key}` : key;
    if (!validPath(path)) throw new Error('Schema field path is too long');
    const type = prop.type ?? (prop.properties ? 'object' : 'unknown');
    const uiField = prop['ui:field'] || null;
    const uiOptions = prop['ui:options'] || {};
    const dependsOn: string[] =
      uiField === 'DynamicSelect' && Array.isArray(uiOptions.dependsOn)
        ? uiOptions.dependsOn.map((dep: Json) => {
            if (!validPath(dep))
              throw new Error(`Invalid dependency for ${path}`);
            if (dep.includes('.')) return dep;
            return parentPath ? `${parentPath}.${dep}` : dep;
          })
        : [];
    if (uiField && CUSTOM_FIELDS_WITH_SPECIAL_HANDLING.has(uiField))
      warnings.add(`${uiField} requires a dedicated UI/backend adapter`);
    if (type === 'object' && !prop.properties)
      warnings.add(`${path}: object schema needs an adapter`);
    if (
      prop.oneOf ||
      prop.anyOf ||
      prop.allOf ||
      prop.if ||
      prop.then ||
      prop.else
    ) {
      warnings.add(
        `${path}: conditional/composite JSON Schema must be evaluated by a full validator`,
      );
    }
    if (fields.length >= 250)
      throw new Error('Template contains too many fields for a single plan');
    const sensitive =
      uiField === 'PlatformSecret' ||
      prop.format === 'password' ||
      prop['ui:widget'] === 'password' ||
      /(?:^|[_-])(?:password|passwd|secret|token|credential|api[_-]?key|private[_-]?key)(?:$|[_-])/i.test(
        key,
      );
    const descriptor = {
      path,
      stepIndex,
      title: sensitive ? key : prop.title || key,
      type,
      description:
        !sensitive && typeof prop.description === 'string'
          ? prop.description.slice(0, 1000)
          : '',
      requiredInParent: requiredByParent,
      required: requiredByParent && ancestorsRequired,
      ...(requiredByParent && !ancestorsRequired
        ? { condition: 'parent object is optional' }
        : {}),
      ...(prop.default !== undefined &&
      !sensitive &&
      ['string', 'number', 'integer', 'boolean'].includes(type) &&
      ['string', 'number', 'boolean'].includes(typeof prop.default)
        ? { default: prop.default }
        : {}),
      ...(!sensitive && Array.isArray(prop.enum) ? { enum: prop.enum } : {}),
      ...(typeof prop.minimum === 'number' ? { minimum: prop.minimum } : {}),
      ...(typeof prop.maximum === 'number' ? { maximum: prop.maximum } : {}),
      ...(typeof prop.minLength === 'number'
        ? { minLength: prop.minLength }
        : {}),
      ...(typeof prop.maxLength === 'number'
        ? { maxLength: prop.maxLength }
        : {}),
      ...(!sensitive && typeof prop.pattern === 'string'
        ? { pattern: prop.pattern }
        : {}),
      ...(uiField ? { uiField } : {}),
      ...(dependsOn.length ? { dependsOn } : {}),
      ...(uiField === 'DynamicSelect'
        ? {
            dynamic: {
              proxyPath: uiOptions.proxyPath || null,
              treePath: uiOptions.treePath || null,
              dependsOn,
            },
          }
        : {}),
      ...(sensitive
        ? {
            sensitive: true,
            instruction:
              'Collect secret via a trusted secure UI; do not send its value to the model',
          }
        : {}),
      ...(uiField && CUSTOM_FIELDS_WITH_SPECIAL_HANDLING.has(uiField)
        ? { requiresAdapter: true }
        : {}),
    };
    fields.push(descriptor);
    if (
      type === 'object' &&
      prop.properties &&
      typeof prop.properties === 'object'
    ) {
      const required = new Set(
        Array.isArray(prop.required) ? prop.required : [],
      );
      for (const [child, childProp] of Object.entries(prop.properties)) {
        visit(
          childProp,
          child,
          path,
          required.has(child),
          descriptor.required,
          stepIndex,
          level + 1,
        );
      }
    }
  }

  for (const [stepIndex, step] of (template.steps as Json[]).entries()) {
    if (!step.schema || typeof step.schema !== 'object')
      throw new Error(`Step ${stepIndex} missing JSON Schema`);
    const required = new Set(
      Array.isArray(step.schema.required) ? step.schema.required : [],
    );
    for (const [key, prop] of Object.entries(step.schema.properties || {})) {
      visit(prop, key, '', required.has(key), true, stepIndex);
    }
  }

  return {
    templateRef: template.templateRef,
    title: template.title,
    description: template.description || '',
    steps: (template.steps as Json[]).map((step, index) => ({
      index,
      title: step.title || `Step ${index + 1}`,
    })),
    fields,
    warnings: [...warnings],
    note: 'This is a questionnaire plan, not authorization or request validation. Re-fetch the live schema before submission.',
  };
}
