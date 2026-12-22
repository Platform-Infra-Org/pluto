/**
 * Strict, read-only adapters for Backstage DynamicSelect responses.
 *
 * Accepted tree shapes (real shape must still be smoke-tested):
 *   [{value, label, children:[...]}]
 *   {spaces:[{value, label, networks:[...]}]}
 *   {spaceA:{networkA:{regionA:{islandA:{environmentA:{}}}}}}
 *   {spaces:{spaceA:{networks:{networkA:{...}}}}}
 *
 * Never synthesizes network requests, URLs, schema fields or option values.
 * Does not cross from one parent node to a sibling branch.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
type Option = { value: string; label: string };
type Entry = Option & { child: Json };

const isObject = (v: unknown): v is Record<string, Json> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const scalar = (v: unknown): v is string | number =>
  typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));
const NODE_LIMIT = 1000;
const PATH = /^[a-zA-Z_][a-zA-Z0-9_-]*(\.[a-zA-Z_][a-zA-Z0-9_-]*)*$/;
const forbidden = new Set(['__proto__', 'prototype', 'constructor']);
const safeKeys = (o: object) => Object.keys(o).filter(k => !forbidden.has(k));

export function readDotPath(obj: Json, dotted: unknown): Json {
  if (!dotted || typeof dotted !== 'string') return obj;
  if (!PATH.test(dotted) || dotted.split('.').some(p => forbidden.has(p))) {
    throw new Error('Invalid schema-declared treePath');
  }
  return dotted
    .split('.')
    .reduce(
      (value, key) =>
        value && Object.prototype.hasOwnProperty.call(value, key)
          ? value[key]
          : undefined,
      obj,
    );
}

function keyForLevel(level: string) {
  return [
    ...new Set([
      level,
      `${level}s`,
      level === 'category' ? 'categories' : level,
    ]),
  ];
}

/** Try removing known structural wrappers, but never choose an arbitrary data branch. */
function unwrap(input: Json, level: string): Json {
  let value = input;
  for (let depth = 0; depth < 6; depth++) {
    if (!isObject(value)) return value;
    const current = value;
    const keys = safeKeys(current);
    const wrappers = [
      ...keyForLevel(level),
      'options',
      'items',
      'results',
      'nodes',
      'values',
      'data',
    ];
    const matching = wrappers.filter(k =>
      Object.prototype.hasOwnProperty.call(current, k),
    );
    if (matching.length === 0) return current;
    // Keyed values can contain a data key; only unwrap when it's a clear container.
    const chosen =
      matching.find(k => keys.length === 1 && k === keys[0]) ??
      matching.find(
        k =>
          keyForLevel(level).includes(k) &&
          (Array.isArray(current[k]) || isObject(current[k])),
      );
    if (!chosen) return current;
    value = current[chosen];
  }
  throw new Error('DynamicSelect wrapper nesting exceeds supported depth');
}

function parseItem(item: Json, level: string): Entry {
  if (scalar(item))
    return { value: String(item), label: String(item), child: undefined };
  if (!isObject(item)) throw new Error('Unsupported DynamicSelect option type');
  let value =
    item.value ??
    item.id ??
    item.key ??
    item.name ??
    item.code ??
    item.slug ??
    item[level];
  let child: Json = item;
  const explicitIdentity = [
    'value',
    'id',
    'key',
    'name',
    'code',
    'slug',
    level,
  ].some(key => Object.prototype.hasOwnProperty.call(item, key));
  if (explicitIdentity && !scalar(value))
    throw new Error('DynamicSelect option has no scalar value/id/key/name');
  if (!scalar(value)) {
    const keys = safeKeys(item);
    if (keys.length === 1) {
      value = keys[0];
      child = item[keys[0]];
    }
  }
  if (!scalar(value))
    throw new Error('DynamicSelect option has no scalar value/id/key/name');
  const label =
    item.label ?? item.title ?? item.displayName ?? item.name ?? value;
  if (!scalar(label))
    throw new Error('DynamicSelect label must be text or a number');
  return { value: String(value), label: String(label), child };
}

/** Parse a list or keyed dictionary into labelled entries retaining their children. */
function asEntries(payload: Json, level: string): Entry[] | null {
  const data = unwrap(payload, level);
  let entries: Entry[];
  if (Array.isArray(data)) entries = data.map(item => parseItem(item, level));
  else if (isObject(data)) {
    const keys = safeKeys(data);
    if (keys.length > NODE_LIMIT)
      throw new Error('Too many dynamic option nodes');
    // A keyed map: the keys are option values; their values are branch payloads.
    entries = keys.map(key => {
      const branch = data[key];
      let branchLabel: string | number = key;
      if (isObject(branch) && scalar(branch.label)) branchLabel = branch.label;
      else if (scalar(branch)) branchLabel = branch;
      return { value: String(key), label: String(branchLabel), child: branch };
    });
  } else return null;
  if (entries.length > NODE_LIMIT)
    throw new Error('Too many dynamic option nodes');
  const seen = new Set<string>();
  return entries.map(({ value, label, child }) => {
    if (!value || value.length > 200 || seen.has(value))
      throw new Error('Invalid or duplicate DynamicSelect option value');
    seen.add(value);
    return { value, label: label.slice(0, 300), child };
  });
}

function childrenOf(node: Json, nextLevel: string): Json {
  if (Array.isArray(node) || scalar(node)) return node;
  if (!isObject(node)) return undefined;
  const levels = keyForLevel(nextLevel);
  const choices = [
    ...levels,
    'children',
    'options',
    'items',
    'nodes',
    'values',
  ];
  for (const key of choices) {
    if (Object.prototype.hasOwnProperty.call(node, key)) return node[key];
  }
  // A keyed hierarchy is already a dictionary of next-level values.
  // Strip labels/metadata only, not unknown children that we cannot interpret.
  const meta = new Set([
    'value',
    'label',
    'id',
    'key',
    'name',
    'title',
    'description',
  ]);
  const rest = Object.fromEntries(
    Object.entries(node).filter(
      ([key]) => !meta.has(key) && !forbidden.has(key),
    ),
  );
  if (Object.keys(rest).length) return rest;
  return undefined;
}

export function normalizeFlatOptions(
  response: Json,
  { fieldName = '' }: { fieldName?: string } = {},
): Option[] {
  const level = fieldName.split('.').at(-1) || 'options';
  const entries = asEntries(response, level);
  if (!entries)
    throw new Error(
      `Unsupported DynamicSelect response for ${fieldName}; inspect the local shape`,
    );
  return entries.map(({ value, label }) => ({ value, label }));
}

type Missing = { missingDependency: string; options: [] };

function resolveFlatRecords(
  root: Json,
  pathChain: string[],
  selections: Record<string, Json>,
): Option[] | Missing | null {
  if (!Array.isArray(root) || !root.length || !isObject(root[0])) return null;
  const names = pathChain.map(x => x.split('.').at(-1) as string);
  if (!names.every(x => scalar(root[0][x]))) return null;
  if (root.length > NODE_LIMIT) throw new Error('Too many coordinate records');
  const target = names.at(-1) as string;
  const parents = names.slice(0, -1);
  for (let i = 0; i < parents.length; i++) {
    if (!scalar(selections[pathChain[i]]))
      return { missingDependency: pathChain[i], options: [] };
  }
  const filtered = root.filter(
    row =>
      isObject(row) &&
      parents.every(
        (name, i) =>
          scalar(row[name]) &&
          String(row[name]) === String(selections[pathChain[i]]),
      ),
  );
  const options: Option[] = [];
  const seen = new Set<string>();
  for (const row of filtered) {
    if (!scalar(row[target])) continue;
    const value = String(row[target]);
    if (value.length > 200) throw new Error('Invalid DynamicSelect value');
    if (seen.has(value)) continue;
    const labelValue =
      row[`${target}Label`] ?? row[`${target}_label`] ?? row[target];
    if (!scalar(labelValue)) throw new Error('Invalid DynamicSelect label');
    seen.add(value);
    options.push({ value, label: String(labelValue).slice(0, 300) });
  }
  return options;
}

export function resolveHierarchicalOptions(
  root: Json,
  pathChain: string[],
  selections: Record<string, Json>,
): Option[] | Missing {
  if (
    !Array.isArray(pathChain) ||
    pathChain.length === 0 ||
    pathChain.length > 12 ||
    !pathChain.every(
      p =>
        typeof p === 'string' &&
        PATH.test(p) &&
        !p.split('.').some(x => forbidden.has(x)),
    )
  ) {
    throw new Error('Invalid dependency chain');
  }
  const rows = resolveFlatRecords(root, pathChain, selections);
  if (rows !== null) return rows;
  let node = root;
  for (let i = 0; i < pathChain.length; i++) {
    const level = pathChain[i].split('.').at(-1) as string;
    const entries = asEntries(node, level);
    if (!entries)
      throw new Error(
        `Unsupported DynamicSelect tree structure at ${pathChain[i]}; inspect local shape`,
      );
    const options = entries.map(({ value, label }) => ({ value, label }));
    if (i === pathChain.length - 1) return options;
    const parent = selections[pathChain[i]];
    if (!scalar(parent))
      return { missingDependency: pathChain[i], options: [] };
    const match = entries.find(x => x.value === String(parent));
    if (!match)
      throw new Error(
        `Selected ${pathChain[i]} is not valid for the current parent`,
      );
    const next = pathChain[i + 1].split('.').at(-1) as string;
    node = childrenOf(match.child, next);
    if (node === undefined)
      throw new Error(
        `Tree contains no ${next} branch for selected ${pathChain[i]}`,
      );
  }
  throw new Error('Could not resolve DynamicSelect tree');
}

type Shape = {
  type: string;
  length?: number;
  first?: Shape;
  keyCount?: number;
  structuralKeys?: string[];
  firstValue?: Shape;
};

/** Structural report only. Never include identifiers, labels, or example values. */
export function inspectShape(input: unknown): Shape {
  const describe = (value: unknown, depth = 0): Shape => {
    if (Array.isArray(value)) {
      return {
        type: 'array',
        length: value.length,
        first:
          depth < 4 && value.length ? describe(value[0], depth + 1) : undefined,
      };
    }
    if (isObject(value)) {
      const keys = safeKeys(value);
      const known = new Set([
        'coordinates',
        'options',
        'items',
        'data',
        'results',
        'values',
        'children',
        'nodes',
        'spaces',
        'networks',
        'regions',
        'islands',
        'environments',
        'space',
        'network',
        'region',
        'island',
        'environment',
        'value',
        'id',
        'name',
        'label',
        'title',
      ]);
      return {
        type: 'object',
        keyCount: keys.length,
        structuralKeys: keys.filter(k => known.has(k)).slice(0, 20),
        // Inspect the first value's type only: an internal identifier must NOT be logged.
        firstValue:
          depth < 4 && keys.length
            ? describe(value[keys[0]], depth + 1)
            : undefined,
      };
    }
    return { type: value === null ? 'null' : typeof value };
  };
  return describe(input);
}
