import { mongoToRows } from './mongoImport';
import {
  coordinateCatalog,
  coordinateTree,
  resolveConfig,
  resolveNaming,
  validateCoordinates,
} from './resolve';
import { NewNode, NodeRow } from './store';
import { seedEnterprise, seedNaming } from './testSeed';

/** Give imported nodes the ids the store would. */
function withIds(nodes: NewNode[]): NodeRow[] {
  const ids = new Map<string, number>();
  return nodes.map((n, i) => {
    ids.set(n.key, i + 1);
    return {
      id: i + 1,
      parentId: n.parentKey === null ? null : ids.get(n.parentKey)!,
      level: n.level,
      name: n.name,
      config: n.config,
    };
  });
}

const seed = mongoToRows(seedEnterprise, seedNaming);
const nodes = withIds(seed.nodes);
const naming = seed.naming;
const full = {
  space: 'core-infrastructure',
  network: 'backbone-net',
  region: 'us-east',
  island: 'compute-island-a',
  environment: 'production',
  project: 'payment-gateway',
};

describe('resolveConfig', () => {
  it('merges root to environment, deeper winning', () => {
    expect(resolveConfig(nodes, full)).toEqual({
      global_timeout_ms: 3000,
      monitoring_provider: 'datadog',
      space_policy_class: 'tier-1-governed',
      ntp_server: 'pool.ntp.org',
      dns_servers: ['10.0.0.1', '10.0.0.2'],
      aws_vpc_id: 'vpc-0a1b2c3d',
      cluster_size: 20,
      debug_mode: false,
    });
  });

  it('keeps the island value where the environment sets none', () => {
    expect(
      resolveConfig(nodes, { ...full, environment: 'staging' }).cluster_size,
    ).toBe(5);
  });

  it('is empty with no tree', () => {
    expect(resolveConfig([], full)).toEqual({});
  });

  it('stops descending at a name the tree does not have', () => {
    expect(resolveConfig(nodes, { ...full, network: 'nope' })).toEqual({
      global_timeout_ms: 3000,
      monitoring_provider: 'datadog',
      space_policy_class: 'tier-1-governed',
    });
  });

  it('resolves the branch the path names when a name repeats', () => {
    const edge = withIds(
      mongoToRows(
        {
          config: {},
          space: {
            s: {
              network: {
                core: {
                  region: { 'us-east': { config: { aws_vpc_id: 'vpc-core' } } },
                },
                edge: {
                  region: { 'us-east': { config: { aws_vpc_id: 'vpc-edge' } } },
                },
              },
            },
          },
        },
        {},
      ).nodes,
    );
    expect(coordinateCatalog(edge).region).toEqual(['us-east']);
    expect(
      resolveConfig(edge, { space: 's', network: 'edge', region: 'us-east' })
        .aws_vpc_id,
    ).toBe('vpc-edge');
  });
});

describe('coordinateCatalog / coordinateTree', () => {
  it('lists sorted values per level', () => {
    expect(coordinateCatalog(nodes)).toEqual({
      space: ['core-infrastructure'],
      network: ['backbone-net'],
      region: ['us-east'],
      island: ['compute-island-a'],
      environment: ['production', 'staging'],
    });
  });

  it('is empty arrays with no tree', () => {
    expect(coordinateCatalog([])).toEqual({
      space: [],
      network: [],
      region: [],
      island: [],
      environment: [],
    });
  });

  it('nests the tree with sorted environments at the leaf', () => {
    expect(coordinateTree(nodes)).toEqual({
      'core-infrastructure': {
        'backbone-net': {
          'us-east': { 'compute-island-a': ['production', 'staging'] },
        },
      },
    });
    expect(coordinateTree([])).toEqual({});
  });
});

describe('resolveNaming', () => {
  it('looks up each supplied level, {} for the rest', () => {
    expect(
      resolveNaming(naming, {
        network: 'backbone-net',
        environment: 'staging',
      }),
    ).toEqual({
      network: { host: 'bb', cname: 'net' },
      region: {},
      island: {},
      environment: { host: 'stg', cname: 'stage' },
      space: {},
    });
  });

  it('returns the whole dictionary with no level coordinate', () => {
    const all = resolveNaming(naming, { project: 'x' }) as Record<
      string,
      Record<string, unknown>
    >;
    expect(Object.keys(all).sort()).toEqual([
      'environment',
      'island',
      'network',
      'region',
      'space',
    ]);
    expect(all.environment).toEqual({
      staging: { host: 'stg', cname: 'stage' },
      production: { host: 'prd', cname: 'prod' },
    });
  });

  it('returns string tokens for a space', () => {
    expect(resolveNaming(naming, { space: 'tenant-alpha' }).space).toBe(
      'alpha.tenant.com',
    );
  });

  it('is empty with no naming data', () => {
    expect(resolveNaming([], {})).toEqual({});
    expect(resolveNaming([], { network: 'x' })).toEqual({});
  });
});

describe('validateCoordinates', () => {
  const allowed = {
    space: ['core-infrastructure'],
    network: [],
    region: [],
    island: [],
    environment: [],
    project: ['payment-gateway'],
  };

  it('reports a missing required coordinate', () => {
    const { region, ...rest } = full;
    expect(validateCoordinates(rest, allowed, true)).toEqual([
      {
        loc: ['query', 'region'],
        msg: 'Field required',
        type: 'missing',
        input: null,
      },
    ]);
  });

  it('rejects a value outside a populated allowlist, echoing it', () => {
    const issues = validateCoordinates(
      { ...full, project: 'intruder-app' },
      allowed,
      true,
    );
    expect(issues).toHaveLength(1);
    expect(issues[0].loc).toEqual(['query', 'project']);
    expect(issues[0].type).toBe('value_error');
    expect(issues[0].msg).toContain('intruder-app');
  });

  it('is permissive for an empty allowlist and for omitted values', () => {
    expect(
      validateCoordinates({ network: 'anything' }, allowed, false),
    ).toEqual([]);
    expect(validateCoordinates({}, allowed, false)).toEqual([]);
  });
});
