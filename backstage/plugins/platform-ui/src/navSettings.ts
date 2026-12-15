import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import type { NavOverrides } from './navVisibility';

const OVERRIDES_EVENT = 'sc-nav-overrides';

/**
 * Admin overrides for the sidebar, from `GET /nav-visibility` on
 * platform-requests-backend. `undefined` until the first answer: the sidebar
 * uses the built-in defaults meanwhile, and on a failed fetch, so an outage
 * shows the stock sidebar rather than none. A save from Admin settings is
 * applied at once through `publishNavOverrides`, without a reload.
 */
export function useNavOverrides(): NavOverrides | undefined {
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const [overrides, setOverrides] = useState<NavOverrides>();

  useEffect(() => {
    let live = true;
    (async () => {
      const base = await discovery.getBaseUrl('platform-requests');
      const res = await fetchApi.fetch(`${base}/nav-visibility`);
      if (!res.ok) return;
      const body = (await res.json()) as { overrides: NavOverrides };
      if (live) setOverrides(body.overrides);
    })().catch(() => undefined);
    const onSaved = (e: Event) =>
      setOverrides((e as CustomEvent<NavOverrides>).detail);
    window.addEventListener(OVERRIDES_EVENT, onSaved);
    return () => {
      live = false;
      window.removeEventListener(OVERRIDES_EVENT, onSaved);
    };
  }, [discovery, fetchApi]);

  return overrides;
}

/** Tell the sidebar about freshly saved overrides. */
export function publishNavOverrides(overrides: NavOverrides) {
  window.dispatchEvent(new CustomEvent(OVERRIDES_EVENT, { detail: overrides }));
}

/** A sidebar entry, as the app discovered it. */
export type NavEntry = { href: string; title: string };

// Every page the app offers a nav entry for, hidden ones included. CustomNav
// is the only place that sees the discovered items, so it publishes them here
// for the Admin screen that configures them.
let entries: NavEntry[] = [];
const listeners = new Set<() => void>();

export function setNavEntries(next: NavEntry[]) {
  const same =
    next.length === entries.length &&
    next.every(
      (e, i) => e.href === entries[i].href && e.title === entries[i].title,
    );
  if (same) return;
  entries = next;
  listeners.forEach(l => l());
}

export function useNavEntries(): NavEntry[] {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => entries,
  );
}
