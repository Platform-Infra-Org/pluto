import Tooltip from '@material-ui/core/Tooltip';
import WarningOutlinedIcon from '@material-ui/icons/WarningOutlined';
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

  if (!error && !rows?.length) return null;
  const label = error
    ? 'Cleanup status unavailable — open cleanup'
    : `Awaiting cleanup (${rows!.length}) — open cleanup`;
  const explanation = (
    <div style={{ padding: 4, fontSize: 13, lineHeight: 1.6 }}>
      <div lang="he" dir="rtl">
        {error
          ? 'לא ניתן לטעון את מצב הניקוי. יש לפתוח את עמוד הניקוי כדי לבדוק את הפרטים.'
          : 'משאבים יתומים עלולים להישאר לאחר שתהליך היצירה נכשל או נעצר באמצע. לחצו לצפייה בבקשות הניקוי של הצוות ולבדיקת המשאבים לפני בקשת מחיקה.'}
      </div>
      <div
        lang="en"
        dir="ltr"
        style={{ marginTop: 8, textAlign: 'right', fontWeight: 600 }}
      >
        Admin approval is required.
      </div>
    </div>
  );
  return (
    <Tooltip title={explanation} arrow placement="bottom" enterTouchDelay={0}>
      <Link
        to="/requests?tab=cleanup"
        className="sc-cleanup-shortcut"
        aria-label={label}
      >
        <WarningOutlinedIcon aria-hidden="true" />
        <span>Awaiting cleanup</span>
        <span className="sc-cleanup-shortcut-count" aria-hidden="true">
          {error ? '!' : rows!.length}
        </span>
      </Link>
    </Tooltip>
  );
}
