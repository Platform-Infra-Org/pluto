import { useEffect, useMemo, useState } from 'react';
import { Link } from '@backstage/core-components';
import { useApi, identityApiRef } from '@backstage/core-plugin-api';
import { RELATION_OWNED_BY } from '@backstage/catalog-model';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  catalogPath,
  normalizeEntityRef,
} from '@internal/plugin-platform-common';
import {
  Page,
  PageHeader,
  Card,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';
import { useCatalogNamespace } from '../useCatalogNamespace';

interface OwnedResource {
  name: string;
  title?: string;
  namespace?: string;
  type: string;
  owner: string;
  description?: string;
  createdAt?: string;
}

const displayEntityRef = (ref: string): string =>
  ref.replace(/^group:default\//, '').replace(/^user:default\//, '');

const formatResourceDate = (value?: string, locale?: string): string => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(date);
};

const PAGE_SIZE = 12;
const DAY = 24 * 60 * 60 * 1000;
// Created filter: value -> days back. '' means any time.
const CREATED_RANGES: Array<[string, string, number]> = [
  ['1d', 'Last day', 1],
  ['7d', 'Last week', 7],
  ['30d', 'Last month', 30],
  ['90d', 'Last 3 months', 90],
  ['365d', 'Last year', 365],
];

export interface ResourceFilter {
  q: string;
  owner: string;
  type: string;
  created: string;
  sort: string;
}

/** Applies the Resources page filters and sort. Pure, so it is tested alone. */
export function filterResources<T extends Omit<OwnedResource, 'namespace'>>(
  rows: T[],
  f: ResourceFilter,
  now = Date.now(),
): T[] {
  const q = f.q.trim().toLowerCase();
  const days = CREATED_RANGES.find(([v]) => v === f.created)?.[2];
  const time = (r: T) => (r.createdAt ? Date.parse(r.createdAt) : Number.NaN);
  const out = rows.filter(
    r =>
      (!q ||
        [r.name, r.title, r.description].some(v =>
          v?.toLowerCase().includes(q),
        )) &&
      (!f.owner || r.owner === f.owner) &&
      (!f.type || r.type === f.type) &&
      (days === undefined || time(r) >= now - days * DAY),
  );
  const label = (r: T) => r.title ?? r.name;
  if (f.sort === 'name')
    return out.sort((a, b) => label(a).localeCompare(label(b)));
  // Rows arrive newest first (undated last); oldest first keeps undated last.
  if (f.sort === 'oldest') {
    const dated = out.filter(r => Number.isFinite(time(r))).reverse();
    return [...dated, ...out.filter(r => !Number.isFinite(time(r)))];
  }
  return out;
}

export function OwnedResources({
  max = 0,
  standalone = false,
}: {
  max?: number;
  standalone?: boolean;
}) {
  const { locale, t } = usePlutoLanguage();
  const catalog = useApi(catalogApiRef);
  const identity = useApi(identityApiRef);
  const namespace = useCatalogNamespace();
  const [rows, setRows] = useState<OwnedResource[]>();
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<ResourceFilter>({
    q: '',
    owner: '',
    type: '',
    created: '',
    sort: 'newest',
  });
  const [page, setPage] = useState(0);
  const set = (patch: Partial<ResourceFilter>) => {
    setFilter(f => ({ ...f, ...patch }));
    setPage(0);
  };
  const owners = useMemo(
    () => [...new Set(rows?.map(r => r.owner))].sort(),
    [rows],
  );
  const types = useMemo(
    () => [...new Set(rows?.map(r => r.type))].sort(),
    [rows],
  );
  const shown = useMemo(
    () => (rows && standalone ? filterResources(rows, filter) : rows),
    [rows, filter, standalone],
  );
  const pages = Math.max(1, Math.ceil((shown?.length ?? 0) / PAGE_SIZE));
  const visible = standalone
    ? shown?.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
    : shown?.slice(0, max > 0 ? max : undefined);

  useEffect(() => {
    let live = true;
    (async () => {
      const { userEntityRef, ownershipEntityRefs } =
        await identity.getBackstageIdentity();
      const owned = new Set(
        [userEntityRef, ...ownershipEntityRefs].map(ref => ref.toLowerCase()),
      );
      const res = await catalog.getEntities({ filter: { kind: 'Resource' } });
      if (!live) return;
      setRows(
        res.items
          .filter(entity => {
            if (
              entity.relations?.some(
                relation =>
                  relation.type === RELATION_OWNED_BY &&
                  owned.has(relation.targetRef.toLowerCase()),
              )
            )
              return true;
            const owner = entity.spec?.owner;
            return (
              typeof owner === 'string' &&
              owned.has(normalizeEntityRef(owner, 'group'))
            );
          })
          // The title comes from the entities already in hand — this call has
          // no `fields` projection, so adding `useResourceTitles` here would
          // only buy a second, redundant catalog round-trip. Keep
          // `metadata.title` in the list if this is ever narrowed.
          .map(e => ({
            name: e.metadata.name,
            namespace: e.metadata.namespace,
            title: e.metadata.title,
            type: (e.spec?.type as string) ?? 'resource',
            owner: String(e.spec?.owner ?? ''),
            description: e.metadata.description,
            createdAt: e.metadata.annotations?.['platform.io/created-at'],
          }))
          .sort((a, b) => {
            const aTime = a.createdAt ? Date.parse(a.createdAt) : Number.NaN;
            const bTime = b.createdAt ? Date.parse(b.createdAt) : Number.NaN;
            if (Number.isFinite(aTime) && Number.isFinite(bTime)) {
              return bTime - aTime;
            }
            if (Number.isFinite(aTime)) return -1;
            if (Number.isFinite(bTime)) return 1;
            return (a.title ?? a.name).localeCompare(b.title ?? b.name);
          }),
      );
    })().catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [catalog, identity]);

  if (rows?.length === 0 && !standalone) return null;

  return (
    <Card className={standalone ? 'sc-resources-list' : 'sc-home-owned'}>
      <div className="sc-card-h sc-home-queue-heading">
        <h2 className="sc-card-title">
          {t('Your resources')}
          {rows && ` (${rows.length.toLocaleString(locale)})`}
        </h2>
        {!standalone && (
          <Link to="/catalog?filters%5Bkind%5D=resource" className="sc-link">
            {t('Browse resources')}
          </Link>
        )}
      </div>
      {!rows && (
        <div className="sc-card-b sc-muted" role="status">
          {failed
            ? t('Couldn’t load your resources. Refresh the page to try again.')
            : t('Loading…')}
        </div>
      )}
      {rows?.length === 0 && (
        <div className="sc-card-b sc-muted">
          {t('No catalog resources are owned by you or your groups yet.')}
        </div>
      )}
      {standalone && !!rows?.length && (
        <div className="sc-card-b sc-resource-filters">
          <input
            type="search"
            className="sc-input"
            aria-label={t('Search resources')}
            placeholder={t('Search by name or description')}
            value={filter.q}
            onChange={e => set({ q: e.target.value })}
          />
          <select
            className="sc-select"
            aria-label={t('Owner')}
            value={filter.owner}
            onChange={e => set({ owner: e.target.value })}
          >
            <option value="">{t('All owners')}</option>
            {owners.map(o => (
              <option key={o} value={o}>
                {displayEntityRef(o)}
              </option>
            ))}
          </select>
          <select
            className="sc-select"
            aria-label={t('Type')}
            value={filter.type}
            onChange={e => set({ type: e.target.value })}
          >
            <option value="">{t('All types')}</option>
            {types.map(o => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          <select
            className="sc-select"
            aria-label={t('Created')}
            value={filter.created}
            onChange={e => set({ created: e.target.value })}
          >
            <option value="">{t('Any time')}</option>
            {CREATED_RANGES.map(([v, label]) => (
              <option key={v} value={v}>
                {t(label)}
              </option>
            ))}
          </select>
          <select
            className="sc-select"
            aria-label={t('Sort')}
            value={filter.sort}
            onChange={e => set({ sort: e.target.value })}
          >
            <option value="newest">{t('Newest first')}</option>
            <option value="oldest">{t('Oldest first')}</option>
            <option value="name">{t('Name A–Z')}</option>
          </select>
        </div>
      )}
      {standalone && !!rows?.length && shown?.length === 0 && (
        <div className="sc-card-b sc-muted" role="status">
          {t('No resources match these filters.')}
        </div>
      )}
      {!!visible?.length && (
        <ul className="sc-card-b sc-home-resource-list">
          {visible.map(r => {
            const path = catalogPath(
              r.namespace ?? namespace,
              'resource',
              r.name,
            );
            return (
              <li key={path}>
                <h3>
                  <Link to={path} className="sc-link" title={r.name}>
                    <bdi dir="auto" translate="no">
                      {r.title ?? r.name}
                    </bdi>
                  </Link>
                  <span className="sc-badge sc-badge-muted">
                    <bdi dir="ltr" translate="no">
                      {r.type}
                    </bdi>
                  </span>
                </h3>
                {r.description && <p dir="auto">{r.description}</p>}
                <div className="sc-resource-foot">
                  <dl>
                    <dt>{t('Owner')}</dt>
                    <dd>
                      <bdi dir="auto" translate="no">
                        {displayEntityRef(r.owner)}
                      </bdi>
                    </dd>
                    <dt>{t('Created')}</dt>
                    <dd>{formatResourceDate(r.createdAt, locale)}</dd>
                  </dl>
                  {standalone && (
                    <Link
                      to={`/requests?${new URLSearchParams({
                        tab: 'all',
                        resource: r.name,
                      }).toString()}`}
                      className="sc-link sc-resource-activity"
                      aria-label={`${t('Related requests for')} ${
                        r.title ?? r.name
                      }`}
                    >
                      {t('Related Requests')}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {standalone && pages > 1 && (
        <nav className="sc-card-b sc-pager" aria-label={t('Pages')}>
          <button
            type="button"
            className="sc-btn sc-btn-outline"
            aria-label={t('Previous page')}
            disabled={page === 0}
            onClick={() => setPage(p => p - 1)}
          >
            <span className="sc-directional-arrow" aria-hidden="true">
              ‹
            </span>
          </button>
          <span role="status" dir="ltr">
            {`${(page * PAGE_SIZE + 1).toLocaleString(locale)}–${Math.min(
              (page + 1) * PAGE_SIZE,
              shown?.length ?? 0,
            ).toLocaleString(locale)} / ${(shown?.length ?? 0).toLocaleString(
              locale,
            )}`}
          </span>
          <button
            type="button"
            className="sc-btn sc-btn-outline"
            aria-label={t('Next page')}
            disabled={page >= pages - 1}
            onClick={() => setPage(p => p + 1)}
          >
            <span className="sc-directional-arrow" aria-hidden="true">
              ›
            </span>
          </button>
        </nav>
      )}
    </Card>
  );
}

export function ResourcesPage() {
  const { t } = usePlutoLanguage();
  return (
    <Page>
      <PageHeader
        title={t('Resources')}
        subtitle={t(
          'Review resources owned by you or your groups. Open a resource to see its details, relationships, and available actions.',
        )}
        actions={
          <Link
            to="/catalog?filters%5Bkind%5D=resource"
            className="sc-btn sc-btn-outline"
          >
            {t('Browse catalog')}
          </Link>
        }
      />
      <OwnedResources standalone />
    </Page>
  );
}
