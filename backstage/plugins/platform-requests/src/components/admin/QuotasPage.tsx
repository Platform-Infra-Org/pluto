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
  const save = async () => {
    const nums = KEYS.map(([k]) => [k, Number(draft[k])] as const);
    if (
      nums.some(
        ([k, n]) =>
          draft[k].trim() === '' ||
          !Number.isInteger(n) ||
          n < 0 ||
          n > 2147483647,
      )
    ) {
      onNote({
        text: 'Limits must be whole numbers from 0 to 2147483647',
        error: true,
      });
      return;
    }
    const limits = Object.fromEntries(nums) as QuotaRow['limits'];
    try {
      const saved = await api.setQuota({
        project: row.project,
        location: row.location,
        ...limits,
      });
      onSaved({ ...row, ...saved, limits: saved.limits ?? limits });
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
          {row.used[k] ?? '—'} /{' '}
          <input
            className="sc-input"
            type="number"
            min={0}
            step={1}
            aria-label={`${name} limit`}
            value={draft[k]}
            onChange={e => {
              onDraft({ ...draft, [k]: e.target.value });
              onNote(undefined);
            }}
          />
        </td>
      ))}
      <td>{syncedAgo(row.used.syncedAt)}</td>
      <td>
        <Button onClick={save}>Save</Button>
        {note && (
          <div role="status">
            {note.error ? (
              <Badge tone="destructive">{note.text}</Badge>
            ) : (
              <span className="sc-muted">{note.text}</span>
            )}
          </div>
        )}
      </td>
    </tr>
  );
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
  const [addNote, setAddNote] = useState('');

  useEffect(() => {
    Promise.all([
      api.getAllQuotas(),
      api.getQuotaProjects(),
      api.getQuotaLocations(),
    ])
      .then(([r, p, l]) => {
        setRows(r);
        setProjects(p);
        setLocations(l);
      })
      .catch(e => setError(String(e)));
  }, [api]);

  const add = () => {
    if (!pickP || !pickL) return;
    const loc = locations.find(l => l.path === pickL);
    setFilter('');
    if (rows!.some(r => rowKey(r) === `${pickP}|${pickL}`)) {
      setAddNote('That project and location already have a row.');
      return;
    }
    setAddNote('Added; set the limits and press Save.');
    setRows([
      ...rows!,
      {
        project: pickP,
        location: pickL,
        limits: { cpuCores: 0, memoryGib: 0, storageGib: 0 },
        used: {
          cpuCores: null,
          memoryGib: null,
          storageGib: null,
          syncedAt: null,
        },
        updatedBy: null,
        updatedAt: null,
        label: loc?.label ?? null,
        stale: false,
      },
    ]);
  };

  const q = filter.trim().toLowerCase();
  const shown = rows?.filter(
    r =>
      !q ||
      r.project.toLowerCase().includes(q) ||
      (r.label ?? r.location).toLowerCase().includes(q),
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
                <label className="sc-label" htmlFor="quota-add-project">
                  Project
                </label>
                <select
                  id="quota-add-project"
                  className="sc-select"
                  value={pickP}
                  onChange={e => setPickP(e.target.value)}
                >
                  <option value="" />
                  {projects.map(p => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="sc-field">
                <label className="sc-label" htmlFor="quota-add-location">
                  Location
                </label>
                <select
                  id="quota-add-location"
                  className="sc-select"
                  value={pickL}
                  onChange={e => setPickL(e.target.value)}
                >
                  <option value="" />
                  {locations.map(l => (
                    <option key={l.path} value={l.path}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <Button onClick={add} disabled={!pickP || !pickL}>
                Add quota
              </Button>
            </div>
            {addNote && (
              <div className="sc-muted" role="status">
                {addNote}
              </div>
            )}
            <div className="sc-table-wrap">
              <table className="sc-table">
                <thead>
                  <tr>
                    <th>Project</th>
                    <th>Location</th>
                    <th>CPU</th>
                    <th>Memory</th>
                    <th>Storage</th>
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
