import { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { PluginHeader } from '@backstage/ui';
import VerifiedUserIcon from '@material-ui/icons/VerifiedUser';
import {
  Badge,
  Card,
  CardBody,
  EmptyState,
  Page,
  TEMPLE,
} from '@internal/plugin-platform-ui';
import { ConfigData, useConfigData } from './useConfigData';

/** The bar every Admin sub-page shares: "Admin settings › <title>". */
export function AdminChrome({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  return (
    <>
      {/* Backstage's own page bar, as on Settings: "Admin settings › Page". */}
      <PluginHeader
        icon={<VerifiedUserIcon />}
        title="Admin settings"
        breadcrumbs={[
          { label: 'Admin settings', href: '/admin' },
          { label: title, href: pathname },
        ]}
      />
      <Page ltr>{children}</Page>
    </>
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
  return (
    <AdminChrome title={title}>
      {error && (
        <Card>
          <CardBody>
            <Badge tone="destructive">Could not load the config API</Badge>{' '}
            <span className="sc-muted">{error}</span>
          </CardBody>
        </Card>
      )}
      {data && needsTree && !data.nodes.length && (
        <Card>
          <CardBody>
            <EmptyState
              sprite={TEMPLE}
              title="No coordinates loaded yet"
              hint='Pluto imports them once from config-api — see "Migrate from config-api" in the docs.'
            />
          </CardBody>
        </Card>
      )}
      {data && (!needsTree || data.nodes.length > 0) && children(data)}
    </AdminChrome>
  );
}
