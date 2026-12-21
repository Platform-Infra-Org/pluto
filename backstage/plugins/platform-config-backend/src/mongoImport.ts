import { LEVELS, NamingRow, NewNode } from './store';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** `mongoexport --jsonArray` wraps the one document in an array; accept both. */
function unwrap(doc: unknown): Record<string, unknown> {
  const d = Array.isArray(doc) ? doc[0] : doc;
  return isRecord(d) ? d : {};
}

/**
 * config-api's two Mongo documents → rows.
 *
 * The enterprise document nests `{ config, <childLevel>: { name: node } }`
 * from the root down to environments; each node becomes one row, parents
 * first. The naming document is already flat: `level → name → tokens`.
 */
export function mongoToRows(
  enterprise: unknown,
  naming: unknown,
): { nodes: NewNode[]; naming: NamingRow[] } {
  const nodes: NewNode[] = [];

  const walk = (
    node: Record<string, unknown>,
    depth: number,
    key: string,
    parentKey: string | null,
    name: string,
  ) => {
    nodes.push({
      key,
      parentKey,
      level: depth === 0 ? 'root' : LEVELS[depth - 1],
      name,
      config: isRecord(node.config) ? node.config : {},
    });
    const childLevel = LEVELS[depth];
    if (!childLevel || node[childLevel] === undefined) return;
    if (!isRecord(node[childLevel])) {
      throw new Error(
        `'${key ? `${key}/` : ''}${childLevel}' is not an object`,
      );
    }
    for (const [childName, child] of Object.entries(node[childLevel])) {
      const childKey = `${key ? `${key}/` : ''}${childLevel}/${childName}`;
      if (!isRecord(child)) {
        throw new Error(`'${childKey}' is not an object`);
      }
      walk(child, depth + 1, childKey, key, childName);
    }
  };
  walk(unwrap(enterprise), 0, '', null, '');

  const namingDoc = unwrap(naming);
  const namingRows: NamingRow[] = [];
  for (const level of LEVELS) {
    const map = namingDoc[level];
    if (!isRecord(map)) continue;
    for (const [name, tokens] of Object.entries(map)) {
      namingRows.push({ level, name, tokens });
    }
  }
  return { nodes, naming: namingRows };
}
