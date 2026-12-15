import { pathTo, resolvedAt, treeRows } from './adminTree';
import { SEED_NODES } from './adminFixtures';

describe('resolvedAt', () => {
  it('says where each value comes from and what it replaced', () => {
    const rows = resolvedAt(SEED_NODES, 7);
    expect(rows.find(r => r.key === 'cluster_size')).toEqual({
      key: 'cluster_size',
      value: 20,
      from: 'environment',
      replaced: { value: 5, from: 'island' },
    });
    expect(rows.find(r => r.key === 'aws_vpc_id')).toEqual({
      key: 'aws_vpc_id',
      value: 'vpc-0a1b2c3d',
      from: 'region',
    });
    expect(rows.find(r => r.key === 'global_timeout_ms')!.from).toBe('root');
    expect(rows.map(r => r.key)).toEqual([...rows.map(r => r.key)].sort());
  });

  it('stops at the selected node', () => {
    const keys = resolvedAt(SEED_NODES, 4).map(r => r.key);
    expect(keys).toContain('aws_vpc_id');
    expect(keys).not.toContain('cluster_size');
  });
});

describe('pathTo', () => {
  it('lists root to node', () => {
    expect(pathTo(SEED_NODES, 7).map(n => n.level)).toEqual([
      'root',
      'space',
      'network',
      'region',
      'island',
      'environment',
    ]);
  });
});

describe('treeRows', () => {
  it('walks the tree depth-first by name, without the root', () => {
    expect(treeRows(SEED_NODES, '').map(r => [r.node.name, r.depth])).toEqual([
      ['core-infrastructure', 0],
      ['backbone-net', 1],
      ['us-east', 2],
      ['compute-island-a', 3],
      ['production', 4],
      ['staging', 4],
    ]);
  });

  it('hides what is under a collapsed node and says which nodes have children', () => {
    const rows = treeRows(SEED_NODES, '', new Set([2, 3]));
    expect(rows.map(r => [r.node.name, r.hasChildren])).toEqual([
      ['core-infrastructure', true],
      ['backbone-net', true],
      ['us-east', true],
    ]);
  });

  it('shows every match while filtering, collapsed or not', () => {
    expect(
      treeRows(SEED_NODES, 'stag', new Set()).map(r => r.node.name),
    ).toContain('staging');
  });

  it('keeps matches and the branch leading to them', () => {
    expect(treeRows(SEED_NODES, 'STAG').map(r => r.node.name)).toEqual([
      'core-infrastructure',
      'backbone-net',
      'us-east',
      'compute-island-a',
      'staging',
    ]);
    expect(treeRows(SEED_NODES, 'nothing-like-this')).toEqual([]);
  });
});
