import { SEED_NODES } from './adminFixtures';
import { Box, ENV_SIZE, PAD, topologyLayout } from './topologyLayout';
import { NodeView } from './platformConfigApi';

const inside = (child: Box, parent: Box) =>
  child.x >= PAD &&
  child.y >= PAD &&
  child.x + child.w <= parent.w - PAD &&
  child.y + child.h <= parent.h - PAD;

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** A root with one space holding `n` islands' worth of networks. */
function wide(n: number): NodeView[] {
  const nodes: NodeView[] = [
    { id: 1, parentId: null, level: 'root', name: '', config: {} },
    { id: 2, parentId: 1, level: 'space', name: 's', config: {} },
  ];
  for (let i = 0; i < n; i++) {
    nodes.push({
      id: 10 + i,
      parentId: 2,
      level: 'network',
      name: `n${i}`,
      config: {},
    });
  }
  return nodes;
}

describe('topologyLayout', () => {
  it('draws every node but the root, parents before children', () => {
    const boxes = topologyLayout(SEED_NODES);
    expect(boxes.map(b => b.node.name)).toEqual([
      'core-infrastructure',
      'backbone-net',
      'us-east',
      'compute-island-a',
      'production',
      'staging',
    ]);
    const parentFirst = boxes.every(
      (b, i) => !b.parentId || boxes.findIndex(p => p.id === b.parentId) < i,
    );
    expect(parentFirst).toBe(true);
    expect(boxes[0].parentId).toBeUndefined();
  });

  it('draws environments as fixed-size nodes and the rest as groups around them', () => {
    const boxes = topologyLayout(SEED_NODES);
    const byName = new Map(boxes.map(b => [b.node.name, b]));
    expect(byName.get('production')).toMatchObject({
      w: ENV_SIZE,
      h: ENV_SIZE,
    });
    for (const b of boxes.filter(x => x.parentId)) {
      expect(inside(b, boxes.find(p => p.id === b.parentId)!)).toBe(true);
    }
    expect(overlap(byName.get('production')!, byName.get('staging')!)).toBe(
      false,
    );
  });

  it('wraps many children into a grid rather than one long row', () => {
    const boxes = topologyLayout(wide(9));
    const networks = boxes.filter(b => b.node.level === 'network');
    expect(new Set(networks.map(b => b.x)).size).toBe(3);
    expect(new Set(networks.map(b => b.y)).size).toBe(3);
    for (let i = 0; i < networks.length; i++) {
      for (let j = i + 1; j < networks.length; j++) {
        expect(overlap(networks[i], networks[j])).toBe(false);
      }
    }
  });

  it('places spaces side by side without overlap', () => {
    const nodes: NodeView[] = [
      ...SEED_NODES,
      { id: 50, parentId: 1, level: 'space', name: 'tenant-alpha', config: {} },
    ];
    const spaces = topologyLayout(nodes).filter(b => !b.parentId);
    expect(spaces).toHaveLength(2);
    expect(overlap(spaces[0], spaces[1])).toBe(false);
  });

  it('is empty without a tree', () => {
    expect(topologyLayout([])).toEqual([]);
  });
});
