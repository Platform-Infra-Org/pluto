/**
 * A root class per route, so CSS can scope a rule to one page.
 *
 * Material-UI drops a component's `makeStyles` name in production builds —
 * `BackstageItemCardGrid-root` becomes `jss86` — so a selector cannot name the
 * scaffolder's card grid. Only `Mui*` classes survive, and those are far too
 * general to style on their own: `.MuiCard-root` is every card in the app.
 * Scoping by route is what makes a general selector specific again.
 */
const ROUTES: Array<{ prefix: string; className: string }> = [
  // First match wins, so the more specific prefix has to come first. The
  // scaffolder task page lives under /create but shares nothing with the
  // template cards: without this entry it inherits every `.sc-route-create`
  // rule, including the frieze on a card's first child that paints over the
  // task page's options button.
  { prefix: '/create/tasks', className: 'sc-route-task' },
  { prefix: '/create', className: 'sc-route-create' },
  // The API explorer is the one native page that puts a bui Header above a
  // Backstage Content instead of a bui Container, so its title and its table
  // are laid out by two different gutters. See the rule in styles.ts.
  { prefix: '/api-docs', className: 'sc-route-api-docs' },
  { prefix: '/settings', className: 'sc-route-settings' },
  // Register-an-existing-component. It is the one flow built almost entirely
  // from raw MUI — a stepper, a bare form, plain Typography — so it arrived
  // unreskinned while every other page inherited the design layer.
  { prefix: '/catalog-import', className: 'sc-route-import' },
];

const TEMPLATE_CATALOG_PATH = '/create/templates';
const TEMPLATE_CATALOG_CLASS = 'sc-route-template-catalog';
const CATALOG_CLASS = 'sc-route-catalog';

export function routeClassFor(pathname: string): string | undefined {
  // Trailing slash stripped so '/create/' and '/create' agree; the boundary
  // check is what keeps '/created' from matching '/create'.
  const path = pathname.replace(/\/+$/, '') || '/';
  // The scaffolder template list and the selected-template form share the
  // /create/templates prefix. Only the exact list route gets the compact
  // catalog treatment; deeper paths keep the existing request-form styling.
  if (path === TEMPLATE_CATALOG_PATH) return TEMPLATE_CATALOG_CLASS;
  if (path === '/catalog') return CATALOG_CLASS;
  return ROUTES.find(r => path === r.prefix || path.startsWith(`${r.prefix}/`))
    ?.className;
}

/** Every class this module can set, for cleanup before applying the next. */
export const ALL_ROUTE_CLASSES = [
  ...ROUTES.map(r => r.className),
  TEMPLATE_CATALOG_CLASS,
  CATALOG_CLASS,
];
