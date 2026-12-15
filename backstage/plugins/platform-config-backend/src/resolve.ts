import {
  CoordinateLevel,
  Coordinates,
  LEVELS,
  NamingRow,
  NodeRow,
} from './store';

/** Fields in the order config-api reports them. */
const FIELDS = [...LEVELS, 'project'] as const;

function childOf(nodes: NodeRow[], parentId: number, name?: string) {
  return nodes.find(n => n.parentId === parentId && n.name === name);
}

/**
 * Merge `config` root → space → network → region → island → environment,
 * deeper layers winning (a shallow merge, as config-api's `dict.update`).
 * A name the tree lacks contributes nothing and ends the descent.
 */
export function resolveConfig(
  nodes: NodeRow[],
  c: Coordinates,
): Record<string, unknown> {
  let node = nodes.find(n => n.level === 'root');
  const result: Record<string, unknown> = { ...node?.config };
  for (const level of LEVELS) {
    node = node && childOf(nodes, node.id, c[level]);
    if (!node) break;
    Object.assign(result, node.config);
  }
  return result;
}

/** Every value per level, de-duplicated across branches, sorted. */
export function coordinateCatalog(
  nodes: NodeRow[],
): Record<CoordinateLevel, string[]> {
  const catalog = Object.fromEntries(
    LEVELS.map(level => [
      level,
      [
        ...new Set(nodes.filter(n => n.level === level).map(n => n.name)),
      ].sort(),
    ]),
  );
  return catalog as Record<CoordinateLevel, string[]>;
}

/** `{ space: { network: { region: { island: [env, …sorted] } } } }`. */
export function coordinateTree(nodes: NodeRow[]): Record<string, unknown> {
  const build = (parentId: number, depth: number): unknown => {
    const children = nodes.filter(n => n.parentId === parentId);
    if (depth === LEVELS.length - 1) return children.map(n => n.name).sort();
    return Object.fromEntries(
      children.map(n => [n.name, build(n.id, depth + 1)]),
    );
  };
  const root = nodes.find(n => n.level === 'root');
  return root ? (build(root.id, 0) as Record<string, unknown>) : {};
}

/**
 * Naming tokens for the supplied coordinates, `{}` per level not found. With
 * no level coordinate at all (project does not count), the whole dictionary.
 */
export function resolveNaming(
  rows: NamingRow[],
  c: Coordinates,
): Record<string, unknown> {
  if (!rows.length) return {};
  const tokens = (level: CoordinateLevel, name: string) =>
    rows.find(r => r.level === level && r.name === name)?.tokens;

  if (!LEVELS.some(level => c[level])) {
    return Object.fromEntries(
      LEVELS.map(level => [
        level,
        Object.fromEntries(
          rows.filter(r => r.level === level).map(r => [r.name, r.tokens]),
        ),
      ]),
    );
  }
  return Object.fromEntries(
    LEVELS.map(level => [level, (c[level] && tokens(level, c[level]!)) ?? {}]),
  );
}

export type ValidationIssue = {
  loc: ['query', string];
  msg: string;
  type: string;
  input: unknown;
};

/**
 * config-api's coordinate rules: a missing value is an error only when
 * `required`; a supplied value must be in its level's allowlist, unless that
 * allowlist is empty (nothing loaded yet — permissive, as config-api was).
 */
export function validateCoordinates(
  c: Coordinates,
  allowed: Record<string, string[]>,
  required: boolean,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const field of FIELDS) {
    const value = c[field];
    if (!value) {
      if (required) {
        issues.push({
          loc: ['query', field],
          msg: 'Field required',
          type: 'missing',
          input: null,
        });
      }
      continue;
    }
    const allow = allowed[field] ?? [];
    if (allow.length && !allow.includes(value)) {
      issues.push({
        loc: ['query', field],
        msg: `Value error, '${value}' is not a valid ${field}`,
        type: 'value_error',
        input: value,
      });
    }
  }
  return issues;
}
