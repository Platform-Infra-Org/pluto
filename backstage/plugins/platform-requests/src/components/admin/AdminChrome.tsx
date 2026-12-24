import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Card,
  CardBody,
  EmptyState,
  Page,
  PageHeader,
  TEMPLE,
  usePlutoLanguage,
} from '@internal/plugin-platform-ui';
import { ConfigData, useConfigData } from './useConfigData';

/**
 * What every Admin sub-page shares: a link back to the hub, then one visible
 * page title — the same pattern as a request page. Backstage's PluginHeader
 * hid its h1 whenever it showed breadcrumbs, leaving no visible title.
 */
export function AdminChrome({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const { t } = usePlutoLanguage();
  return (
    <Page>
      <Link className="sc-link sc-request-back" to="/admin">
        {t('Back to admin settings')}
      </Link>
      <PageHeader title={t(title)} />
      {children}
    </Page>
  );
}

/**
 * A sub-page of Admin: breadcrumb back to the hub, then the config data once
 * it has loaded, or the error, or — for an empty tree — what would fill it.
 */
export function AdminSubPage({
  title,
  needsTree = false,
  children,
}: {
  title: string;
  /** Show the empty state when no coordinates are loaded. */
  needsTree?: boolean;
  children: (data: ConfigData) => ReactNode;
}) {
  const { data, error } = useConfigData();
  const { t } = usePlutoLanguage();
  return (
    <AdminChrome title={title}>
      {error && (
        <Card>
          <CardBody>
            <Badge tone="destructive">
              {t('Could not load the config API')}
            </Badge>{' '}
            <span className="sc-muted">
              <bdi dir="auto">{error}</bdi>
            </span>
          </CardBody>
        </Card>
      )}
      {data && needsTree && !data.nodes.length && (
        <Card>
          <CardBody>
            <EmptyState
              sprite={TEMPLE}
              title={t('No coordinates loaded yet')}
              hint={t(
                'Pluto imports them once from config-api — see "Migrate from config-api" in the docs.',
              )}
            />
          </CardBody>
        </Card>
      )}
      {data && (!needsTree || data.nodes.length > 0) && children(data)}
    </AdminChrome>
  );
}
