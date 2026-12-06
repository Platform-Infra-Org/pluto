import { Level, NodeView } from './platformConfigApi';

export type TreeNode = NodeView & { children: TreeNode[] };

/** The spaces (children of the root), each with its subtree, sorted by name. */
export function buildTree(nodes: NodeView[]): TreeNode[] {
  const children = (parentId: number): TreeNode[] =>
    nodes
      .filter(n => n.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(n => ({ ...n, children: children(n.id) }));
  const root = nodes.find(n => n.level === 'root');
  return root ? children(root.id) : [];
}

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
