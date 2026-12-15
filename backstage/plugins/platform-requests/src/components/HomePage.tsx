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
import {
  Request,
  isTerminal,
  projectLabel,
} from '@internal/plugin-platform-common';
import {
  Page,
  Card,
  PlutoMark,
  PixelStar,
  identityOption,
  usePlutoLanguage,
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
      // projects" are. Names are not a reliable signal: prod imports AD
      // groups by sAMAccountName, which has no PLATFORM_ prefix.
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
        projects: refs
          .map((ref, index) => {
            const groupEntity = groups[index] as Entity | undefined;
            const pickerLabel = groupEntity
              ? identityOption(groupEntity, 'spec.profile.displayName').label
              : '';
            return {
              ref,
              name: projectLabel(pickerLabel || parseEntityRef(ref).name),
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
  const { isHebrew, t } = usePlutoLanguage();
  const projects = user?.projects;
  return (
    <section
      className="sc-home-projects"
      aria-label={isHebrew ? 'פרויקטי פלטפורמה' : 'Platform projects'}
    >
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
          <h2>{t('Not part of a platform project yet')}</h2>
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
              </>
            ) : (
              <>
                <p>
                  <strong>Which projects appear here?</strong> Pluto lists
                  projects based on your membership in Active Directory groups
                  whose names start with{' '}
                  <bdi dir="ltr" translate="no">
                    <code>PLATFORM_</code>
                  </bdi>
                  .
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
    </section>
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
  const { t } = usePlutoLanguage();
  const requests = useApi(requestsApiRef);
  const [rows, setRows] = useState<Request[]>();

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
  }, [requests]);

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

/** Optional decorative mark at its configured position in the home grid. */
function PlutoBlock() {
  return (
    <div className="sc-pluto-block">
      <PlutoMark decorative />
    </div>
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
        <ol
          className="sc-home-request-steps"
          aria-label={t('How to create a request')}
        >
          <li>
            <span className="sc-home-request-step-number" aria-hidden="true">
              1
            </span>
            <span>{t('Choose a category and resource')}</span>
          </li>
          <li>
            <span className="sc-home-request-step-number" aria-hidden="true">
              2
            </span>
            <span>{t('Choose Create or Delete')}</span>
          </li>
          <li>
            <span className="sc-home-request-step-number" aria-hidden="true">
              3
            </span>
            <span>{t('Submit and track it in Requests')}</span>
          </li>
        </ol>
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
      <section
        className="sc-home-request-entry"
        aria-labelledby="home-requests-title"
        aria-describedby="home-requests-description"
      >
        {requestEntry}
      </section>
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
