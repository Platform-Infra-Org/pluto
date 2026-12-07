import { useEffect, useState } from 'react';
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

export function OwnedResources({
  max = 0,
  standalone = false,
}: {
  max?: number;
  standalone?: boolean;
}) {
  const { t } = usePlutoLanguage();
  const catalog = useApi(catalogApiRef);
  const identity = useApi(identityApiRef);
  const namespace = useCatalogNamespace();
  const [rows, setRows] = useState<OwnedResource[]>();
  const [failed, setFailed] = useState(false);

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
          {rows && ` (${rows.length.toLocaleString()})`}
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
      {!!rows?.length && (
        <ul className="sc-card-b sc-home-resource-list">
          {(max > 0 ? rows.slice(0, max) : rows).map(r => {
            const path = catalogPath(
              r.namespace ?? namespace,
              'resource',
              r.name,
            );
            return (
              <li key={path}>
                <h3>
                  <Link to={path} className="sc-link" title={r.name}>
                    {r.title ?? r.name}
                  </Link>
                </h3>
                {r.description && <p>{r.description}</p>}
                <dl>
                  <dt>{t('Type')}</dt>
                  <dd>{r.type}</dd>
                  <dt>{t('Owner')}</dt>
                  <dd>{displayEntityRef(r.owner)}</dd>
                  <dt>{t('Created')}</dt>
                  <dd>{formatResourceDate(r.createdAt)}</dd>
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
                    {t('Related requests')}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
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
