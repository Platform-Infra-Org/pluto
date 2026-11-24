import { useEffect, useState } from 'react';
import ChevronRightIcon from '@material-ui/icons/ChevronRight';
import InboxOutlinedIcon from '@material-ui/icons/InboxOutlined';
import {
  useApi,
  configApiRef,
  identityApiRef,
} from '@backstage/core-plugin-api';
import { parseEntityRef } from '@backstage/catalog-model';
import { Link } from '@backstage/core-components';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Request, isTerminal } from '@internal/plugin-platform-common';
import { Page, Card, PlutoMark } from '@internal/plugin-platform-ui';
import { requestsApiRef } from '../api';
import { OwnedResources } from './ResourcesPage';
import {
  titleOf,
  useResourceTitles,
  useUserDisplayNames,
} from '../useResourceTitles';
import { RequestQueueStatus } from './RequestsPage';
import { AwaitingCleanup } from './AwaitingCleanup';
import { RecentlyVisited } from './HomeVisits';

type Section =
  | 'quickActions'
  | 'ownedResources'
  | 'standingRequests'
  | 'pendingApprovals'
  | 'awaitingCleanup'
  | 'recentlyVisited'
  | 'favouriteTemplates'
  | 'pluto';

const cap = <T,>(items: T[], max: number): T[] =>
  max > 0 ? items.slice(0, max) : items;

type HomeIdentity = {
  name?: string;
  userEntityRef?: string;
  projects?: { ref: string; name: string }[];
};

function useHomeIdentity() {
  const identity = useApi(identityApiRef);
  const catalog = useApi(catalogApiRef);
  const [user, setUser] = useState<HomeIdentity>();

  useEffect(() => {
    let live = true;
    const profile = identity.getProfileInfo().catch(() => undefined);

    async function load() {
      const account = await identity
        .getBackstageIdentity()
        .catch(() => undefined);
      if (!account) return { name: (await profile)?.displayName?.trim() };

      const refs = [...new Set(account.ownershipEntityRefs)].filter(ref => {
        const { kind, name } = parseEntityRef(ref);
        return kind === 'group' && /^platform_.+/i.test(name);
      });
      const [result, profileInfo] = await Promise.all([
        catalog
          .getEntitiesByRefs({ entityRefs: [account.userEntityRef, ...refs] })
          .catch(() => undefined),
        profile,
      ]);
      const [catalogUser, ...groups] = result?.items ?? [];
      const displayName = catalogUser?.spec?.profile as
        | { displayName?: string }
        | undefined;
      return {
        userEntityRef: account.userEntityRef,
        name:
          displayName?.displayName?.trim() ||
          profileInfo?.displayName?.trim() ||
          parseEntityRef(account.userEntityRef).name,
        projects: refs
          .map((ref, index) => {
            const groupProfile = groups[index]?.spec?.profile as
              | { displayName?: string }
              | undefined;
            return {
              ref,
              name:
                groupProfile?.displayName?.trim() || parseEntityRef(ref).name,
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name)),
      };
    }
    load()
      .then(result => {
        if (live) setUser(result);
      })
      .catch(() => {
        if (live) setUser({});
      });
    return () => {
      live = false;
    };
  }, [catalog, identity]);

  return user;
}

function PlatformProjects({
  user,
  joinUrl,
  createUrl,
}: {
  user?: HomeIdentity;
  joinUrl: string;
  createUrl: string;
}) {
  const projects = user?.projects;
  return (
    <section className="sc-home-projects" aria-label="Platform projects">
      <div aria-live="polite">
        {!user && <p>Loading your platform projects…</p>}
        {user && !projects && (
          <p>
            Couldn’t load your platform projects. Refresh the page to try again.
          </p>
        )}
        {projects?.length === 0 && <h2>Not part of a platform project yet</h2>}
        {!!projects?.length && (
          <ul className="sc-home-project-list">
            {projects.map(project => (
              <li key={project.ref}>
                <bdi dir="auto" translate="no">
                  {project.name}
                </bdi>
              </li>
            ))}
          </ul>
        )}
      </div>
      {projects && (
        <details className="sc-project-membership">
          <summary>How project membership works</summary>
          <div className="sc-project-membership-copy" lang="he" dir="rtl">
            <p>
              <strong>אילו פרויקטים מופיעים כאן?</strong> ב־
              <bdi dir="ltr" translate="no">
                Pluto
              </bdi>{' '}
              מוצגים הפרויקטים לפי החברות שלך בקבוצות{' '}
              <bdi dir="ltr" translate="no">
                Active Directory
              </bdi>{' '}
              ששמן מתחיל ב־
              <bdi dir="ltr" translate="no">
                <code>PLATFORM_</code>
              </bdi>
              .
            </p>
            <p>
              <strong>מה החברות מאפשרת?</strong> החברות בקבוצות עוזרת לקבוע
              לאילו משאבים ובקשות בפרויקט יש לך גישה.
            </p>
          </div>
        </details>
      )}
      {projects?.length === 0 && (
        <div className="sc-home-project-actions">
          <Link to={createUrl} className="sc-btn sc-btn-outline">
            Create a project
          </Link>
          <Link to={joinUrl} className="sc-btn sc-btn-outline">
            Join an existing project
          </Link>
        </div>
      )}
    </section>
  );
}

function TourButton() {
  return (
    <button
      type="button"
      className="sc-btn sc-btn-outline sc-tour"
      onClick={() => window.dispatchEvent(new Event('platform:quickstart'))}
    >
      Take the tour
    </button>
  );
}

function useTemplateTitles(): ReadonlyMap<string, string> {
  const catalog = useApi(catalogApiRef);
  const [titles, setTitles] = useState<ReadonlyMap<string, string>>(new Map());

  useEffect(() => {
    let live = true;
    catalog
      .getEntities({ filter: { kind: 'Template' } })
      .then(({ items }) => {
        if (!live) return;
        setTitles(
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
        if (live) setTitles(new Map());
      });
    return () => {
      live = false;
    };
  }, [catalog]);

  return titles;
}

function templateSearchUrl(text: string) {
  // Link to the list itself because the Scaffolder index redirect drops query parameters.
  const query = new URLSearchParams({ 'filters[text]': text });
  return `/create/templates?${query.toString()}`;
}

function prefillMemberUrl(
  url: string,
  userEntityRef: string | undefined,
  field: string,
  useUsername: boolean,
) {
  // Only an app-local Scaffolder route should receive an identity in formData.
  if (!url.startsWith('/create/templates/') || !userEntityRef) return url;
  const parsedUrl = new URL(url, window.location.origin);
  if (!/^\/create\/templates\/[\w.-]+\/[\w.-]+$/.test(parsedUrl.pathname)) {
    return url;
  }
  const raw = parsedUrl.searchParams.get('formData');
  let data: Record<string, unknown> = {};
  if (raw) {
    try {
      const decoded = JSON.parse(raw);
      if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) {
        data = decoded;
      }
    } catch {
      // Ignore invalid prefills and still set the signed-in member.
    }
  }
  const member = useUsername
    ? parseEntityRef(userEntityRef).name
    : userEntityRef;
  parsedUrl.searchParams.set(
    'formData',
    JSON.stringify({ ...data, [field]: member }),
  );
  return parsedUrl.pathname + parsedUrl.search + parsedUrl.hash;
}

function HomeRequestList({
  rows,
  templateTitles,
  titles,
  requesterNames,
  labelledBy,
}: {
  rows: Request[];
  templateTitles: ReadonlyMap<string, string>;
  titles: ReadonlyMap<string, string>;
  requesterNames?: ReadonlyMap<string, string>;
  labelledBy: string;
}) {
  return (
    <ul className="sc-home-request-list" aria-labelledby={labelledBy}>
      {rows.map(request => (
        <li key={request.id}>
          <div>
            <Link
              to={`/requests/${request.id}`}
              className="sc-link"
              title={request.resourceName}
            >
              {titleOf(request.resourceName, titles)}{' '}
              <span className="sc-muted">#{request.id}</span>
            </Link>
            <div className="sc-home-request-meta sc-muted">
              {templateTitles.get(request.resourceType) ?? request.resourceType}
              {requesterNames && (
                <>
                  {' '}
                  ·{' '}
                  <bdi>
                    {requesterNames.get(request.requester) ?? request.requester}
                  </bdi>
                </>
              )}
            </div>
          </div>
          <RequestQueueStatus request={request} />
        </li>
      ))}
    </ul>
  );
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

  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    requests
      .list({ mine: true })
      .then(rs => {
        if (live)
          setRows(rs.filter(r => !r.cleanupKey && !isTerminal(r.state)));
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [requests]);

  // One call per card, over the rows this card actually shows.
  const shown = cap(rows ?? [], max);
  const titles = useResourceTitles(shown.map(r => r.resourceName));

  return (
    <Card className="sc-home-requests sc-home-standing">
      <div className="sc-card-h sc-home-queue-heading">
        <h2 id="home-open-requests" className="sc-card-title">
          Your open requests
        </h2>
        <Link to="/requests" className="sc-link">
          View my requests
        </Link>
      </div>
      {!rows && (
        <div role="status" className="sc-card-b sc-muted">
          {failed
            ? 'Couldn’t load your open requests. Refresh the page to try again.'
            : 'Loading…'}
        </div>
      )}
      {rows?.length === 0 && (
        <div className="sc-home-request-empty" role="status">
          <span className="sc-home-request-empty-icon" aria-hidden="true">
            <InboxOutlinedIcon />
          </span>
          <p>You have no open requests.</p>
        </div>
      )}
      {!!rows?.length && (
        <HomeRequestList
          rows={shown}
          templateTitles={templateTitles}
          titles={titles}
          labelledBy="home-open-requests"
        />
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

  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    requests
      .list({ scope: 'actionable' })
      .then(rs => {
        if (live) setRows(rs.filter(r => !r.cleanupKey));
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [requests]);

  // One call per card, over the rows this card actually shows.
  const shown = cap(rows ?? [], max);
  const titles = useResourceTitles(shown.map(r => r.resourceName));
  const requesterNames = useUserDisplayNames(shown.map(r => r.requester));

  if (rows?.length === 0) return null;

  return (
    <Card className="sc-home-requests sc-home-approvals">
      <div className="sc-card-h sc-home-queue-heading">
        <h2 id="home-request-reviews" className="sc-card-title">
          Requests for your review
        </h2>
        <Link to="/requests?tab=approval" className="sc-link">
          View approval queue
        </Link>
      </div>
      {!rows && (
        <div role="status" className="sc-card-b sc-muted">
          {failed
            ? 'Couldn’t load requests for review. Refresh the page to try again.'
            : 'Loading…'}
        </div>
      )}
      {rows && (
        <HomeRequestList
          rows={shown}
          templateTitles={templateTitles}
          titles={titles}
          requesterNames={requesterNames}
          labelledBy="home-request-reviews"
        />
      )}
    </Card>
  );
}

/** Optional decorative mark at its configured position in the home grid. */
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
  const user = useHomeIdentity();
  const home = config.getOptionalConfig('platform.home');

  const title = home?.getOptionalString('title') ?? 'Welcome to Pluto';
  const subtitle =
    home?.getOptionalString('subtitle') ??
    'Start and track infrastructure requests, or review requests that need your input.';
  const sections = (home?.getOptionalStringArray('sections') as
    | Section[]
    | undefined) ?? [
    'quickActions',
    'awaitingCleanup',
    'standingRequests',
    'pendingApprovals',
    'favouriteTemplates',
  ];
  const maxItems = home?.getOptionalNumber('maxItems') ?? 8;
  const joinProjectUrl =
    home?.getOptionalString('joinProjectUrl') ?? templateSearchUrl('member');
  const createProjectUrl =
    home?.getOptionalString('createProjectUrl') ??
    templateSearchUrl('platform project');
  const requestEntry = (
    <div className="sc-home-request-copy">
      <h2 id="home-requests-title">Requests</h2>
      <p className="sc-sub" id="home-requests-description">
        {subtitle}
      </p>
    </div>
  );

  return (
    <Page>
      <header className="sc-home-welcome">
        <div className="sc-home-welcome-top">
          <h1 className="sc-h1 sc-home-greeting">
            {user?.name ? (
              <>
                Hi <bdi dir="auto">{user.name}</bdi>
              </>
            ) : (
              title
            )}
          </h1>
          <TourButton />
        </div>
        <PlatformProjects
          user={user}
          joinUrl={prefillMemberUrl(
            joinProjectUrl,
            user?.userEntityRef,
            home?.getOptionalString('joinProjectUserField') ?? 'member',
            home?.getOptionalString('joinProjectUserValue') === 'username',
          )}
          createUrl={createProjectUrl}
        />
      </header>
      {sections.includes('quickActions') ? (
        <Link
          to="/requests"
          className="sc-home-request-entry sc-home-request-link"
          aria-labelledby="home-requests-title"
          aria-describedby="home-requests-description"
        >
          {requestEntry}
          <ChevronRightIcon
            className="sc-home-request-chevron"
            aria-hidden="true"
          />
        </Link>
      ) : (
        <section
          className="sc-home-request-entry"
          aria-labelledby="home-requests-title"
        >
          {requestEntry}
        </section>
      )}
      <div className="sc-home-grid">
        {sections.map(s => {
          switch (s) {
            case 'quickActions':
              return null;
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
              return <AwaitingCleanup key={s} />;
            case 'recentlyVisited':
              // 5, not maxItems: a longer list stops being "recent".
              return <RecentlyVisited key={s} max={5} />;
            case 'favouriteTemplates':
              return null;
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
