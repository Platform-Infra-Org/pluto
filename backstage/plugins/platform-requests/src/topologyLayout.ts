import { NodeView } from './platformConfigApi';

/** An environment: the circle plus its name pill underneath. */
export const ENV_SIZE = 112;
/** Inner padding of a group, and the gap between siblings. */
export const PAD = 24;
export const GAP = 24;
/** Room for a group's label along its bottom edge (OpenShift style). */
export const LABEL = 30;
const MIN_GROUP = { w: 180, h: 90 };
const SPACE_GAP = 60;

export type Box = {
  id: string;
  node: NodeView;
  /** The enclosing group; positions are relative to it (React Flow's model). */
  parentId?: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

type Sized = { node: NodeView; w: number; h: number; kids: Sized[] };

/** Lay `items` out in a grid; returns their offsets and the grid's size. */
function grid(items: { w: number; h: number }[], cols: number, gap: number) {
  const colW: number[] = [];
  const rowH: number[] = [];
  items.forEach((it, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    colW[c] = Math.max(colW[c] ?? 0, it.w);
    rowH[r] = Math.max(rowH[r] ?? 0, it.h);
  });
  const offset = (sizes: number[], i: number) =>
    sizes.slice(0, i).reduce((a, b) => a + b + gap, 0);
  return {
    at: items.map((_, i) => ({
      x: offset(colW, i % cols),
      y: offset(rowH, Math.floor(i / cols)),
    })),
    w: colW.reduce((a, b) => a + b, 0) + gap * Math.max(colW.length - 1, 0),
    h: rowH.reduce((a, b) => a + b, 0) + gap * Math.max(rowH.length - 1, 0),
  };
}

/**
 * Nested boxes for the coordinate tree, OpenShift-topology style: spaces,
 * networks, regions and islands are groups drawn around their children;
 * environments are fixed-size nodes. Sizes are computed bottom-up, children
 * wrap into a roughly square grid so a wide level stays readable, and the
 * result lists parents before children, as React Flow requires.
 */
export function topologyLayout(nodes: NodeView[]): Box[] {
  const children = (id: number) =>
    nodes
      .filter(n => n.parentId === id)
      .sort((a, b) => a.name.localeCompare(b.name));

  const size = (node: NodeView): Sized => {
    if (node.level === 'environment') {
      return { node, w: ENV_SIZE, h: ENV_SIZE, kids: [] };
    }
    const kids = children(node.id).map(size);
    if (!kids.length) return { node, ...MIN_GROUP, kids };
    const g = grid(kids, Math.ceil(Math.sqrt(kids.length)), GAP);
    return {
      node,
      w: Math.max(MIN_GROUP.w, g.w + 2 * PAD),
      h: g.h + 2 * PAD + LABEL,
      kids,
    };
  };

  const boxes: Box[] = [];
  const place = (s: Sized, x: number, y: number, parentId?: string) => {
    const id = String(s.node.id);
    boxes.push({ id, node: s.node, parentId, x, y, w: s.w, h: s.h });
    if (!s.kids.length) return;
    const g = grid(s.kids, Math.ceil(Math.sqrt(s.kids.length)), GAP);
    s.kids.forEach((k, i) => place(k, PAD + g.at[i].x, PAD + g.at[i].y, id));
  };

  const root = nodes.find(n => n.level === 'root');
  if (!root) return [];
  let x = 0;
  for (const space of children(root.id).map(size)) {
    place(space, x, 0);
    x += space.w + SPACE_GAP;
  }
  return boxes;
}
