import { islandLocations } from './locations';
import { NodeRow } from './store';

let n = 0;
const node = (
  level: NodeRow['level'],
  name: string,
  parentId: number | null,
): NodeRow => ({ id: ++n, parentId, level, name, config: {} });

const chain = (space: string, net: string, region: string, island: string) => {
  const s = node('space', space, null);
  const w = node('network', net, s.id);
  const r = node('region', region, w.id);
  return [s, w, r, node('island', island, r.id)];
};

describe('islandLocations', () => {
  it('labels region › island', () => {
    expect(
      islandLocations(
        chain(
          'core-infrastructure',
          'backbone-net',
          'us-east',
          'compute-island-a',
        ),
      ),
    ).toMatchObject([
      {
        path: 'core-infrastructure/backbone-net/us-east/compute-island-a',
        label: 'us-east › compute-island-a',
        space: 'core-infrastructure',
        network: 'backbone-net',
        region: 'us-east',
        island: 'compute-island-a',
      },
    ]);
  });

  it('labels noIsland as just the region', () => {
    expect(
      islandLocations(chain('sandbox', 'lab-net', 'us-west', 'noIsland'))[0]
        .label,
    ).toBe('us-west');
  });

  it('disambiguates colliding labels with the network', () => {
    const nodes = [
      ...chain('s', 'backbone-net', 'us-east', 'x'),
      ...chain('s', 'mgmt-net', 'us-east', 'x'),
      ...chain('s', 'backbone-net', 'us-east', 'y'),
    ];
    expect(islandLocations(nodes).map(l => l.label)).toEqual([
      'us-east › x (backbone-net)',
      'us-east › x (mgmt-net)',
      'us-east › y',
    ]);
  });

  it('adds the space when the network still collides', () => {
    const nodes = [
      ...chain('prod', 'backbone-net', 'us-east', 'x'),
      ...chain('lab', 'backbone-net', 'us-east', 'x'),
      ...chain('lab', 'mgmt-net', 'us-east', 'x'),
    ];
    const labels = islandLocations(nodes).map(l => l.label);
    expect(new Set(labels).size).toBe(3);
    expect(labels).toEqual([
      'us-east › x (backbone-net, lab)',
      'us-east › x (backbone-net, prod)',
      'us-east › x (mgmt-net)',
    ]);
  });

  it('returns [] without islands', () => {
    expect(islandLocations([])).toEqual([]);
  });
});
