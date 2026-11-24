import WarningIcon from '@material-ui/icons/Warning';
import { useEffect, useMemo, useState } from 'react';
import {
  configApiRef,
  identityApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { Link } from '@backstage/core-components';
import {
  Request,
  actorIdOf,
  mayAccessCleanup,
} from '@internal/plugin-platform-common';
import { requestsApiRef } from '../api';

/** Pending cleanup in the caller's backend-filtered personal/team scope. */
export function AwaitingCleanup() {
  const api = useApi(requestsApiRef);
  const identity = useApi(identityApiRef);
  const config = useApi(configApiRef);
  const adminGroups = useMemo(
    () =>
      config.getOptionalStringArray('platform.rbac.adminGroups') ?? [
        'group:default/platform-admins',
      ],
    [config],
  );
  const [rows, setRows] = useState<Request[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const [requests, me] = await Promise.all([
          api.list(),
          identity.getBackstageIdentity(),
        ]);
        if (!live) return;
        setRows(
          requests.filter(
            r =>
              r.cleanupKey &&
              !r.parentCleanupId &&
              r.kind === 'DELETE' &&
              r.state === 'PENDING_APPROVAL' &&
              mayAccessCleanup(
                r,
                me.ownershipEntityRefs,
                actorIdOf(me.userEntityRef),
                me.ownershipEntityRefs.some(group =>
                  adminGroups.includes(group),
                ),
              ),
          ),
        );
        setError(undefined);
      } catch (e) {
        if (live) setError(String(e));
      }
    };
    load();
    const timer = window.setInterval(load, 15000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [api, identity, adminGroups]);

  const count = rows?.length ?? 0;
  if (!error && count === 0) return null;

  const title = error
    ? 'Cleanup status unavailable'
    : `${count.toLocaleString()} cleanup ${
        count === 1 ? 'request' : 'requests'
      } pending approval`;

  return (
    <section
      className="sc-home-cleanup-area"
      aria-labelledby="home-cleanup-title"
    >
      <WarningIcon
        className="sc-home-cleanup-icon"
        aria-hidden="true"
      />
      <div className="sc-home-cleanup-copy">
        <h2 id="home-cleanup-title">{title}</h2>
        <p>
          {error
            ? 'Open the cleanup queue to check the latest requests.'
            : 'Review promptly. Resources from failed or stopped requests may still exist. A platform admin must approve cleanup.'}
        </p>
      </div>
      <Link
        to="/requests?tab=cleanup"
        className="sc-btn sc-btn-outline sc-home-cleanup-link"
      >
        Review cleanup requests
      </Link>
    </section>
  );
}
