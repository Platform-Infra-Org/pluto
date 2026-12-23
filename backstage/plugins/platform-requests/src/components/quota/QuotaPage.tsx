import { useEffect, useState } from 'react';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { Navigate } from 'react-router-dom';
import { ButtonLink, PluginHeader } from '@backstage/ui';
import {
  Badge,
  Card,
  CardBody,
  isQuotaEnabled,
  Page,
  usePlutoLanguage,
  usePlatformDataRevision,
} from '@internal/plugin-platform-ui';
import { platformConfigApiRef, QuotaView } from '../../platformConfigApi';
import { QuotaRing } from './QuotaRing';

type Location = { label: string; path: string };

/** The Change quota template, with project and location filled in. */
export const changeQuotaUrl = (project: string, location: string) =>
  `/create/templates/default/change-quota?formData=${encodeURIComponent(
    JSON.stringify({ project, location }),
  )}`;

export const syncedAgo = (iso: string, now = Date.now(), locale = 'en-US') => {
  const min = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (locale === 'he-IL') {
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    return `סנכרון ${relative.format(-Math.max(0, min), 'minute')}`;
  }
  return min < 1 ? 'synced just now' : `synced ${min} min ago`;
};

/** A project's quota per location, read-only; changes go through a request. */
export function QuotaPage() {
  // Quotas off: a typed or bookmarked URL goes home, as the nav entry is gone.
  if (!isQuotaEnabled(useApi(configApiRef))) {
    return <Navigate to="/" replace />;
  }
  return <Quotas />;
}

function Quotas() {
  const api = useApi(platformConfigApiRef);
  const { locale, t } = usePlutoLanguage();
  const dataRevision = usePlatformDataRevision();
  const [projects, setProjects] = useState<string[]>();
  const [locations, setLocations] = useState<Location[]>([]);
  const [project, setProject] = useState('');
  const [location, setLocation] = useState('');
  const [quotas, setQuotas] = useState<QuotaView[]>(); // undefined while loading
  const [error, setError] = useState<string>();

  useEffect(() => {
    Promise.all([api.getQuotaProjects(), api.getQuotaLocations()])
      .then(([ps, ls]) => {
        setProjects(ps);
        setLocations(ls);
        setProject(ps[0] ?? '');
        setLocation(ls[0]?.path ?? '');
      })
      .catch(e => setError(String(e)));
  }, [api]);

  useEffect(() => {
    if (!project) return undefined;
    let live = true;
    // Never show one project's numbers under another's selection.
    setQuotas(undefined);
    setError(undefined);
    api
      .getQuotas(project)
      .then(q => live && setQuotas(q))
      .catch(e => live && setError(String(e)));
    return () => {
      live = false;
    };
  }, [api, project, dataRevision]);

  const quota = quotas?.find(q => q.location === location);

  return (
    <>
      <PluginHeader
        title={t('Quota')}
        customActions={
          project &&
          location && (
            <ButtonLink href={changeQuotaUrl(project, location)}>
              {t('Request a change')}
            </ButtonLink>
          )
        }
      />
      <Page>
        {error && (
          <Card>
            <CardBody>
              <Badge tone="destructive">{t('Could not load quotas')}</Badge>{' '}
              <span className="sc-muted">
                <bdi dir="auto">{error}</bdi>
              </span>
            </CardBody>
          </Card>
        )}
        {!projects && !error && (
          <Card>
            <CardBody>
              <div className="sc-muted" role="status" aria-live="polite">
                {t('Loading…')}
              </div>
            </CardBody>
          </Card>
        )}
        {projects && !projects.length && (
          <div className="sc-muted">
            {t('You are not a member of any project.')}
          </div>
        )}
        {!!projects?.length && (
          <div className="sc-quota-pickers">
            <div className="sc-field">
              <label className="sc-label" htmlFor="quota-project">
                {t('Project')}
              </label>
              <select
                id="quota-project"
                dir="ltr"
                className="sc-select"
                value={project}
                onChange={e => setProject(e.target.value)}
              >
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
                dir="auto"
                className="sc-select"
                value={location}
                onChange={e => setLocation(e.target.value)}
              >
                {locations.map(l => (
                  <option key={l.path} value={l.path}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        {!!projects?.length && !quotas && !error && (
          <Card>
            <CardBody>
              <div className="sc-muted" role="status" aria-live="polite">
                {t('Loading…')}
              </div>
            </CardBody>
          </Card>
        )}
        {quotas && !quota && (
          <div className="sc-muted">{t('No locations configured.')}</div>
        )}
        {quota && (
          <Card className="sc-quota-card">
            <CardBody>
              {(quota.used.syncedAt || quota.usageStale) && (
                <div className="sc-muted">
                  {quota.used.syncedAt &&
                    syncedAgo(quota.used.syncedAt, Date.now(), locale)}{' '}
                  {quota.usageStale && (
                    <Badge tone="warning">{t('Stale')}</Badge>
                  )}
                </div>
              )}
              {/* Keyed by what it shows, so the fill animation replays on
                  every project or location change. */}
              <div className="sc-quota-rings" key={`${project}/${location}`}>
                <QuotaRing
                  label="CPU"
                  unit="cores"
                  used={quota.used.cpuCores}
                  limit={quota.limits.cpuCores}
                />
                <QuotaRing
                  label="Memory"
                  unit="GiB"
                  used={quota.used.memoryGib}
                  limit={quota.limits.memoryGib}
                />
                <QuotaRing
                  label="Storage"
                  unit="GiB"
                  used={quota.used.storageGib}
                  limit={quota.limits.storageGib}
                />
              </div>
            </CardBody>
          </Card>
        )}
      </Page>
    </>
  );
}
// platform-ai-v291-live-ui-sync
