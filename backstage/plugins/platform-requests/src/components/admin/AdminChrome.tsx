import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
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
      {/* A settings breadcrumb, not a 30px page title: body-size, like the
          catalog's own header links. */}
      <div className="sc-header">
        <div>
          <h1 className="sc-crumbs">
            <VerifiedUserIcon aria-hidden="true" className="sc-crumbs-icon" />
            <Link to="/admin">Admin settings</Link>
            <span className="sc-crumbs-sep" aria-hidden="true">
              ›
            </span>
            <span aria-current="page">{title}</span>
          </h1>
          {subtitle && <div className="sc-sub">{subtitle}</div>}
        </div>
      </div>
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
