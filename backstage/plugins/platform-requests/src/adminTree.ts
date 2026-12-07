import { Level, NodeView } from './platformConfigApi';

export type ResolvedRow = {
  key: string;
  value: unknown;
  /** The level whose config set the value that wins. */
  from: Level;
  /** A shallower level set this key too, and lost. */
  overridden: boolean;
};

/**
 * The config a caller resolving to this node gets — the same root-to-node
 * cascade as the API — with the provenance of every key. Sorted by key.
 */
export function resolvedAt(nodes: NodeView[], id: number): ResolvedRow[] {
  const path: NodeView[] = [];
  for (
    let n = nodes.find(x => x.id === id);
    n;
    n = nodes.find(x => x.id === n!.parentId)
  ) {
    path.unshift(n);
  }
  const rows = new Map<string, ResolvedRow>();
  for (const node of path) {
    for (const [key, value] of Object.entries(node.config)) {
      rows.set(key, {
        key,
        value,
        from: node.level,
        overridden: rows.has(key),
      });
    }
  }
  return [...rows.values()].sort((a, b) => a.key.localeCompare(b.key));
}
