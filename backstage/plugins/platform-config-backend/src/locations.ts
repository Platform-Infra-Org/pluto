import { NodeRow } from './store';

export type Location = {
  path: string;
  label: string;
  space: string;
  network: string;
  region: string;
  island: string;
};

/** Every island as a location (space/network/region/island), sorted by label. */
export function islandLocations(nodes: NodeRow[]): Location[] {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const locs: Location[] = [];
  for (const isl of nodes.filter(n => n.level === 'island')) {
    const names: string[] = [isl.name];
    let cur: NodeRow | undefined = isl;
    for (let i = 0; i < 3; i++) {
      cur = cur.parentId === null ? undefined : byId.get(cur.parentId);
      if (!cur) break;
      names.unshift(cur.name);
    }
    if (names.length !== 4) continue;
    const [space, network, region, island] = names;
    locs.push({
      path: names.join('/'),
      label: island === 'noIsland' ? region : `${region} › ${island}`,
      space,
      network,
      region,
      island,
    });
  }
  // Labels key the `{label: path}` map every picker reads, so a duplicate
  // would silently drop a location. Each pass only touches labels that still
  // collide; the path is unique, so the last pass always settles it.
  const base = new Map(locs.map(l => [l, l.label]));
  disambiguate(locs, l => `${base.get(l)} (${l.network})`);
  disambiguate(locs, l => `${base.get(l)} (${l.network}, ${l.space})`);
  disambiguate(locs, l => l.path);
  return locs.sort((a, b) => a.label.localeCompare(b.label));
}

function disambiguate(locs: Location[], relabel: (l: Location) => string) {
  const counts = new Map<string, number>();
  for (const l of locs) counts.set(l.label, (counts.get(l.label) ?? 0) + 1);
  for (const l of locs) if (counts.get(l.label)! > 1) l.label = relabel(l);
}
