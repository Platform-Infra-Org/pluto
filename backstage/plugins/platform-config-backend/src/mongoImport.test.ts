import { mongoToRows } from './mongoImport';
import { seedEnterprise, seedNaming } from './testSeed';

describe('mongoToRows', () => {
  it('maps the seed tree to one node per config', () => {
    const { nodes } = mongoToRows(seedEnterprise, seedNaming);
    expect(nodes.map(n => `${n.level}:${n.name}`)).toEqual([
      'root:',
      'space:core-infrastructure',
      'network:backbone-net',
      'region:us-east',
      'island:compute-island-a',
      'environment:staging',
      'environment:production',
    ]);
    expect(nodes.find(n => n.name === 'production')!.config).toEqual({
      cluster_size: 20,
      debug_mode: false,
    });
    expect(nodes[0].config).toEqual({
      global_timeout_ms: 3000,
      monitoring_provider: 'datadog',
    });
  });

  it('links every node to its parent', () => {
    const { nodes } = mongoToRows(seedEnterprise, seedNaming);
    const byKey = new Map(nodes.map(n => [n.key, n]));
    const prod = nodes.find(n => n.name === 'production')!;
    expect(byKey.get(prod.parentKey!)!.name).toBe('compute-island-a');
    expect(nodes[0].parentKey).toBeNull();
    // Parents always come before their children.
    const parentIndexes = nodes
      .map((n, i) => [nodes.findIndex(p => p.key === n.parentKey), i])
      .slice(1);
    expect(parentIndexes.every(([parent, child]) => parent < child)).toBe(true);
  });

  it('keeps naming tokens verbatim, including bare-string spaces', () => {
    const { naming } = mongoToRows(seedEnterprise, seedNaming);
    expect(naming).toContainEqual({
      level: 'space',
      name: 'tenant-alpha',
      tokens: 'alpha.tenant.com',
    });
    expect(naming).toContainEqual({
      level: 'network',
      name: 'backbone-net',
      tokens: { host: 'bb', cname: 'net' },
    });
    expect(naming).toHaveLength(7);
  });

  it('accepts a bare document as well as a jsonArray export', () => {
    const fromArray = mongoToRows(seedEnterprise, seedNaming);
    const fromDoc = mongoToRows(
      (seedEnterprise as unknown[])[0],
      (seedNaming as unknown[])[0],
    );
    expect(fromDoc).toEqual(fromArray);
  });

  it('throws naming the path on a node that is not an object', () => {
    expect(() => mongoToRows({ config: {}, space: { x: 5 } }, {})).toThrow(
      /space\/x/,
    );
  });
});
