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
} from '@internal/plugin-platform-ui';
import { ConfigData, useConfigData } from './useConfigData';

/**
 * A sub-page of Admin: breadcrumb back to the hub, then the config data once
 * it has loaded, or the error, or — for an empty tree — what would fill it.
 */
export function AdminSubPage({
  title,
  subtitle,
  needsTree = false,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Show the empty state when no coordinates are loaded. */
  needsTree?: boolean;
  children: (data: ConfigData) => ReactNode;
}) {
  const { data, error } = useConfigData();
  return (
    <Page>
      {/* Same back link as New Request's steps, above a plain title. */}
      <Link className="sc-request-catalog-back" to="/admin">
        ← Admin
      </Link>
      <PageHeader title={title} subtitle={subtitle} />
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
    </Page>
  );
}
