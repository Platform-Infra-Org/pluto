import { Level, NodeView } from './platformConfigApi';

export type ResolvedRow = {
  key: string;
  value: unknown;
  /** The level whose config set the value that wins. */
  from: Level;
  /** The shallower value this one overrides, if any. */
  replaced?: { value: unknown; from: Level };
};

/** Root to `id`, inclusive. */
export function pathTo(nodes: NodeView[], id: number): NodeView[] {
  const path: NodeView[] = [];
  for (
    let n = nodes.find(x => x.id === id);
    n;
    n = nodes.find(x => x.id === n!.parentId)
  ) {
    path.unshift(n);
  }
  return path;
}

/**
 * The config a caller resolving to this node gets — the same root-to-node
 * cascade as the API — with the provenance of every key. Sorted by key.
 */
export function resolvedAt(nodes: NodeView[], id: number): ResolvedRow[] {
  const rows = new Map<string, ResolvedRow>();
  for (const node of pathTo(nodes, id)) {
    for (const [key, value] of Object.entries(node.config)) {
      const prev = rows.get(key);
      rows.set(key, {
        key,
        value,
        from: node.level,
        ...(prev && { replaced: { value: prev.value, from: prev.from } }),
      });
    }
  }
  return [...rows.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export type TreeRow = { node: NodeView; depth: number; hasChildren: boolean };

/**
 * The tree as an indented list: depth-first, siblings by name, root left out.
 * With `expanded`, children show only under expanded nodes. A filter keeps
 * nodes whose name contains it plus the branch above them, and while
 * filtering every match shows, expanded or not.
 */
export function treeRows(
  nodes: NodeView[],
  filter: string,
  expanded?: Set<number>,
): TreeRow[] {
  const q = filter.trim().toLowerCase();
  const childrenOf = (id: number) =>
    nodes
      .filter(n => n.parentId === id)
      .sort((a, b) => a.name.localeCompare(b.name));
  const out: TreeRow[] = [];
  const walk = (parentId: number, depth: number): boolean => {
    let any = false;
    for (const node of childrenOf(parentId)) {
      const kids = childrenOf(node.id);
      const at = out.length;
      out.push({ node, depth, hasChildren: kids.length > 0 });
      const open = q !== '' || !expanded || expanded.has(node.id);
      const below = open && walk(node.id, depth + 1);
      if (below || node.name.toLowerCase().includes(q)) any = true;
      else out.length = at; // nothing here or below matches: drop the branch
    }
    return any;
  };
  const root = nodes.find(n => n.level === 'root');
  if (root) walk(root.id, 0);
  return out;
}
