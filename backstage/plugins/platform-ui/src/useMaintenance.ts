import { useEffect, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';

/* A generic, payload-free UI invalidation signal. */
export function usePlatformDataRevision(): number {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision(r => r + 1);
    window.addEventListener('pluto:platform-data-changed', refresh);
    return () =>
      window.removeEventListener('pluto:platform-data-changed', refresh);
  }, []);
  return revision;
}

/**
 * Is the platform in maintenance mode?
 *
 * Reads `GET /maintenance` from platform-requests-backend. `undefined` while
 * the first answer is in flight, so a caller can render children instead of
 * flashing a maintenance page at every user on every load.
 *
 * Fails open: a fetch that errors resolves `false`, never `true`. The backend
 * is the real gate (it refuses new requests from non-admins while maintenance
 * is on); this hook is a courtesy that must never lock everyone out of a form
 * the backend would have accepted just because the frontend couldn't reach it.
 */
export function useMaintenance(): boolean | undefined {
  const dataRevision = usePlatformDataRevision();
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const [enabled, setEnabled] = useState<boolean | undefined>();

  useEffect(() => {
    let live = true;
    (async () => {
      const base = await discovery.getBaseUrl('platform-requests');
      const res = await fetchApi.fetch(`${base}/maintenance`);
      if (!res.ok) throw new Error(`${res.status}`);
      const body = (await res.json()) as { enabled: boolean };
      if (live) setEnabled(body.enabled);
    })().catch(() => {
      if (live) setEnabled(false);
    });
    return () => {
      live = false;
    };
  }, [discovery, fetchApi, dataRevision]);

  return enabled;
}
// platform-ai-v291-live-ui-sync
