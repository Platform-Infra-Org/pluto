/* eslint-disable jsx-a11y/no-noninteractive-tabindex -- Named scroll regions need keyboard access. */
/* eslint-disable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role --
   Explicit table roles preserve semantics when responsive CSS turns rows into grids. */
import AddIcon from '@material-ui/icons/Add';
import WarningOutlinedIcon from '@material-ui/icons/WarningOutlined';
import { CleanupWarning } from './CleanupWarning';
import { useEffect, useState } from 'react';
import {
  configApiRef,
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { Link } from '@backstage/core-components';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import ReplayIcon from '@material-ui/icons/Replay';
import { useSearchParams } from 'react-router-dom';
import {
  Page,
  PageHeader,
  Card,
  Badge,
  PixelSprite,
  STATE_SPRITES,
} from '@internal/plugin-platform-ui';
import { Request, RequestState } from '@internal/plugin-platform-common';
import { Entity, parseEntityRef } from '@backstage/catalog-model';
import { requestsApiRef } from '../api';
import { FavouriteTemplates } from './HomeFavourites';
import { parseResultRefs } from '../resultRefs';
import {
  titleOf,
  useResourceTitles,
  useUserDisplayNames,
} from '../useResourceTitles';

/** ISO string -> locale date + time (e.g. "Jul 26, 2026, 3:04 PM"). */
export const formatTs = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

/**
 * The state badge, with its sprite. The sprite is decoration on top of the
 * badge text — never instead of it, so the accessible name is unchanged. The
 * gear spins while a workflow is actually running.
 */
export const teamName = (group?: string) =>
  group
    ?.split('/')
    .pop()
    ?.replace(/[-_]/g, ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase()) || 'Admins';

export function stateBadge(
  s: RequestState,
  ownerGroup?: string,
  inputGroup?: string,
  cleanup = false,
  cleanupSubmitted = true,
  compact = false,
) {
  // ownerGroup is copied from the catalog Template's spec.owner at creation.
  // inputGroup comes from the suspended WorkflowTemplate's approver annotation.
  const approverTeam = teamName(ownerGroup);
  const inputTeam = teamName(inputGroup ?? ownerGroup);
  const cleanupLabel = cleanupSubmitted
    ? 'Pending platform admin approval'
    : 'Awaiting DELETE request';
  const label: Record<RequestState, string> = {
    PENDING_APPROVAL: cleanup
      ? cleanupLabel
      : `Pending Approval by ${approverTeam}`,
    APPROVED: 'Approved',
    IN_PROGRESS: 'In progress',
    SUCCEEDED: 'Succeeded',
    FAILED: 'Failed',
    REJECTED: 'Rejected',
    AWAITING_INPUT: `Awaiting Input by ${inputTeam}`,
    EXPIRED: 'Expired',
  };
  const tone: Record<
    RequestState,
    'warning' | 'primary' | 'success' | 'destructive' | 'muted'
  > = {
    PENDING_APPROVAL: 'warning',
    APPROVED: 'primary',
    IN_PROGRESS: 'primary',
    SUCCEEDED: 'success',
    FAILED: 'destructive',
    REJECTED: 'muted',
    // Yellow, the same signal the suspended node carries in the graph.
    AWAITING_INPUT: 'warning',
    EXPIRED: 'muted',
  };
  if (compact) {
    let status = label[s];
    let team: string | undefined;
    if (!cleanup && s === 'PENDING_APPROVAL') {
      status = 'Pending approval';
      team = approverTeam;
    }
    if (!cleanup && s === 'AWAITING_INPUT') {
      status = 'Awaiting input';
      team = inputTeam;
    }
    return (
      <div className="sc-queue-status">
        <Badge tone={tone[s]} dot>
          {status}
        </Badge>
        {team && (
          <span className="sc-queue-status-team" title={team}>
            With <bdi>{team}</bdi>
          </span>
        )}
      </div>
    );
  }

  const sprite = STATE_SPRITES[s];
  if (!sprite) return <Badge>{s}</Badge>;
  return (
    <span className="sc-state">
      <PixelSprite
        sprite={sprite}
        className={`sc-state-ic${s === 'IN_PROGRESS' ? ' spinning' : ''}`}
      />
      <Badge tone={tone[s]} dot>
        {label[s]}
      </Badge>
    </span>
  );
}

export function RequestQueueStatus({ request }: { request: Request }) {
  return stateBadge(
    request.state,
    request.ownerGroup,
    request.suspendedNodes?.[0]?.approverGroup,
    Boolean(request.cleanupKey),
    Boolean(request.cleanupRequestedAt),
    true,
  );
}

type Tab = 'mine' | 'approval' | 'all' | 'cleanup';

export const inRequestTab = (request: Request, tab: Tab) =>
  tab === 'cleanup' ? Boolean(request.cleanupKey) : !request.cleanupKey;

function requestQueuePath(tab: Tab, resource?: string) {
  const params = new URLSearchParams();
  if (tab !== 'mine') params.set('tab', tab);
  if (resource) params.set('resource', resource);
  return params.size ? `/requests?${params.toString()}` : '/requests';
}

export function matchesResource(request: Request, resource: string) {
  const target = resource.toLowerCase();
  if (
    request.resourceName.toLowerCase() === target ||
    request.resourceNames?.some(name => name.toLowerCase() === target)
  ) {
    return true;
  }
  return parseResultRefs(request.resultRef).some(ref => {
    try {
      const { kind, name } = parseEntityRef(ref, { defaultKind: 'resource' });
      return kind.toLowerCase() === 'resource' && name.toLowerCase() === target;
    } catch {
      return false;
    }
  });
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'mine', label: 'My requests' },
  { id: 'approval', label: 'For approval' },
  { id: 'all', label: 'All requests' },
  { id: 'cleanup', label: 'Cleanup' },
];

// What each tab fetches. `approval` is what is waiting on the caller: requests
// they may approve, and requests parked at a suspend step they may answer
// (`scope=actionable`); `all` is every state in the caller's scope (admin:
// everything; otherwise their teams' — owned, or gated by the team).
const FETCH: Record<
  Tab,
  { mine?: boolean; scope?: 'approval' | 'actionable'; state?: string }
> = {
  mine: { mine: true },
  approval: { scope: 'actionable' },
  all: { scope: 'approval' },
  cleanup: {},
};

const STATES: RequestState[] = [
  'PENDING_APPROVAL',
  'APPROVED',
  'IN_PROGRESS',
  'SUCCEEDED',
  'FAILED',
  'REJECTED',
];

const human = (s: string) =>
  s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ');

export function startOverPath(
  templatePath: string,
  params: Record<string, unknown>,
) {
  const query = new URLSearchParams({ formData: JSON.stringify(params) });
  return `${templatePath}?${query.toString()}`;
}

type ReplayTemplate = {
  path: string;
  resourceType: string;
  parameterPaths: ReadonlyMap<string, string>;
  resourceNamePath?: string;
  resourceNamesPath?: string;
};

const parameterPath = (value: unknown) => {
  if (typeof value !== 'string') return undefined;
  return /^\s*\$\{\{\s*parameters\.([\w.-]+)\s*\}\}\s*$/.exec(value)?.[1];
};

const setPath = (
  target: Record<string, unknown>,
  path: string,
  value: unknown,
) => {
  const parts = path.split('.');
  let current = target;
  for (const part of parts.slice(0, -1)) {
    const next = current[part];
    if (!next || typeof next !== 'object' || Array.isArray(next)) {
      current[part] = {};
    }
    current = current[part] as Record<string, unknown>;
  }
  current[parts[parts.length - 1]] = value;
};

/** Read the reverse form mapping from a Template's request-submit step. */
export function replayTemplate(entity: Entity): ReplayTemplate | undefined {
  const spec = entity.spec as { steps?: unknown[] } | undefined;
  const step = spec?.steps?.find(candidate => {
    const value = candidate as { action?: unknown };
    return value?.action === 'platform:request:submit';
  }) as { input?: Record<string, unknown> } | undefined;
  if (!step?.input) return undefined;

  const input = step.input;
  const resourceType =
    entity.metadata.annotations?.['platform.io/resource-type'] ??
    (typeof input.resourceType === 'string' &&
    !parameterPath(input.resourceType)
      ? input.resourceType
      : entity.metadata.name);
  const mappings = new Map<string, string>();
  if (input.params && typeof input.params === 'object') {
    for (const [storedKey, expression] of Object.entries(input.params)) {
      const path = parameterPath(expression);
      if (path) mappings.set(storedKey, path);
    }
  }
  const namespace = entity.metadata.namespace ?? 'default';
  return {
    path: `/create/templates/${encodeURIComponent(
      namespace,
    )}/${encodeURIComponent(entity.metadata.name)}`,
    resourceType,
    parameterPaths: mappings,
    resourceNamePath: parameterPath(input.resourceName),
    resourceNamesPath: parameterPath(input.resourceNames),
  };
}

/** Pick the closest Template when several templates submit one resource type. */
export function replayForRequest(
  request: Request,
  candidates: readonly ReplayTemplate[],
) {
  const keys = Object.keys(request.params);
  const score = (candidate: ReplayTemplate) => {
    const mapped = keys.filter(key => candidate.parameterPaths.has(key)).length;
    const unknown = keys.length - mapped;
    return mapped * 10 - unknown + (candidate.resourceNamePath ? 1 : 0);
  };
  return [...candidates].sort((a, b) => score(b) - score(a))[0];
}

export function startOverData(request: Request, template?: ReplayTemplate) {
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(request.params)) {
    setPath(data, template?.parameterPaths.get(key) ?? key, value);
  }
  if (template?.resourceNamePath) {
    setPath(data, template.resourceNamePath, request.resourceName);
  }
  if (template?.resourceNamesPath && request.resourceNames) {
    setPath(data, template.resourceNamesPath, request.resourceNames);
  }
  return data;
}

const requesterOf = (r: Request) =>
  r.cleanupKey ? r.resourceRequester : r.requester;

export function RequestsPage() {
  const api = useApi(requestsApiRef);
  const config = useApi(configApiRef);
  const showFavourites =
    config
      .getOptionalStringArray('platform.home.sections')
      ?.includes('favouriteTemplates') ?? true;
  const catalog = useApi(catalogApiRef);
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const resource = searchParams.get('resource')?.trim();
  const tabs = TABS;
  const tab: Tab = tabs.some(t => t.id === requestedTab)
    ? (requestedTab as Tab)
    : 'mine';
  const [rows, setRows] = useState<Request[]>();
  const [error, setError] = useState<string>();
  const [replayTemplates, setReplayTemplates] = useState<
    ReadonlyMap<string, ReplayTemplate[]> | undefined
  >();

  // Filters / sort (client-side, shared across tabs).
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState<'ALL' | RequestState>('ALL');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');

  useEffect(() => {
    let live = true;
    setRows(undefined);
    setError(undefined);
    const load = () =>
      api
        .list(resource && tab === 'all' ? {} : FETCH[tab])
        .then(requests => {
          if (live) {
            setRows(requests);
            setError(undefined);
          }
        })
        .catch(e => {
          if (live) setError(String(e));
        });
    load();
    const timer = window.setInterval(load, 15000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [api, resource, tab]);

  // Resolve the same resource-type annotation the backend uses to find a
  // request's owning Template. This keeps Start Over generic when the Template
  // name and resource type differ.
  useEffect(() => {
    let live = true;
    catalog
      .getEntities({ filter: { kind: 'Template' } })
      .then(({ items }) => {
        if (!live) return;
        const templates = new Map<string, ReplayTemplate[]>();
        for (const entity of items) {
          const replay = replayTemplate(entity);
          if (!replay) continue;
          templates.set(replay.resourceType, [
            ...(templates.get(replay.resourceType) ?? []),
            replay,
          ]);
        }
        setReplayTemplates(templates);
      })
      .catch(() => {
        if (live) setReplayTemplates(new Map());
      });
    return () => {
      live = false;
    };
  }, [catalog]);

  // The "For approval" tab is two fixed states, so it has no state filter.
  const stateFilterEnabled = tab !== 'approval';

  // Fed from `rows`, not `displayed`: the filter reads titles, so looking them
  // up from the filtered set would make the two circular.
  const titles = useResourceTitles(
    (rows ?? []).flatMap(r => r.resourceNames ?? [r.resourceName]),
  );
  const requesterNames = useUserDisplayNames(
    (rows ?? []).flatMap(r => (requesterOf(r) ? [requesterOf(r)!] : [])),
  );

  const displayed = (rows ?? [])
    .filter(r => !r.parentCleanupId)
    .filter(r => inRequestTab(r, tab))
    .filter(r => !resource || matchesResource(r, resource))
    .filter(
      r =>
        !stateFilterEnabled || stateFilter === 'ALL' || r.state === stateFilter,
    )
    .filter(r => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      // Title *or* name. The name still matches because that is what appears in
      // Argo logs and tickets — arriving with one in hand must find its request.
      //
      // The loading window is deliberate: until the titles land this matches
      // names only, so a title typed in the first moment returns nothing and
      // then fills in. The alternative is blocking the whole table on a catalog
      // call, which is a worse trade for the common case.
      return (
        r.resourceType.toLowerCase().includes(q) ||
        !!r.cleanupOrigin?.workflowName.toLowerCase().includes(q) ||
        (r.cleanupKey &&
          (r.resourceOwnerRefs ?? []).some(ref =>
            ref.toLowerCase().includes(q),
          )) ||
        r.resourceName.toLowerCase().includes(q) ||
        (titles.get(r.resourceName)?.toLowerCase().includes(q) ?? false) ||
        (requesterOf(r)?.toLowerCase().includes(q) ?? false) ||
        (requesterNames
          .get(requesterOf(r) ?? '')
          ?.toLowerCase()
          .includes(q) ??
          false)
      );
    })
    .sort((a, b) => (sort === 'newest' ? b.id - a.id : a.id - b.id));

  const EMPTY_MESSAGE: Record<string, string> = {
    mine: "You haven't made any requests yet.",
    approval: 'Nothing awaiting your approval.',
    cleanup: 'No cleanup requests in your scope.',
  };
  const empty = EMPTY_MESSAGE[tab] ?? 'No requests in your scope.';

  return (
    <Page>
      <PageHeader
        title="Requests"
        subtitle="Track your requests and review the ones that need your input."
        actions={
          <Link
            to="/create"
            className="sc-btn sc-btn-primary sc-request-create"
          >
            <AddIcon aria-hidden="true" fontSize="small" />
            Create a request
          </Link>
        }
      />
      <nav className="sc-tabs sc-request-queues" aria-label="Request queues">
        {tabs.map(t => (
          <Link
            key={t.id}
            to={requestQueuePath(t.id, resource)}
            className={`sc-tab${t.id === 'cleanup' ? ' sc-tab-cleanup' : ''}${
              tab === t.id ? ' active' : ''
            }`}
            aria-current={tab === t.id ? 'page' : undefined}
          >
            {t.id === 'cleanup' && (
              <WarningOutlinedIcon aria-hidden="true" fontSize="small" />
            )}{' '}
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === 'cleanup' && (
        <>
          <CleanupWarning />
        </>
      )}
      {resource && (
        <div className="sc-request-resource-filter">
          <span>
            Showing requests for <bdi>{resource}</bdi>
          </span>
          <Link to={requestQueuePath(tab)} className="sc-link">
            Clear resource filter
          </Link>
        </div>
      )}
      <div className="sc-toolbar">
        <input
          className="sc-input"
          type="search"
          aria-label="Search requests"
          placeholder="Search resource, type, requester…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        {stateFilterEnabled && (
          <select
            className="sc-select"
            aria-label="Request state"
            value={stateFilter}
            onChange={e =>
              setStateFilter(e.target.value as 'ALL' | RequestState)
            }
          >
            <option value="ALL">All states</option>
            {STATES.map(s => (
              <option key={s} value={s}>
                {human(s)}
              </option>
            ))}
          </select>
        )}
        <select
          className="sc-select"
          aria-label="Sort requests"
          value={sort}
          onChange={e => setSort(e.target.value as 'newest' | 'oldest')}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </div>

      <Card>
        <div
          className="sc-table-wrap sc-request-table"
          tabIndex={0}
          role="region"
          aria-label="Request results"
        >
          <table className="sc-table sc-request-results" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col">
                  ID
                </th>
                <th role="columnheader" scope="col">
                  Resource
                </th>
                <th role="columnheader" scope="col">
                  State
                </th>
                <th role="columnheader" scope="col">
                  Kind
                </th>
                <th role="columnheader" scope="col">
                  Type
                </th>
                <th role="columnheader" scope="col">
                  {tab === 'cleanup' ? 'Project owner' : 'Requester'}
                </th>
                <th role="columnheader" scope="col">
                  Created
                </th>
                <th role="columnheader" scope="col">
                  Action
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {displayed.map(r => (
                <tr
                  key={r.id}
                  role="row"
                  className={r.cleanupKey ? 'sc-request-cleanup-row' : undefined}
                >
                  <td role="cell" className="sc-request-result-id">
                    <Link
                      to={`/requests/${r.id}`}
                      className="sc-link"
                      aria-label={`Open request #${r.id}`}
                    >
                      #{r.id}
                    </Link>
                  </td>
                  <td
                    role="cell"
                    className="sc-request-result-name"
                    title={r.resourceName}
                  >
                    {r.resourceNames
                      ? `${r.resourceNames.length} resources`
                      : titleOf(r.resourceName, titles)}
                  </td>
                  <td role="cell" className="sc-request-result-status">
                    <RequestQueueStatus request={r} />
                  </td>
                  <td role="cell" className="sc-request-result-meta">
                    {r.kind}
                  </td>
                  <td role="cell" className="sc-request-result-meta">
                    {r.resourceType}
                  </td>
                  <td
                    role="cell"
                    className="sc-request-result-meta"
                    title={requesterOf(r)}
                  >
                    {r.cleanupKey
                      ? (r.cleanupRequestGroup
                          ? teamName(r.cleanupRequestGroup)
                          : r.resourceOwnerRefs?.map(teamName).join(', ')) ||
                        'Not recorded'
                      : requesterNames.get(requesterOf(r) ?? '') ??
                        requesterOf(r) ??
                        'Unknown'}
                  </td>
                  <td role="cell" className="sc-request-result-meta sc-muted">
                    {formatTs(r.createdAt)}
                  </td>
                  <td role="cell" className="sc-table-action">
                    {(() => {
                      if (r.cleanupKey) {
                        return (
                          <Link
                            to={`/requests/${r.id}#cleanup-review`}
                            className="sc-btn sc-btn-outline sc-btn-sm sc-cleanup-review-shortcut"
                            aria-label={`Review cleanup request #${r.id}`}
                          >
                            Review
                          </Link>
                        );
                      }
                      const replay = replayForRequest(
                        r,
                        replayTemplates?.get(r.resourceType) ?? [],
                      );
                      if (!replay || r.cleanupKey) {
                        let unavailable = 'Loading template…';
                        if (replayTemplates) {
                          unavailable = r.cleanupKey
                            ? 'Cleanup requests are imported from the registry'
                            : 'Template unavailable';
                        }
                        return (
                          <span
                            className="sc-icon-link sc-icon-link-disabled"
                            aria-label={`Start over request #${r.id} unavailable`}
                            title={unavailable}
                          >
                            <ReplayIcon fontSize="small" />
                          </span>
                        );
                      }
                      /* A full navigation is intentional. Backstage's Stepper
                         reads formData only when it mounts; SPA reuse can keep
                         the empty state from the previous create route. */
                      return (
                        <button
                          type="button"
                          className="sc-icon-link"
                          aria-label={`Start over request #${r.id}`}
                          title="Start over with saved values"
                          onClick={async () => {
                            let data = startOverData(r, replay);
                            if (r.scaffolderTaskId) {
                              try {
                                const base = await discovery.getBaseUrl(
                                  'scaffolder',
                                );
                                const response = await fetchApi.fetch(
                                  `${base}/v2/tasks/${encodeURIComponent(
                                    r.scaffolderTaskId,
                                  )}`,
                                );
                                if (response.ok) {
                                  const task = (await response.json()) as {
                                    spec?: {
                                      parameters?: Record<string, unknown>;
                                    };
                                  };
                                  data = task.spec?.parameters ?? data;
                                }
                              } catch {
                                // Older/removed tasks still use request.params.
                              }
                            }
                            window.location.assign(
                              startOverPath(replay.path, data),
                            );
                          }}
                        >
                          <ReplayIcon fontSize="small" />
                        </button>
                      );
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {error && (
          <div role="status" className="sc-card-b sc-muted">
            Couldn’t refresh requests. Pluto will try again shortly.
          </div>
        )}
        {rows && displayed.length === 0 && (
          <div className="sc-card-b sc-muted">
            {rows.length === 0 && !resource
              ? empty
              : 'No requests match the filter.'}
          </div>
        )}
        {!rows && !error && (
          <div role="status" className="sc-card-b sc-muted">
            Loading…
          </div>
        )}
      </Card>
      {showFavourites && tab === 'mine' && (
        <div className="sc-request-favourites">
          <FavouriteTemplates max={6} />
        </div>
      )}
    </Page>
  );
}
