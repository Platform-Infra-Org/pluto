import { useEffect, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import {
  Badge,
  Button,
  Card,
  CardBody,
  usePlatformDataRevision,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';
import { platformConfigApiRef, QuotaRow } from '../../platformConfigApi';
import { AdminSubPage } from './AdminChrome';
import { blockNonDigits, isWholeNumber } from '../quota/wholeNumber';

const KEYS = [
  ['cpuCores', 'CPU'],
  ['memoryGib', 'Memory'],
  ['storageGib', 'Storage'],
] as const;

const MAX_LIMIT = 2147483647;

/**
 * Why a draft limit can't be saved, or undefined. An admin may lower a quota,
 * but not below what is in use (usage rounds up: limits are whole). The
 * server checks the same rule against the usage it has at save time.
 */
function limitError(
  raw: string,
  used: number | null,
  isHebrew = false,
): string | undefined {
  const n = Number(raw || 0);
  if (!Number.isInteger(n) || n < 0 || n > MAX_LIMIT) {
    return isHebrew ? 'מספר שלם, 0 ומעלה' : 'whole number, 0 or more';
  }
  if (used !== null && n < Math.ceil(used)) {
    const min = Math.ceil(used);
    return isHebrew
      ? `מינימום ${min} · ${min} בשימוש`
      : `min ${min} · ${min} in use`;
  }
  return undefined;
}

const rowKey = (r: { project: string; location: string }) =>
  `${r.project}|${r.location}`;

const syncedAgo = (at: string | null, isHebrew = false) => {
  if (!at) return '—';
  const min = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60000));
  return isHebrew ? `לפני ${min} דק׳` : `${min} min ago`;
};

type Note = { text: string; error?: boolean };
type Draft = Record<string, string>;
type RowDraft = { values: Draft; base: QuotaRow['limits'] };
const draftValues = (row: QuotaRow) =>
  Object.fromEntries(KEYS.map(([k]) => [k, String(row.limits[k])]));
const sameLimits = (a: QuotaRow['limits'], b: QuotaRow['limits']) =>
  KEYS.every(([k]) => a[k] === b[k]);
const matchesDraft = (draft: Draft, row: QuotaRow) =>
  KEYS.every(([k]) => Number(draft[k] || 0) === row.limits[k]);

function Row({
  row,
  draft,
  note,
  conflict,
  onReset,
  onDraft,
  onNote,
  onSaved,
}: {
  row: QuotaRow;
  draft: Draft;
  note?: Note;
  conflict: boolean;
  onReset: () => void;
  onDraft: (d: Draft) => void;
  onNote: (n?: Note) => void;
  onSaved: (r: QuotaRow) => void;
}) {
  const api = useApi(platformConfigApiRef);
  const { t, isHebrew } = usePlutoLanguage();
  const saved = note !== undefined && !note.error;
  // The button says "✓ Saved" for a moment, then goes back to "Save".
  useEffect(() => {
    if (!saved) return undefined;
    const timer = setTimeout(() => onNote(undefined), 2000);
    return () => clearTimeout(timer);
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const errors = Object.fromEntries(
    KEYS.map(([k]) => [k, limitError(draft[k], row.used[k], isHebrew)]),
  );
  const invalid = Object.values(errors).some(Boolean);
  const save = async () => {
    if (invalid || conflict) return;
    // An empty box shows a faint 0 and means 0.
    const nums = KEYS.map(([k]) => [k, Number(draft[k] || 0)] as const);
    const limits = Object.fromEntries(nums) as QuotaRow['limits'];
    try {
      const res = await api.setQuota({
        project: row.project,
        location: row.location,
        ...limits,
      });
      onSaved({ ...row, ...res, limits: res.limits ?? limits });
      onNote({ text: t('Saved') });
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
            <Badge tone="warning">{t('location removed')}</Badge>
          </>
        )}
      </td>
      {KEYS.map(([k, name]) => {
        const err = errors[k];
        const errId = `quota-${rowKey(row)}-${k}-err`;
        return (
          <td key={k}>
            <input
              className="sc-input"
              type="number"
              min={0}
              step={1}
              aria-label={`${name} limit`}
              aria-invalid={err ? true : undefined}
              aria-describedby={err ? errId : undefined}
              // A 0 shows as a faint placeholder, so typing doesn't append to it.
              placeholder="0"
              value={draft[k] === '0' ? '' : draft[k]}
              onKeyDown={blockNonDigits}
              onChange={e => {
                if (!isWholeNumber(e.target.value)) return;
                onDraft({ ...draft, [k]: e.target.value });
                onNote(undefined);
              }}
            />
            {/* The caption under the box doubles as its error, so a bad
                value changes one line instead of adding two. */}
            {err ? (
              <div id={errId} className="sc-field-error sc-quota-caption">
                <span aria-hidden="true">✕ </span>
                {err}
              </div>
            ) : (
              <div className="sc-muted sc-quota-caption">
                {t('used')} {row.used[k] ?? '—'}
              </div>
            )}
          </td>
        );
      })}
      <td>{syncedAgo(row.used.syncedAt, isHebrew)}</td>
      <td>
        <Button
          className="sc-quota-save"
          onClick={save}
          disabled={invalid || conflict}
        >
          {saved ? `✓ ${t('Saved')}` : t('Save')}
        </Button>
        {conflict && (
          <div role="status" className="sc-field-error">
            {t(
              'Quota changed outside this form. Review the latest value before saving.',
            )}{' '}
            <Button onClick={onReset}>{t('Use current values')}</Button>
          </div>
        )}
        {/* What the server refused (e.g. usage synced since the page
            loaded); the per-input checks above catch the rest first. */}
        {note?.error && (
          <div role="alert" className="sc-field-error">
            {note.text}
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
  const { t } = usePlutoLanguage();
  const dataRevision = usePlatformDataRevision();
  const [rows, setRows] = useState<QuotaRow[]>();
  const [projects, setProjects] = useState<string[]>([]);
  const [locations, setLocations] = useState<
    Array<{ label: string; path: string }>
  >([]);
  const [error, setError] = useState<string>();
  const [filter, setFilter] = useState('');
  const [pickP, setPickP] = useState('');
  const [pickL, setPickL] = useState('');
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [notes, setNotes] = useState<Record<string, Note | undefined>>({});

  useEffect(() => {
    let live = true;
    Promise.all([
      api.getAllQuotas(),
      api.getQuotaProjects(),
      api.getQuotaLocations(),
    ])
      .then(([r, p, l]) => {
        if (!live) return;
        const refreshed = allRows(r, p, l);
        setRows(refreshed);
        setError(undefined);
        setDrafts(previous =>
          Object.fromEntries(
            Object.entries(previous).filter(([key, d]) => {
              const row = refreshed.find(item => rowKey(item) === key);
              return !row || !matchesDraft(d.values, row);
            }),
          ),
        );
        setProjects(p);
        setLocations(l);
      })
      .catch(e => {
        if (live) setError(String(e));
      });
    return () => {
      live = false;
    };
  }, [api, dataRevision]);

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
            <Badge tone="destructive">{t('Could not load quotas')}</Badge>{' '}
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
                  {t('Filter')}
                </label>
                <input
                  id="quota-filter"
                  className="sc-input"
                  placeholder={t('Project or location…')}
                  value={filter}
                  onChange={e => setFilter(e.target.value)}
                />
              </div>
              <div className="sc-field">
                <label className="sc-label" htmlFor="quota-project">
                  {t('Project')}
                </label>
                <select
                  id="quota-project"
                  className="sc-select"
                  value={pickP}
                  onChange={e => setPickP(e.target.value)}
                >
                  <option value="">{t('All projects')}</option>
                  {projects.map(p => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="sc-field">
                <label className="sc-label" htmlFor="quota-location">
                  {t('Location')}
                </label>
                <select
                  id="quota-location"
                  className="sc-select"
                  value={pickL}
                  onChange={e => setPickL(e.target.value)}
                >
                  <option value="">{t('All locations')}</option>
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
                    <th>{t('Project')}</th>
                    <th>{t('Location')}</th>
                    <th>CPU (cores)</th>
                    <th>Memory (GiB)</th>
                    <th>Storage (GiB)</th>
                    <th>{t('Usage synced')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shown!.map(r => (
                    <Row
                      key={rowKey(r)}
                      row={r}
                      draft={drafts[rowKey(r)]?.values ?? draftValues(r)}
                      note={notes[rowKey(r)]}
                      conflict={Boolean(
                        drafts[rowKey(r)] &&
                          !sameLimits(drafts[rowKey(r)].base, r.limits),
                      )}
                      onReset={() =>
                        setDrafts(previous => {
                          const next = { ...previous };
                          delete next[rowKey(r)];
                          return next;
                        })
                      }
                      onDraft={d =>
                        setDrafts(previous => ({
                          ...previous,
                          [rowKey(r)]: {
                            values: d,
                            base: previous[rowKey(r)]?.base ?? r.limits,
                          },
                        }))
                      }
                      // Functional updates: these run after an await, and a
                      // second row's save must not clobber the first's.
                      onNote={n =>
                        setNotes(prev => ({ ...prev, [rowKey(r)]: n }))
                      }
                      onSaved={s => {
                        setRows(prev =>
                          prev?.map(x => (rowKey(x) === rowKey(s) ? s : x)),
                        );
                        setDrafts(previous => {
                          const current = previous[rowKey(s)];
                          if (!current || !matchesDraft(current.values, s))
                            return previous;
                          const next = { ...previous };
                          delete next[rowKey(s)];
                          return next;
                        });
                      }}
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
// platform-ai-v291-live-ui-sync
