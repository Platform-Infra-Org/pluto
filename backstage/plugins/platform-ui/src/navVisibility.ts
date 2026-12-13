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

/**
 * `isAdmin` is undefined while the identity is still loading, which counts as
 * not-an-admin — the admin links appearing a beat after the rest is a smaller
 * flaw than them showing to everyone and then vanishing. `grafanaConfigured`
 * defaults to false for the same reason.
 */
export function navItemVisible(
  href: string,
  isAdmin: boolean | undefined,
  grafanaConfigured: boolean = false,
): boolean {
  if (HIDDEN_NAV_HREFS.includes(href)) return false;
  if (GRAFANA_NAV_HREFS.includes(href) && !grafanaConfigured) return false;
  return isAdmin === true || !ADMIN_NAV_HREFS.includes(href);
}
