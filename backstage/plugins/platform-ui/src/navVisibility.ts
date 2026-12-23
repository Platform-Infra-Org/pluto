/**
 * Which discovered nav items the sidebar offers.
 *
 * Kept apart from CustomNav so the rule is a pure function with a test, rather
 * than something you can only check by rendering the nav.
 */

/**
 * Routes that exist but are never offered in the sidebar, to anyone.
 *
 * `/catalog-graph` renders filters only until it is given a root entity, and
 * the page has no picker for one — Backstage expects you to arrive from an
 * entity. The relations card links to it with the root already set.
 */
// The request template route is reached through the action on Requests.
export const HIDDEN_NAV_HREFS = [
  '/catalog-graph',
  '/create',
  '/request-catalog',
  // These tools remain reachable directly, but are not primary Pluto flows.
  '/api-docs',
  '/docs',
  '/catalog-import',
  '/search',
  // Reached from Admin settings, not the sidebar.
  '/admin/visualizer',
];

/**
 * Routes offered to platform admins only (`platform.rbac.adminGroups`).
 *
 * The Admin page is the hub for platform settings, the config API and the
 * operator tools (the app visualizer and maintenance live under it). Hiding it
 * from non-admins is decluttering, not access control: the routes still
 * resolve if typed, and what may actually be done there is decided by backend
 * policy.
 */
export const ADMIN_NAV_HREFS = ['/admin'];

/**
 * Routes offered only when the feature behind them is configured.
 *
 * `/dashboard` is an embedded Grafana and nothing else. With no
 * `platform.grafana`, the page redirects home — so offering the tab would be
 * offering a round trip to where you already were.
 */
export const GRAFANA_NAV_HREFS = ['/dashboard'];

/** Routes offered only with `platform.quota.enabled` (see quota.ts). */
export const QUOTA_NAV_HREFS = ['/quota'];

/** Who a sidebar item is offered to. */
export type NavAudience = 'all' | 'admins' | 'nobody';

/** Admin overrides, by href, from Admin settings › Sidebar visibility. */
export type NavOverrides = Record<string, NavAudience>;

export const NAV_AUDIENCES: NavAudience[] = ['all', 'admins', 'nobody'];

/**
 * The Admin tab itself is always admins-only: offering it to everyone would
 * show a page non-admins cannot use, and hiding it would lock every admin out
 * of the screen that could undo it.
 */
export const LOCKED_NAV_HREFS = ['/admin'];

/** Who an item is offered to before any admin override. */
export function defaultNavAudience(href: string): NavAudience {
  if (HIDDEN_NAV_HREFS.includes(href)) return 'nobody';
  if (ADMIN_NAV_HREFS.includes(href)) return 'admins';
  return 'all';
}

/** The audience in force: an admin override if there is one, else the default. */
export function navAudience(
  href: string,
  overrides?: NavOverrides,
): NavAudience {
  if (LOCKED_NAV_HREFS.includes(href)) return 'admins';
  return overrides?.[href] ?? defaultNavAudience(href);
}

/**
 * `isAdmin` is undefined while the identity is still loading, which counts as
 * not-an-admin — the admin links appearing a beat after the rest is a smaller
 * flaw than them showing to everyone and then vanishing. `features` default
 * to off for the same reason. A Grafana or Quota tab stays hidden with its
 * feature off whatever the override: it would only redirect home.
 */
export function navItemVisible(
  href: string,
  isAdmin: boolean | undefined,
  features: { grafana?: boolean; quota?: boolean } = {},
  overrides?: NavOverrides,
): boolean {
  if (GRAFANA_NAV_HREFS.includes(href) && !features.grafana) return false;
  if (QUOTA_NAV_HREFS.includes(href) && !features.quota) return false;
  const audience = navAudience(href, overrides);
  if (audience === 'nobody') return false;
  return audience === 'all' || isAdmin === true;
}

/** Pinned to the top, in this order, until an admin saves an order. */
export const DEFAULT_NAV_FIRST = ['/', '/requests', '/resources'];

/**
 * Sidebar order. Items in the saved `order` come first, as saved; any it does
 * not name (a page added since, or no order saved yet) follow in the default
 * order: the pinned ones, then by title. Locked items (Admin) are always last,
 * whatever was saved.
 */
export function orderNavItems<T extends { href: string; title: string }>(
  items: T[],
  order: string[] = [],
): T[] {
  const rank = (href: string, list: string[]) => {
    const i = list.indexOf(href);
    return i === -1 ? Infinity : i;
  };
  return [...items].sort((a, b) => {
    const locked =
      Number(LOCKED_NAV_HREFS.includes(a.href)) -
      Number(LOCKED_NAV_HREFS.includes(b.href));
    if (locked) return locked;
    const saved = rank(a.href, order) - rank(b.href, order);
    if (saved) return saved;
    const pinned =
      rank(a.href, DEFAULT_NAV_FIRST) - rank(b.href, DEFAULT_NAV_FIRST);
    if (pinned) return pinned;
    return a.title.localeCompare(b.title);
  });
}
