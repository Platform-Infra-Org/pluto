import { useEffect, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import { notificationsApiRef } from '@backstage/plugin-notifications';

const REFRESH_INTERVAL_MS = 30_000;

/** Unread notification count, refreshed every 30s and on window focus. */
export function useUnreadNotifications(): number {
  const notificationsApi = useApi(notificationsApiRef);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let active = true;

    const refresh = () => {
      notificationsApi
        .getStatus()
        .then(status => {
          if (active) setUnread(status.unread);
        })
        // A notification failure should not break the global app shell.
        .catch(() => undefined);
    };

    refresh();
    const interval = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    window.addEventListener('focus', refresh);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, [notificationsApi]);

  return unread;
}
