import { filterResources } from './ResourcesPage';

const now = Date.parse('2026-12-15T12:00:00Z');
const rows = [
  {
    name: 'new-db',
    type: 'postgres',
    owner: 'group:default/a',
    createdAt: '2026-12-15T08:00:00Z',
  },
  {
    name: 'week-vm',
    type: 'linux-vm',
    owner: 'group:default/b',
    createdAt: '2026-12-10T08:00:00Z',
    description: 'Checkout node',
  },
  {
    name: 'old-vm',
    type: 'linux-vm',
    owner: 'group:default/a',
    createdAt: '2026-10-01T08:00:00Z',
  },
  { name: 'undated', type: 'redis', owner: 'group:default/a' },
];
const all = { q: '', owner: '', type: '', created: '', sort: 'newest' };
const names = (f: Partial<typeof all>) =>
  filterResources(rows, { ...all, ...f }, now).map(r => r.name);

describe('filterResources', () => {
  it('searches name and description, case-insensitive', () => {
    expect(names({ q: 'CHECKOUT' })).toEqual(['week-vm']);
    expect(names({ q: 'vm' })).toEqual(['week-vm', 'old-vm']);
  });
  it('filters by owner and type', () => {
    expect(names({ owner: 'group:default/a', type: 'linux-vm' })).toEqual([
      'old-vm',
    ]);
  });
  it('filters by created range and drops undated rows', () => {
    expect(names({ created: '1d' })).toEqual(['new-db']);
    expect(names({ created: '7d' })).toEqual(['new-db', 'week-vm']);
    expect(names({ created: '365d' })).toEqual(['new-db', 'week-vm', 'old-vm']);
  });
  it('sorts oldest first with undated last, or by name', () => {
    expect(names({ sort: 'oldest' })).toEqual([
      'old-vm',
      'week-vm',
      'new-db',
      'undated',
    ]);
    expect(names({ sort: 'name' })).toEqual([
      'new-db',
      'old-vm',
      'undated',
      'week-vm',
    ]);
  });
});
