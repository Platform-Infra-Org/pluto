import { useEffect, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import { Badge, Button, Card, CardBody } from '@internal/plugin-platform-ui';
import { platformConfigApiRef, QuotaRow } from '../../platformConfigApi';
import { AdminSubPage } from './AdminChrome';

const KEYS = [
  ['cpuCores', 'CPU'],
  ['memoryGib', 'Memory'],
  ['storageGib', 'Storage'],
] as const;

const rowKey = (r: { project: string; location: string }) =>
  `${r.project}|${r.location}`;

const syncedAgo = (at: string | null) =>
  at
    ? `${Math.max(
        0,
        Math.round((Date.now() - Date.parse(at)) / 60000),
      )} min ago`
    : '—';

type Note = { text: string; error?: boolean };
type Draft = Record<string, string>;

function Row({
  row,
  draft,
  note,
  onDraft,
  onNote,
  onSaved,
}: {
  row: QuotaRow;
  draft: Draft;
  note?: Note;
  onDraft: (d: Draft) => void;
  onNote: (n?: Note) => void;
  onSaved: (r: QuotaRow) => void;
}) {
  const api = useApi(platformConfigApiRef);
  const saved = note !== undefined && !note.error;
  // The button says "✓ Saved" for a moment, then goes back to "Save".
  useEffect(() => {
    if (!saved) return undefined;
    const t = setTimeout(() => onNote(undefined), 2000);
    return () => clearTimeout(t);
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    // An empty box shows a faint 0 and means 0.
    const nums = KEYS.map(([k]) => [k, Number(draft[k] || 0)] as const);
    if (
      nums.some(([, n]) => !Number.isInteger(n) || n < 0 || n > 2147483647)
    ) {
      onNote({
        text: 'Limits must be whole numbers from 0 to 2147483647',
        error: true,
      });
      return;
    }
    const limits = Object.fromEntries(nums) as QuotaRow['limits'];
    try {
      const res = await api.setQuota({
        project: row.project,
        location: row.location,
        ...limits,
      });
      onSaved({ ...row, ...res, limits: res.limits ?? limits });
      onNote({ text: 'Saved' });
    } catch (e) {
      onNote({ text: String((e as Error).message ?? e), error: true });
    }
  };
  return (
    <tr>
      <td>{row.project}</td>
      <td>
        {row.label ?? row.location}
        {row.stale && (
          <>
            {' '}
            <Badge tone="warning">location removed</Badge>
          </>
        )}
      </td>
      {KEYS.map(([k, name]) => (
        <td key={k}>
          <input
            className="sc-input"
            type="number"
            min={0}
            step={1}
            aria-label={`${name} limit`}
            // A 0 shows as a faint placeholder, so typing doesn't append to it.
            placeholder="0"
            value={draft[k] === '0' ? '' : draft[k]}
            onChange={e => {
              onDraft({ ...draft, [k]: e.target.value });
              onNote(undefined);
            }}
          />
          <div className="sc-muted">used {row.used[k] ?? '—'}</div>
        </td>
      ))}
      <td>{syncedAgo(row.used.syncedAt)}</td>
      <td>
        <Button className="sc-quota-save" onClick={save}>
          {saved ? '✓ Saved' : 'Save'}
        </Button>
        {note?.error && (
          <div role="status">
            <Badge tone="destructive">{note.text}</Badge>
          </div>
        )}
      </td>
    </tr>
  );
}

/**
 * Every project × location, so an admin sees the default-0 quotas too, not
 * only the ones someone has saved. Saved rows whose location is gone (`stale`)
 * are kept, flagged.
 */
function allRows(
  saved: QuotaRow[],
  projects: string[],
  locations: Array<{ label: string; path: string }>,
): QuotaRow[] {
  const byKey = new Map(saved.map(r => [rowKey(r), r]));
  const grid = projects.flatMap(project =>
    locations.map(
      l =>
        byKey.get(rowKey({ project, location: l.path })) ?? {
          project,
          location: l.path,
          limits: { cpuCores: 0, memoryGib: 0, storageGib: 0 },
          used: {
            cpuCores: null,
            memoryGib: null,
            storageGib: null,
            syncedAt: null,
          },
          updatedBy: null,
          updatedAt: null,
          label: l.label,
          stale: false,
        },
    ),
  );
  const inGrid = new Set(grid.map(rowKey));
  return [...grid, ...saved.filter(r => !inGrid.has(rowKey(r)))];
}

function Quotas() {
  const api = useApi(platformConfigApiRef);
  const [rows, setRows] = useState<QuotaRow[]>();
  const [projects, setProjects] = useState<string[]>([]);
  const [locations, setLocations] = useState<
    Array<{ label: string; path: string }>
  >([]);
  const [error, setError] = useState<string>();
  const [filter, setFilter] = useState('');
  const [pickP, setPickP] = useState('');
  const [pickL, setPickL] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [notes, setNotes] = useState<Record<string, Note | undefined>>({});

  useEffect(() => {
    Promise.all([
      api.getAllQuotas(),
      api.getQuotaProjects(),
      api.getQuotaLocations(),
    ])
      .then(([r, p, l]) => {
        setRows(allRows(r, p, l));
        setProjects(p);
        setLocations(l);
      })
      .catch(e => setError(String(e)));
  }, [api]);

  const q = filter.trim().toLowerCase();
  const shown = rows?.filter(
    r =>
      (!pickP || r.project === pickP) &&
      (!pickL || r.location === pickL) &&
      (!q ||
        r.project.toLowerCase().includes(q) ||
        (r.label ?? r.location).toLowerCase().includes(q)),
  );

  return (
    <>
      {error && (
        <Card>
          <CardBody>
            <Badge tone="destructive">Could not load quotas</Badge>{' '}
            <span className="sc-muted">{error}</span>
          </CardBody>
        </Card>
      )}
      {rows && (
        <Card>
          <CardBody>
            <div className="sc-quota-pickers">
              <div className="sc-field">
                <label className="sc-label" htmlFor="quota-filter">
                  Filter
                </label>
                <input
                  id="quota-filter"
                  className="sc-input"
                  placeholder="Project or location…"
                  value={filter}
                  onChange={e => setFilter(e.target.value)}
                />
              </div>
              <div className="sc-field">
                <label className="sc-label" htmlFor="quota-project">
                  Project
                </label>
                <select
                  id="quota-project"
                  className="sc-select"
                  value={pickP}
                  onChange={e => setPickP(e.target.value)}
                >
                  <option value="">All projects</option>
                  {projects.map(p => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="sc-field">
                <label className="sc-label" htmlFor="quota-location">
                  Location
                </label>
                <select
                  id="quota-location"
                  className="sc-select"
                  value={pickL}
                  onChange={e => setPickL(e.target.value)}
                >
                  <option value="">All locations</option>
                  {locations.map(l => (
                    <option key={l.path} value={l.path}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="sc-table-wrap">
              <table className="sc-table">
                <thead>
                  <tr>
                    <th>Project</th>
                    <th>Location</th>
                    <th>CPU (cores)</th>
                    <th>Memory (GiB)</th>
                    <th>Storage (GiB)</th>
                    <th>Usage synced</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shown!.map(r => (
                    <Row
                      key={rowKey(r)}
                      row={r}
                      draft={
                        drafts[rowKey(r)] ??
                        Object.fromEntries(
                          KEYS.map(([k]) => [k, String(r.limits[k])]),
                        )
                      }
                      note={notes[rowKey(r)]}
                      onDraft={d => setDrafts({ ...drafts, [rowKey(r)]: d })}
                      // Functional updates: these run after an await, and a
                      // second row's save must not clobber the first's.
                      onNote={n =>
                        setNotes(prev => ({ ...prev, [rowKey(r)]: n }))
                      }
                      onSaved={s =>
                        setRows(prev =>
                          prev?.map(x => (rowKey(x) === rowKey(s) ? s : x)),
                        )
                      }
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}
    </>
  );
}

export function QuotasPage() {
  return (
    <AdminSubPage title="Quota management">{() => <Quotas />}</AdminSubPage>
  );
}
