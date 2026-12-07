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

/**
 * The tree as an indented list: depth-first, siblings by name, root left out.
 * A filter keeps nodes whose name contains it, plus the branch above them.
 */
export function treeRows(
  nodes: NodeView[],
  filter: string,
): { node: NodeView; depth: number }[] {
  const q = filter.trim().toLowerCase();
  const out: { node: NodeView; depth: number }[] = [];
  const walk = (parentId: number, depth: number): boolean => {
    let any = false;
    const kids = nodes
      .filter(n => n.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const node of kids) {
      const at = out.length;
      out.push({ node, depth });
      const below = walk(node.id, depth + 1);
      if (below || node.name.toLowerCase().includes(q)) any = true;
      else out.length = at; // nothing here or below matches: drop the branch
    }
    return any;
  };
  const root = nodes.find(n => n.level === 'root');
  if (root) walk(root.id, 0);
  return out;
}
