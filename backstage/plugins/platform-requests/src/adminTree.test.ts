import { resolvedAt } from './adminTree';
import { SEED_NODES } from './adminFixtures';

describe('resolvedAt', () => {
  it('says where each resolved value comes from and what it overrides', () => {
    const rows = resolvedAt(SEED_NODES, 7);
    expect(rows.find(r => r.key === 'cluster_size')).toEqual({
      key: 'cluster_size',
      value: 20,
      from: 'environment',
      overridden: true,
    });
    expect(rows.find(r => r.key === 'aws_vpc_id')).toEqual({
      key: 'aws_vpc_id',
      value: 'vpc-0a1b2c3d',
      from: 'region',
      overridden: false,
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
