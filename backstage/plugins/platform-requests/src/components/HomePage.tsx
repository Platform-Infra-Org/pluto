import { useEffect, useState } from 'react';
import AddIcon from '@material-ui/icons/Add';
import InboxOutlinedIcon from '@material-ui/icons/InboxOutlined';
import {
  useApi,
  configApiRef,
  identityApiRef,
} from '@backstage/core-plugin-api';
import { parseEntityRef, type Entity } from '@backstage/catalog-model';
import { Link } from '@backstage/core-components';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Request, isTerminal } from '@internal/plugin-platform-common';
import {
  Page,
  Card,
  CardHeader,
  CardBody,
  PlutoMark,
  PixelStar,
  usePlutoLanguage,
  usePlatformDataRevision,
} from '@internal/plugin-platform-ui';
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

      // A project is a catalog group in namespace `default`: the same rule
      // the config API uses for quota, so both agree on what "your
      // projects" are. Other directory groups live in other namespaces.
      const refs = [...new Set(account.ownershipEntityRefs)].filter(ref => {
        const { kind, namespace } = parseEntityRef(ref);
        return kind === 'group' && namespace === 'default';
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
        // Shown by name, as the quota screens show them. Not the display
        // name: for projects that is the AD description.
        projects: refs
          .map((ref, index) => ({
            ref,
            name:
              (groups[index] as Entity | undefined)?.metadata.name ??
              parseEntityRef(ref).name,
          }))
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
  const { isHebrew, t } = usePlutoLanguage();
  const projects = user?.projects;
  return (
    <Card className="sc-home-project-card">
      <CardHeader title={t('My Project')} />
      <CardBody>
        <div className="sc-home-projects">
          <div aria-live="polite">
            {!user && <p>{t('Loading your platform projects…')}</p>}
            {user && !projects && (
              <p>
                {t(
                  'Couldn’t load your platform projects. Refresh the page to try again.',
                )}
              </p>
            )}
            {projects?.length === 0 && (
              <h3>{t('Not part of a platform project yet')}</h3>
            )}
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
              <summary>{t('How project membership works')}</summary>
              <div
                className="sc-project-membership-copy"
                lang={isHebrew ? 'he' : 'en'}
                dir={isHebrew ? 'rtl' : 'ltr'}
              >
                {isHebrew ? (
                  <>
                    <p>
                      <strong>אילו פרויקטים מופיעים כאן?</strong> ב־
                      <bdi dir="ltr" translate="no">
                        Pluto
                      </bdi>{' '}
                      מוצגים הפרויקטים שבהם קיימת חברות בקבוצת ה־
                      <bdi dir="ltr" translate="no">
                        Active Directory
                      </bdi>{' '}
                      שלהם.
                    </p>
                    <p>
                      <strong>מה החברות מאפשרת?</strong> החברות בקבוצות עוזרת
                      לקבוע לאילו משאבים ובקשות בפרויקט ניתן לגשת.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      <strong>Which projects appear here?</strong> Pluto lists
                      the projects whose Active Directory project group you are
                      a member of.
                    </p>
                    <p>
                      <strong>What does membership provide?</strong> Group
                      membership helps determine which project resources and
                      requests you can access.
                    </p>
                  </>
                )}
              </div>
            </details>
          )}
          {projects?.length === 0 && (
            <div className="sc-home-project-actions">
              <Link to={createUrl} className="sc-btn sc-btn-outline">
                {t('Create a project')}
              </Link>
              <Link to={joinUrl} className="sc-btn sc-btn-outline">
                {t('Join an existing project')}
              </Link>
            </div>
          )}
          {!!projects?.length && (
            <Link to="/resources" className="sc-link">
              {t('Your resources')}
            </Link>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

function TourButton() {
  const { t } = usePlutoLanguage();
  return (
    <button
      type="button"
      className="sc-btn sc-btn-outline sc-tour"
      onClick={() => window.dispatchEvent(new Event('platform:quickstart'))}
    >
      {t('Take the tour')}
      <span className="sc-tour-stars" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map(i => (
          <PixelStar key={i} className={`sc-tour-star sc-tour-star-${i}`} />
        ))}
      </span>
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
              <bdi dir="auto" translate="no">
                {titleOf(request.resourceName, titles)}
              </bdi>{' '}
              <span className="sc-muted">
                <bdi dir="ltr" translate="no">
                  #{request.id}
                </bdi>
              </span>
            </Link>
            <div className="sc-home-request-meta sc-muted">
              <bdi dir="auto" translate="no">
                {templateTitles.get(request.resourceType) ??
                  request.resourceType}
              </bdi>
              {requesterNames && (
                <>
                  {' '}
                  ·{' '}
                  <bdi dir="auto">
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
  const { t } = usePlutoLanguage();
  const requests = useApi(requestsApiRef);
  const [rows, setRows] = useState<Request[]>();
  const dataRevision = usePlatformDataRevision();

  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    requests
      .list()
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
  }, [requests, dataRevision]);

  // One call per card, over the rows this card actually shows.
  const shown = cap(rows ?? [], max);
  const titles = useResourceTitles(shown.map(r => r.resourceName));

  return (
    <Card className="sc-home-requests sc-home-standing">
      <div className="sc-card-h sc-home-queue-heading">
        <h2 id="home-open-requests" className="sc-card-title">
          {t('Your teams’ open requests')}
        </h2>
        <Link to="/requests" className="sc-link">
          {t('View team requests')}
        </Link>
      </div>
      {!rows && (
        <div role="status" className="sc-card-b sc-muted">
          {failed
            ? t(
                'Couldn’t load your open requests. Refresh the page to try again.',
              )
            : t('Loading…')}
        </div>
      )}
      {rows?.length === 0 && (
        <div className="sc-home-request-empty" role="status">
          <span className="sc-home-request-empty-icon" aria-hidden="true">
            <InboxOutlinedIcon />
          </span>
          <p>{t('You or your teams have no open requests.')}</p>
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
  const { t } = usePlutoLanguage();
  const requests = useApi(requestsApiRef);
  const [rows, setRows] = useState<Request[]>();
  const dataRevision = usePlatformDataRevision();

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
  }, [requests, dataRevision]);

  // One call per card, over the rows this card actually shows.
  const shown = cap(rows ?? [], max);
  const titles = useResourceTitles(shown.map(r => r.resourceName));
  const requesterNames = useUserDisplayNames(shown.map(r => r.requester));

  if (rows?.length === 0) return null;

  return (
    <Card className="sc-home-requests sc-home-approvals">
      <div className="sc-card-h sc-home-queue-heading">
        <h2 id="home-request-reviews" className="sc-card-title">
          {t('Requests for your review')}
        </h2>
        <Link to="/requests?tab=approval" className="sc-link">
          {t('View approval queue')}
        </Link>
      </div>
      {!rows && (
        <div role="status" className="sc-card-b sc-muted">
          {failed
            ? t(
                'Couldn’t load requests for review. Refresh the page to try again.',
              )
            : t('Loading…')}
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

export function HomePage() {
  const { isHebrew, t } = usePlutoLanguage();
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
  const greetingName = user?.name;
  const welcomeTitle =
    isHebrew && title === 'Welcome to Pluto' ? t(title) : title;
  const requestEntry = (
    <>
      <div className="sc-home-request-copy">
        <h2 id="home-requests-title">{t('Requests')}</h2>
        <p className="sc-sub" id="home-requests-description">
          {isHebrew &&
          subtitle ===
            'Start and track infrastructure requests, or review requests that need your input.'
            ? t('Track your requests and review the ones that need your input.')
            : subtitle}
        </p>
      </div>
      <div className="sc-home-request-actions">
        <Link
          to="/request-catalog"
          className="sc-btn sc-btn-primary sc-home-create-request"
        >
          <AddIcon aria-hidden="true" fontSize="small" />
          {t('Create a request')}
        </Link>
        <Link
          to="/requests"
          className="sc-btn sc-btn-outline sc-home-view-requests"
        >
          {t('View your requests')}
        </Link>
      </div>
      <details className="sc-home-request-guide">
        <summary>{t('How to create a request')}</summary>
        <ol className="sc-home-request-steps">
          <li>{t('Choose a category and resource')}</li>
          <li>{t('Choose Create or Delete')}</li>
          <li>{t('Submit and track it in Requests')}</li>
        </ol>
      </details>
      <div className="sc-home-planet" aria-hidden="true">
        <PlutoMark decorative />
      </div>
    </>
  );

  return (
    <Page>
      <header className="sc-home-welcome">
        <div className="sc-home-welcome-top">
          <h1 className="sc-h1 sc-home-greeting">
            {greetingName ? (
              <>
                {t('Hi')}{' '}
                <bdi dir="auto" translate="no">
                  {greetingName}
                </bdi>
              </>
            ) : (
              welcomeTitle
            )}
          </h1>
          <TourButton />
        </div>
      </header>
      <div className="sc-home-overview">
        <section
          className="sc-home-request-entry"
          aria-labelledby="home-requests-title"
          aria-describedby="home-requests-description"
        >
          {requestEntry}
        </section>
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
      </div>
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
              // Older configurations place the mark in the lower grid.
              return null;
            default:
              return null;
          }
        })}
      </div>
    </Page>
  );
}
// platform-ai-v291-live-ui-sync
