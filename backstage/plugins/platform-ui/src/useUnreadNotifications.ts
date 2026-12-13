import { useEffect, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';

const REFRESH_INTERVAL_MS = 30_000;

/** Unread notification count, refreshed every 30s and on window focus. */
export function useUnreadNotifications(): number {
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let active = true;

    const loadStatus = async () => {
      try {
        const base = await discovery.getBaseUrl('notifications');
        const response = await fetchApi.fetch(`${base}/status`);
        if (!response.ok) return;
        const { unread: count } = await response.json();
        if (active && typeof count === 'number') setUnread(count);
      } catch {
        // Keep the sidebar usable if notifications are unavailable.
      }
    };

    const refresh = () => {
      void loadStatus();
    };
    refresh();
    const interval = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    window.addEventListener('focus', refresh);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, [discovery, fetchApi]);

  return unread;
}
