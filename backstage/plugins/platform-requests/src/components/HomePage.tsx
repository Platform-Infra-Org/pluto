import { useEffect, useState } from 'react';
import {
  useApi,
  configApiRef,
  identityApiRef,
} from '@backstage/core-plugin-api';
import { Link } from '@backstage/core-components';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  Request,
  isTerminal,
  catalogPath,
} from '@internal/plugin-platform-common';
import {
  Page,
  PageHeader,
  Card,
  PixelStar,
  PlutoMark,
} from '@internal/plugin-platform-ui';
import { requestsApiRef } from '../api';
import { useCatalogNamespace } from '../useCatalogNamespace';
import {
  titleOf,
  useResourceTitles,
  useUserDisplayNames,
} from '../useResourceTitles';
import { stateBadge } from './RequestsPage';
import { AwaitingCleanup } from './AwaitingCleanup';
import { RecentlyVisited } from './HomeVisits';
import { FavouriteTemplates } from './HomeFavourites';

type Section =
  | 'quickActions'
  | 'ownedResources'
  | 'standingRequests'
  | 'pendingApprovals'
  | 'awaitingCleanup'
  | 'recentlyVisited'
  | 'favouriteTemplates'
  | 'pluto';

interface OwnedResource {
  name: string;
  title?: string;
  type: string;
  owner: string;
  description?: string;
  createdAt?: string;
}

const displayEntityRef = (ref: string): string =>
  ref.replace(/^group:default\//, '').replace(/^user:default\//, '');

const formatResourceDate = (value?: string): string => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(date);
};

const cap = <T,>(items: T[], max: number): T[] =>
  max > 0 ? items.slice(0, max) : items;

const ACTIONS = [
  {
    to: '/create',
    label: 'Create a resource',
    hint: 'Run a software template',
  },
  {
    to: '/catalog',
    label: 'Browse resources',
    hint: 'Edit or delete from an entity page',
  },
  {
    to: '/requests',
    label: 'All requests',
    hint: 'Track approvals and workflows',
  },
];

/**
 * Replays the guided tour.
 *
 * Sits opposite the page title rather than among the quick actions: it is
 * about the app itself, not one of the things you came here to do. The tour
 * is hosted at the app root, so it is asked for by event — the home page and
 * the root have no other connection.
 */
function TourButton() {
  return (
    <button
      type="button"
      className="sc-btn sc-btn-outline sc-tour"
      onClick={() => window.dispatchEvent(new Event('platform:quickstart'))}
    >
      Take the tour
      {/* Real sprites rather than square dots: a 2px box is a dot, and a dot
          is not a star. Decorative, so they carry no text of their own. */}
      <span className="sc-tour-stars" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map(i => (
          <PixelStar key={i} className={`sc-tour-star sc-tour-star-${i}`} />
        ))}
      </span>
    </button>
  );
}

function QuickActions() {
  return (
    <Card className="sc-home-quick">
      <div className="sc-card-h">
        <div className="sc-card-title">Quick actions</div>
      </div>
      <div className="sc-card-b sc-grid" style={{ gap: 8 }}>
        {ACTIONS.map(a => (
          <Link key={a.to} to={a.to} className="sc-action">
            <span className="sc-action-l">{a.label}</span>
            <span className="sc-action-h sc-muted">{a.hint}</span>
          </Link>
        ))}
      </div>
    </Card>
  );
}

function OwnedResources({ max }: { max: number }) {
  const catalog = useApi(catalogApiRef);
  const identity = useApi(identityApiRef);
  const namespace = useCatalogNamespace();
  const [rows, setRows] = useState<OwnedResource[]>();

  useEffect(() => {
    (async () => {
      const { ownershipEntityRefs } = await identity.getBackstageIdentity();
      const owned = new Set(ownershipEntityRefs);
      const res = await catalog.getEntities({ filter: { kind: 'Resource' } });
      setRows(
        res.items
          .filter(e => owned.has(String(e.spec?.owner ?? '')))
          // The title comes from the entities already in hand — this call has
          // no `fields` projection, so adding `useResourceTitles` here would
          // only buy a second, redundant catalog round-trip. Keep
          // `metadata.title` in the list if this is ever narrowed.
          .map(e => ({
            name: e.metadata.name,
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
    })();
  }, [catalog, identity]);

  return (
    <Card className="sc-home-owned">
      <div className="sc-card-h">
        <div className="sc-card-title">Your resources</div>
      </div>
      {!rows && <div className="sc-card-b sc-muted">Loading…</div>}
      {rows && rows.length === 0 && (
        <div className="sc-card-b sc-muted">
          You don't own any resources yet.
        </div>
      )}
      {rows && rows.length > 0 && (
        <div className="sc-table-wrap">
          <table className="sc-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Owner</th>
                <th>Created</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              {cap(rows, max).map(r => (
                <tr key={r.name}>
                  <td>
                    {/* `title` because the name is the addressable id — it is
                      what appears in Argo logs and tickets, and the title that
                      replaces it here is not. The href stays name-based:
                      titles are neither unique nor routable. */}
                    <Link
                      to={catalogPath(namespace, 'resource', r.name)}
                      className="sc-link"
                      title={r.name}
                    >
                      {r.title ?? r.name}
                    </Link>
                  </td>
                  <td className="sc-muted">{r.type}</td>
                  <td className="sc-muted">{displayEntityRef(r.owner)}</td>
                  <td className="sc-muted">
                    {formatResourceDate(r.createdAt)}
                  </td>
                  <td className="sc-muted">{r.description ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function useTemplateTitles(): ReadonlyMap<string, string> {
  const catalog = useApi(catalogApiRef);
  const [templateTitles, setTemplateTitles] = useState<
    ReadonlyMap<string, string>
  >(new Map());

  useEffect(() => {
    let live = true;
    catalog
      .getEntities({ filter: { kind: 'Template' } })
      .then(({ items }) => {
        if (!live) return;
        setTemplateTitles(
          new Map(
            items.map(entity => [
              entity.metadata.annotations?.['platform.io/resource-type'] ??
                entity.metadata.name,
              entity.metadata.title ?? entity.metadata.name,
            ]),
          ),
        );
      })
      .catch(() => {
        if (live) setTemplateTitles(new Map());
      });
    return () => {
      live = false;
    };
  }, [catalog]);

  return templateTitles;
}

function StandingRequests({
  max,
  templateTitles,
}: {
  max: number;
  templateTitles: ReadonlyMap<string, string>;
}) {
  const requests = useApi(requestsApiRef);
  const [rows, setRows] = useState<Request[]>();

  useEffect(() => {
    requests
      .list({ mine: true })
      .then(rs =>
        setRows(rs.filter(r => !r.cleanupKey && !isTerminal(r.state))),
      );
  }, [requests]);

  // One call per card, over the rows this card actually shows.
  const shown = cap(rows ?? [], max);
  const titles = useResourceTitles(shown.map(r => r.resourceName));

  return (
    <Card className="sc-home-requests sc-home-standing">
      <div className="sc-card-h">
        <div className="sc-card-title">Standing requests</div>
      </div>
      {!rows && <div className="sc-card-b sc-muted">Loading…</div>}
      {rows && rows.length === 0 && (
        <div className="sc-card-b sc-muted">No open requests.</div>
      )}
      {rows && rows.length > 0 && (
        <div className="sc-table-wrap sc-home-requests-table">
          <table className="sc-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Resource</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(r => (
                <tr key={r.id}>
                  <td>
                    <Link to={`/requests/${r.id}`} className="sc-link">
                      #{r.id}
                    </Link>
                  </td>
                  {/* sc-cell-ellip caps the column at 220px, so a long title
                    ellipsises instead of widening the table; the tooltip keeps
                    the addressable name reachable. */}
                  <td className="sc-cell-ellip" title={r.resourceName}>
                    {templateTitles.get(r.resourceType) ?? r.resourceType} /{' '}
                    {titleOf(r.resourceName, titles)}
                  </td>
                  <td>
                    {stateBadge(
                      r.state,
                      r.ownerGroup,
                      r.suspendedNodes?.[0]?.approverGroup,
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function PendingApprovals({
  max,
  templateTitles,
}: {
  max: number;
  templateTitles: ReadonlyMap<string, string>;
}) {
  const requests = useApi(requestsApiRef);
  const [rows, setRows] = useState<Request[]>();

  useEffect(() => {
    // What is waiting on this user: requests they may approve and suspend
    // steps they may answer (admin: all).
    requests
      .list({ scope: 'actionable' })
      .then(rs => setRows(rs.filter(r => !r.cleanupKey)));
  }, [requests]);

  // One call per card, over the rows this card actually shows.
  const shown = cap(rows ?? [], max);
  const titles = useResourceTitles(shown.map(r => r.resourceName));
  const requesterNames = useUserDisplayNames(shown.map(r => r.requester));

  return (
    <Card className="sc-home-requests sc-home-approvals">
      <div className="sc-card-h">
        <div className="sc-card-title">Awaiting approval</div>
      </div>
      {!rows && <div className="sc-card-b sc-muted">Loading…</div>}
      {rows && rows.length === 0 && (
        <div className="sc-card-b sc-muted">Nothing waiting for approval.</div>
      )}
      {rows && rows.length > 0 && (
        <div className="sc-table-wrap sc-home-requests-table">
          <table className="sc-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Resource</th>
                <th>Requester</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(r => (
                <tr key={r.id}>
                  <td>
                    <Link to={`/requests/${r.id}`} className="sc-link">
                      #{r.id}
                    </Link>
                  </td>
                  <td className="sc-cell-ellip" title={r.resourceName}>
                    {templateTitles.get(r.resourceType) ?? r.resourceType} /{' '}
                    {titleOf(r.resourceName, titles)}
                  </td>
                  <td className="sc-muted" title={r.requester}>
                    {requesterNames.get(r.requester) ?? r.requester}
                  </td>
                  <td>
                    {stateBadge(
                      r.state,
                      r.ownerGroup,
                      r.suspendedNodes?.[0]?.approverGroup,
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/**
 * Decoration, and nothing else.
 *
 * `standingRequests` spans two cells, so six sections fill seven of the
 * grid's eight — this is what sits in the eighth rather than leaving a hole
 * beside the last row. It states nothing and links nowhere on purpose: a card
 * that looked interactive here would be a dead end, and the empty cell was
 * only ever a layout artefact, not missing information.
 *
 * No card around it: an edge here would read as a panel with its content
 * missing. It floats in the cell instead, held back so it never competes
 * with the real cards beside it, and marked decorative so screen readers
 * skip it entirely.
 */
function PlutoBlock() {
  return (
    <div className="sc-pluto-block">
      <PlutoMark decorative />
    </div>
  );
}

export function HomePage() {
  const config = useApi(configApiRef);
  const templateTitles = useTemplateTitles();
  const home = config.getOptionalConfig('platform.home');

  const title = home?.getOptionalString('title') ?? 'Home';
  const subtitle =
    home?.getOptionalString('subtitle') ?? 'Your resources and open requests';
  const sections = (home?.getOptionalStringArray('sections') as
    | Section[]
    | undefined) ?? [
    'quickActions',
    'standingRequests',
    'pendingApprovals',
    'awaitingCleanup',
    'ownedResources',
    'recentlyVisited',
    'favouriteTemplates',
    'pluto',
  ];
  const maxItems = home?.getOptionalNumber('maxItems') ?? 8;

  return (
    <Page>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <div className="sc-home-header-actions">
            {sections.includes('awaitingCleanup') && <AwaitingCleanup />}
            <TourButton />
          </div>
        }
      />
      <div className="sc-grid-2 sc-home-grid">
        {sections.map(s => {
          switch (s) {
            case 'quickActions':
              return <QuickActions key={s} />;
            case 'ownedResources':
              return <OwnedResources key={s} max={maxItems} />;
            case 'standingRequests':
              return (
                <StandingRequests
                  key={s}
                  max={maxItems}
                  templateTitles={templateTitles}
                />
              );
            case 'pendingApprovals':
              return (
                <PendingApprovals
                  key={s}
                  max={maxItems}
                  templateTitles={templateTitles}
                />
              );
            case 'awaitingCleanup':
              return null;
            case 'recentlyVisited':
              // 5, not maxItems: a longer list stops being "recent".
              return <RecentlyVisited key={s} max={5} />;
            case 'favouriteTemplates':
              // 6: beyond that it stops being a favourites list.
              return <FavouriteTemplates key={s} max={6} />;
            case 'pluto':
              return <PlutoBlock key={s} />;
            default:
              return null;
          }
        })}
      </div>
    </Page>
  );
}
